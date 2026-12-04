/**
 * Fundos de investimento (cotas, não ticker de bolsa).
 * Aplicação, resgate e come-cotas. A cota de mercado vem do informe diário da CVM.
 */

import { consultar, executar, getDb, salvarDb, apagarComTombstone } from "@/lib/financeiro/db";
import { parseNumeroBR } from "@/utils/numeros-br";
import { reconstruirPosicoes } from "@/utils/import-excel";

export type Fundo = {
  id: number;
  nome: string;
  cnpj: string | null;
  classe: string;
  instituicao: string | null;
  contaId: number | null;
  dataInicio: string | null;
  cotas: number;
  custo: number;
  cotaMedia: number | null;
  cotaAtual: number | null;
  valorMercado: number | null;
  dataCota: string | null;
  status: string;
};

export type MovimentoFundo = {
  id: number;
  fundoId: number;
  data: string;
  tipo: string;
  valorBruto: number;
  cotas: number;
  cota: number;
  ir: number;
  valorLiquido: number;
  rendimento: number;
  cotasRestantes: number;
  custoRestante: number;
};

function num(v: unknown): number {
  return typeof v === "number" ? v : Number(v) || 0;
}

function dinheiro(v: number): number {
  return Math.round(v * 100) / 100;
}

function cnpjDigitos(v: string): string {
  return v.replace(/\D/g, "");
}

function mapFundo(r: Record<string, unknown>): Fundo {
  return {
    id: num(r.id),
    nome: String(r.nome ?? ""),
    cnpj: r.cnpj == null ? null : String(r.cnpj),
    classe: String(r.classe ?? ""),
    instituicao: r.instituicao == null ? null : String(r.instituicao),
    contaId: r.conta_id == null ? null : num(r.conta_id) || null,
    dataInicio: r.data_inicio == null ? null : String(r.data_inicio).slice(0, 10),
    cotas: num(r.cotas),
    custo: num(r.custo),
    cotaMedia: r.cota_media == null ? null : num(r.cota_media),
    cotaAtual: r.cota_atual == null ? null : num(r.cota_atual),
    valorMercado: r.valor_mercado == null ? null : num(r.valor_mercado),
    dataCota: r.data_cota == null ? null : String(r.data_cota).slice(0, 10),
    status: String(r.status ?? "Ativo"),
  };
}

export async function listarFundos(): Promise<Fundo[]> {
  const db = await getDb();
  return consultar(db, `SELECT * FROM fundos ORDER BY status, nome`).map((r) => mapFundo(r));
}

export async function listarMovimentos(fundoId: number): Promise<MovimentoFundo[]> {
  const db = await getDb();
  return consultar(db, `SELECT * FROM fundos_movimentos WHERE fundo_id = ? ORDER BY data, id`, [fundoId]).map((r) => ({
    id: num(r.id),
    fundoId: num(r.fundo_id),
    data: String(r.data ?? "").slice(0, 10),
    tipo: String(r.tipo ?? ""),
    valorBruto: num(r.valor_bruto),
    cotas: num(r.cotas),
    cota: num(r.cota),
    ir: num(r.ir),
    valorLiquido: num(r.valor_liquido),
    rendimento: num(r.rendimento),
    cotasRestantes: num(r.cotas_restantes),
    custoRestante: num(r.custo_restante),
  }));
}

function gravarPontoCota(db: Awaited<ReturnType<typeof getDb>>, cnpj: string | null, data: string, cota: number) {
  const dig = cnpjDigitos(cnpj ?? "");
  if (dig.length !== 14 || !data || !(cota > 0)) return;
  executar(
    db,
    `INSERT INTO fundos_cotas (cnpj, data, cota) VALUES (?, ?, ?)
     ON CONFLICT(cnpj, data) DO UPDATE SET cota = excluded.cota`,
    [dig, data.slice(0, 10), cota],
  );
}

function acharFundo(db: Awaited<ReturnType<typeof getDb>>, nome: string, cnpj: string): Fundo | null {
  const dig = cnpjDigitos(cnpj);
  const rows = consultar(db, `SELECT * FROM fundos`);
  const achado = rows.find((r) => {
    if (dig && cnpjDigitos(String(r.cnpj ?? "")) === dig) return true;
    return String(r.nome ?? "").trim().toUpperCase() === nome.trim().toUpperCase();
  });
  return achado ? mapFundo(achado) : null;
}

