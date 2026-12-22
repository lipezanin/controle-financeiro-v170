import { useEffect, useState, type ReactNode } from "react";
import { LoginSupabase } from "@/components/login-supabase";
import { marcarPortaAberta, portaLiberada } from "@/lib/supabase/sessao";

export function PortaAcesso({ children }: { children: ReactNode }) {
  const [liberado, setLiberado] = useState(false);

  useEffect(() => {
    const sync = () => setLiberado(portaLiberada());
    sync();
    window.addEventListener("cf-sessao", sync);
    return () => window.removeEventListener("cf-sessao", sync);
  }, []);

  if (!liberado) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg px-4 text-fg">
        <div className="w-full max-w-[380px] rounded-[20px] border border-border bg-surface px-8 py-10">
          <div className="mb-6 flex flex-col items-center text-center">
            <img src="/favicon.svg" alt="" width={56} height={56} className="mb-4 h-14 w-14" />
            <p className="text-[13px] uppercase tracking-[0.18em] text-muted">Controle Financeiro</p>
            <h1 className="mt-2 text-[22px] font-semibold">Bem-vindo</h1>
          </div>
          <LoginSupabase
            porta
            onEntrou={() => {
              marcarPortaAberta();
              setLiberado(true);
            }}
          />
        </div>
      </div>
    );
  }
  return children;
}