function gravarCaixa(
  db: Awaited<ReturnType<typeof getDb>>,
  input: {
    data: string;
    tipo: string;
    nome: string;
    cotas: number;
    valor: number;
    contaId: number | null;
    instituicao: string | null;
    ganho: number | null;
    nota: string;
  },
) {
  executar(
    db,
    `INSERT INTO transacoes (
        data, tipo_operacao, categoria, ticker, quantidade, valor_brl, moeda, origem, nota,
        instituicao, conta_id, ganho_capital_brl, classif_irpfm, forma_recolhimento, sync_status
      ) VALUES (?, ?, 'Fundos de Investimento', ?, ?, ?, 'BRL', 'Nacional', ?, ?, ?, ?, 'Neutro', 'Na Fonte', 'pending')`,
    [
      input.data,
      input.tipo,
      input.nome,
      input.cotas,
      dinheiro(input.valor),
      input.nota,
      input.instituicao,
      input.contaId,
      input.ganho == null ? null : dinheiro(input.ganho),
    ],
  );
}

export async function aplicarFundo(input: {
  nome: string;
  cnpj: string;
  classe: string;
  instituicao: string;
  contaId: number;
  data: string;
  valor: number | string;
  cota: number | string;
}): Promise<void> {
  const nome = input.nome.trim();
  const cnpj = input.cnpj.trim();
  const valor = dinheiro(Math.abs(parseNumeroBR(input.valor)));
  const cota = parseNumeroBR(input.cota);
  if (!nome || !input.data || valor <= 0 || cota <= 0) throw new Error("Informe fundo, data, valor e cota.");
  if (!input.contaId) throw new Error("Escolha a conta de onde saiu o dinheiro.");
  const cotasNovas = valor / cota;
  const db = await getDb();
  const existente = acharFundo(db, nome, cnpj);
  let fundoId = existente?.id ?? 0;
  let cotas = cotasNovas;
  let custo = valor;
  if (existente && existente.status !== "Resgatado") {
    cotas = existente.cotas + cotasNovas;
    custo = existente.custo + valor;
    executar(
      db,
      `UPDATE fundos SET cotas = ?, custo = ?, cota_media = ?, cota_atual = ?, valor_mercado = ?, status = 'Ativo', cnpj = COALESCE(NULLIF(?, ''), cnpj), updated_at = ? WHERE id = ?`,
      [cotas, custo, custo / cotas, cota, cotas * cota, cnpj, new Date().toISOString(), existente.id],
    );
  } else if (existente) {
    executar(
      db,
      `UPDATE fundos SET cotas = ?, custo = ?, cota_media = ?, cota_atual = ?, valor_mercado = ?, status = 'Ativo', data_inicio = ?, updated_at = ? WHERE id = ?`,
      [cotas, custo, cota, cota, valor, input.data, new Date().toISOString(), existente.id],
    );
  } else {
    executar(
      db,
      `INSERT INTO fundos (nome, cnpj, classe, instituicao, conta_id, data_inicio, cotas, custo, cota_media, cota_atual, valor_mercado, status, updated_at, sync_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Ativo', ?, 'pending')`,
      [
        nome,
        cnpj || null,
        input.classe || "Multimercado",
        input.instituicao.trim() || null,
        input.contaId,
        input.data,
        cotas,
        custo,
        cota,
        cota,
        valor,
        new Date().toISOString(),
      ],
    );
    fundoId = num(consultar(db, `SELECT last_insert_rowid() AS id`)[0]?.id);
  }
  executar(
    db,
    `INSERT INTO fundos_movimentos (fundo_id, data, tipo, valor_bruto, cotas, cota, principal, rendimento, ir, valor_liquido, cotas_restantes, custo_restante, observacao)
     VALUES (?, ?, 'Aplicação', ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`,
    [fundoId, input.data, valor, cotasNovas, cota, valor, valor, cotas, custo, "Aplicação de cotas"],
  );
  gravarCaixa(db, {
    data: input.data,
    tipo: "Aplicação",
    nome,
    cotas: cotasNovas,
    valor,
    contaId: input.contaId,
    instituicao: input.instituicao.trim() || null,
    ganho: null,
    nota: "Aplicação em fundo de investimento",
  });
  gravarPontoCota(db, cnpj || existente?.cnpj || null, input.data, cota);
  reconstruirPosicoes(db);
  await salvarDb();
}

export async function resgatarFundo(input: {
  fundoId: number;
  data: string;
  cotas: number | string;
  cota: number | string;
  ir: number | string;
}): Promise<void> {
  const cotasSai = parseNumeroBR(input.cotas);
  const cota = parseNumeroBR(input.cota);
  const ir = dinheiro(Math.abs(parseNumeroBR(input.ir)));
  if (!input.data || cotasSai <= 0 || cota <= 0) throw new Error("Informe data, cotas resgatadas e a cota do dia.");
  const db = await getDb();
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [input.fundoId]).map(mapFundo)[0];
  if (!fundo || fundo.cotas <= 0) throw new Error("Este fundo não tem cotas para resgatar.");
  if (cotasSai > fundo.cotas + 1e-8) throw new Error("A quantidade resgatada é maior do que a posição.");
  const bruto = dinheiro(cotasSai * cota);
  const custoSai = fundo.cotas ? fundo.custo * (cotasSai / fundo.cotas) : 0;
  const ganho = dinheiro(bruto - custoSai);
  const liquido = dinheiro(Math.max(0, bruto - ir));
  const cotasRest = Math.max(0, fundo.cotas - cotasSai);
  const custoRest = dinheiro(Math.max(0, fundo.custo - custoSai));
  const zerou = cotasRest < 1e-6;
  executar(
    db,
    `UPDATE fundos SET cotas = ?, custo = ?, cota_media = ?, cota_atual = ?, valor_mercado = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      zerou ? 0 : cotasRest,
      zerou ? 0 : custoRest,
      zerou ? null : custoRest / cotasRest,
      cota,
      zerou ? 0 : cotasRest * cota,
      zerou ? "Resgatado" : "Ativo",
      new Date().toISOString(),
      fundo.id,
    ],
  );
  executar(
    db,
    `INSERT INTO fundos_movimentos (fundo_id, data, tipo, valor_bruto, cotas, cota, principal, rendimento, ir, valor_liquido, cotas_restantes, custo_restante, observacao)
     VALUES (?, ?, 'Resgate', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fundo.id,
      input.data,
      bruto,
      cotasSai,
      cota,
      dinheiro(custoSai),
      ganho,
      ir,
      liquido,
      zerou ? 0 : cotasRest,
      zerou ? 0 : custoRest,
      "Resgate de cotas",
    ],
  );
  gravarCaixa(db, {
    data: input.data,
    tipo: "Resgate",
    nome: fundo.nome,
    cotas: cotasSai,
    valor: liquido,
    contaId: fundo.contaId,
    instituicao: fundo.instituicao,
    ganho,
    nota: "Resgate de fundo de investimento",
  });
  gravarPontoCota(db, fundo.cnpj, input.data, cota);
  reconstruirPosicoes(db);
  await salvarDb();
}

export async function lancarComeCotas(input: {
  fundoId: number;
  data: string;
  cota: number | string;
  ir: number | string;
}): Promise<void> {
  const cota = parseNumeroBR(input.cota);
  const ir = dinheiro(Math.abs(parseNumeroBR(input.ir)));
  if (!input.data || cota <= 0 || ir <= 0) throw new Error("Informe data, cota do dia e o imposto do come-cotas.");
  const db = await getDb();
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [input.fundoId]).map(mapFundo)[0];
  if (!fundo || fundo.cotas <= 0) throw new Error("Este fundo não tem cotas.");
  const cotasSai = ir / cota;
  if (cotasSai > fundo.cotas + 1e-8) throw new Error("O imposto informado consome mais cotas do que a posição.");
  const custoSai = fundo.custo * (cotasSai / fundo.cotas);
  const ganho = dinheiro(ir - custoSai);
  const cotasRest = fundo.cotas - cotasSai;
  const custoRest = dinheiro(Math.max(0, fundo.custo - custoSai));
  executar(
    db,
    `UPDATE fundos SET cotas = ?, custo = ?, cota_media = ?, cota_atual = ?, valor_mercado = ?, updated_at = ? WHERE id = ?`,
    [cotasRest, custoRest, cotasRest > 0 ? custoRest / cotasRest : null, cota, cotasRest * cota, new Date().toISOString(), fundo.id],
  );
  executar(
    db,
    `INSERT INTO fundos_movimentos (fundo_id, data, tipo, valor_bruto, cotas, cota, principal, rendimento, ir, valor_liquido, cotas_restantes, custo_restante, observacao)
     VALUES (?, ?, 'Come-cotas', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [fundo.id, input.data, ir, cotasSai, cota, dinheiro(custoSai), ganho, ir, cotasRest, custoRest, "Imposto semestral em cotas. Não entra dinheiro na conta."],
  );
  executar(
    db,
    `INSERT INTO transacoes (
        data, tipo_operacao, categoria, ticker, quantidade, valor_brl, moeda, origem, nota,
        instituicao, conta_id, ganho_capital_brl, classif_irpfm, forma_recolhimento, sync_status
      ) VALUES (?, 'Come-cotas', 'Fundos de Investimento', ?, ?, 0, 'BRL', 'Nacional', ?, ?, ?, ?, 'Neutro', 'Na Fonte', 'pending')`,
    [input.data, fundo.nome, cotasSai, "Come-cotas", fundo.instituicao, fundo.contaId, ganho],
  );
  gravarPontoCota(db, fundo.cnpj, input.data, cota);
  reconstruirPosicoes(db);
  await salvarDb();
}

export async function atualizarCotasCvm(): Promise<number> {
  const db = await getDb();
  const fundos = consultar(db, `SELECT * FROM fundos WHERE COALESCE(status,'Ativo') = 'Ativo' AND cotas > 0`).map(mapFundo);
  const cnpjs = fundos.map((f) => f.cnpj ?? "").filter(Boolean);
  if (!cnpjs.length) throw new Error("Nenhum fundo ativo tem CNPJ para buscar a cota.");
  const r = await fetch(`/proxy/cota-fundo?cnpj=${encodeURIComponent(cnpjs.join(","))}`);
  const json = (await r.json()) as {
    cotas?: { cnpj: string; data: string; cota: number }[];
    series?: { cnpj: string; pontos: { data: string; cota: number }[] }[];
    error?: string;
  };
  if (!r.ok) throw new Error(json.error || `CVM HTTP ${r.status}`);
  for (const bloco of json.series ?? []) {
    for (const ponto of bloco.pontos) gravarPontoCota(db, bloco.cnpj, ponto.data, ponto.cota);
  }
  const porCnpj = new Map((json.cotas ?? []).map((c) => [cnpjDigitos(c.cnpj), c]));
  let n = 0;
  for (const fundo of fundos) {
    const cota = porCnpj.get(cnpjDigitos(fundo.cnpj ?? ""));
    if (!cota) continue;
    const mercado = dinheiro(fundo.cotas * cota.cota);
    executar(
      db,
      `UPDATE fundos SET cota_atual = ?, valor_mercado = ?, data_cota = ?, updated_at = ? WHERE id = ?`,
      [cota.cota, mercado, cota.data, new Date().toISOString(), fundo.id],
    );
    n += 1;
  }
  if (!n) throw new Error("A CVM não devolveu cota para os CNPJs cadastrados.");
  reconstruirPosicoes(db);
  await salvarDb();
  return n;
}

/** Valor de mercado dia a dia: cotas que o fundo tinha na data × cota daquele dia. */
export async function serieValorFundo(fundoId: number): Promise<{ data: string; preco: number }[]> {
  const db = await getDb();
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [fundoId]).map(mapFundo)[0];
  if (!fundo) return [];
  const movs = consultar(db, `SELECT data, cota, cotas_restantes FROM fundos_movimentos WHERE fundo_id = ? ORDER BY data, id`, [
    fundoId,
  ]).map((r) => ({
    data: String(r.data ?? "").slice(0, 10),
    cota: num(r.cota),
    cotas: num(r.cotas_restantes),
  }));
  const dig = cnpjDigitos(fundo.cnpj ?? "");
  const dias = dig.length === 14
    ? consultar(db, `SELECT data, cota FROM fundos_cotas WHERE cnpj = ? ORDER BY data`, [dig]).map((r) => ({
        data: String(r.data).slice(0, 10),
        cota: num(r.cota),
      }))
    : [];
  const pontos = new Map<string, number>();
  for (const m of movs) if (m.cota > 0) pontos.set(m.data, m.cota);
  for (const d of dias) if (d.cota > 0) pontos.set(d.data, d.cota);
  const ordenados = [...pontos.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  return ordenados
    .map(([data, cota]) => {
      let qtd = 0;
      for (const m of movs) if (m.data <= data) qtd = m.cotas;
      return { data, preco: dinheiro(qtd * cota) };
    })
    .filter((p) => p.preco > 0);
}

function acharTransacaoFundo(
  db: Awaited<ReturnType<typeof getDb>>,
  nome: string,
  data: string,
  tipo: string,
  cotas: number,
): number | null {
  const rows = consultar(
    db,
    `SELECT id, quantidade FROM transacoes
     WHERE substr(COALESCE(data,''),1,10) = substr(?,1,10)
       AND tipo_operacao = ?
       AND UPPER(COALESCE(ticker,'')) = UPPER(?)
       AND COALESCE(categoria,'') = 'Fundos de Investimento'
     ORDER BY id`,
    [data, tipo, nome],
  );
  const exato = rows.find((r) => Math.abs(num(r.quantidade) - cotas) < 1e-4);
  const id = num((exato ?? rows[0])?.id);
  return id || null;
}

/** Recalcula cotas, custo e ganho a partir dos movimentos que restaram. */
function reprocessarFundo(db: Awaited<ReturnType<typeof getDb>>, fundoId: number) {
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [fundoId]).map(mapFundo)[0];
  if (!fundo) return;
  const movs = consultar(db, `SELECT * FROM fundos_movimentos WHERE fundo_id = ? ORDER BY data, id`, [fundoId]);
  let cotas = 0;
  let custo = 0;
  let cotaAtual = 0;
  for (const r of movs) {
    const tipo = String(r.tipo ?? "");
    const cota = num(r.cota);
    const qtdInf = num(r.cotas);
    if (cota > 0) cotaAtual = cota;
    if (tipo === "Aplicação") {
      cotas += qtdInf;
      custo += num(r.valor_bruto);
      executar(
        db,
        `UPDATE fundos_movimentos SET principal = ?, rendimento = 0, valor_liquido = ?, cotas_restantes = ?, custo_restante = ? WHERE id = ?`,
        [num(r.valor_bruto), num(r.valor_bruto), cotas, custo, num(r.id)],
      );
      const tx = acharTransacaoFundo(db, fundo.nome, String(r.data), "Aplicação", qtdInf);
      if (tx) {
        executar(db, `UPDATE transacoes SET valor_brl = ?, quantidade = ?, ganho_capital_brl = NULL, sync_status = 'pending' WHERE id = ?`, [
          dinheiro(num(r.valor_bruto)),
          qtdInf,
          tx,
        ]);
      }
      continue;
    }
    const qtd = Math.min(qtdInf, cotas);
    const bruto = qtd * cota;
    const custoSai = cotas > 0 ? custo * (qtd / cotas) : 0;
    const ir = num(r.ir);
    const ganho = dinheiro(bruto - custoSai);
    cotas = Math.max(0, cotas - qtd);
    custo = dinheiro(Math.max(0, custo - custoSai));
    const liquido = tipo === "Come-cotas" ? 0 : dinheiro(Math.max(0, bruto - ir));
    executar(
      db,
      `UPDATE fundos_movimentos SET cotas = ?, valor_bruto = ?, principal = ?, rendimento = ?, valor_liquido = ?, cotas_restantes = ?, custo_restante = ? WHERE id = ?`,
      [qtd, dinheiro(bruto), dinheiro(custoSai), ganho, liquido, cotas, custo, num(r.id)],
    );
    const tx = acharTransacaoFundo(db, fundo.nome, String(r.data), tipo, qtdInf);
    if (tx) {
      executar(
        db,
        `UPDATE transacoes SET quantidade = ?, valor_brl = ?, ganho_capital_brl = ?, sync_status = 'pending' WHERE id = ?`,
        [qtd, liquido, ganho, tx],
      );
    }
  }
  const zerou = cotas < 1e-6;
  executar(
    db,
    `UPDATE fundos SET cotas = ?, custo = ?, cota_media = ?, cota_atual = ?, valor_mercado = ?, status = ?, updated_at = ? WHERE id = ?`,
    [
      zerou ? 0 : cotas,
      zerou ? 0 : custo,
      zerou || !cotas ? null : custo / cotas,
      cotaAtual || null,
      zerou ? 0 : dinheiro(cotas * cotaAtual),
      zerou ? "Resgatado" : "Ativo",
      new Date().toISOString(),
      fundoId,
    ],
  );
}

export async function excluirMovimentoFundo(id: number): Promise<void> {
  const db = await getDb();
  const mov = consultar(db, `SELECT * FROM fundos_movimentos WHERE id = ?`, [id])[0];
  if (!mov) return;
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [num(mov.fundo_id)]).map(mapFundo)[0];
  if (fundo) {
    const tx = acharTransacaoFundo(db, fundo.nome, String(mov.data), String(mov.tipo), num(mov.cotas));
    if (tx) apagarComTombstone(db, "transacoes", [tx]);
  }
  executar(db, `DELETE FROM fundos_movimentos WHERE id = ?`, [id]);
  reprocessarFundo(db, num(mov.fundo_id));
  reconstruirPosicoes(db);
  await salvarDb();
}

export async function editarMovimentoFundo(
  id: number,
  input: { data: string; valor?: number | string; cotas?: number | string; cota: number | string; ir?: number | string },
): Promise<void> {
  const cota = parseNumeroBR(input.cota);
  if (!input.data || cota <= 0) throw new Error("Informe a data e a cota do dia.");
  const db = await getDb();
  const mov = consultar(db, `SELECT * FROM fundos_movimentos WHERE id = ?`, [id])[0];
  if (!mov) throw new Error("Movimento não encontrado.");
  const tipo = String(mov.tipo ?? "");
  const fundo = consultar(db, `SELECT * FROM fundos WHERE id = ?`, [num(mov.fundo_id)]).map(mapFundo)[0];
  const tx = fundo ? acharTransacaoFundo(db, fundo.nome, String(mov.data), tipo, num(mov.cotas)) : null;
  let valor = num(mov.valor_bruto);
  let qtd = num(mov.cotas);
  let ir = num(mov.ir);
  if (tipo === "Aplicação") {
    valor = dinheiro(Math.abs(parseNumeroBR(input.valor ?? valor)));
    if (valor <= 0) throw new Error("Informe o valor aplicado.");
    qtd = valor / cota;
    ir = 0;
  } else if (tipo === "Come-cotas") {
    ir = dinheiro(Math.abs(parseNumeroBR(input.ir ?? ir)));
    if (ir <= 0) throw new Error("Informe o imposto do come-cotas.");
    qtd = ir / cota;
    valor = ir;
  } else {
    qtd = parseNumeroBR(input.cotas ?? qtd);
    ir = dinheiro(Math.abs(parseNumeroBR(input.ir ?? ir)));
    if (qtd <= 0) throw new Error("Informe as cotas resgatadas.");
    valor = dinheiro(qtd * cota);
  }
  executar(
    db,
    `UPDATE fundos_movimentos SET data = ?, valor_bruto = ?, cotas = ?, cota = ?, ir = ? WHERE id = ?`,
    [input.data, valor, qtd, cota, ir, id],
  );
  if (tx) {
    executar(db, `UPDATE transacoes SET data = ?, quantidade = ?, sync_status = 'pending' WHERE id = ?`, [input.data, qtd, tx]);
  }
  gravarPontoCota(db, fundo?.cnpj ?? null, input.data, cota);
  reprocessarFundo(db, num(mov.fundo_id));
  reconstruirPosicoes(db);
  await salvarDb();
}
