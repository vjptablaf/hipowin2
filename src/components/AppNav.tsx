import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { roleLabel, useSession, type AppRole } from "@/hooks/useSession";

const linksByRole: Record<AppRole, { to: string; label: string }[]> = {
  superadmin: [
    { to: "/panel", label: "Panel" },
    { to: "/cargar-programa", label: "Cargar programa" },
  ],
  admin: [
    { to: "/carreras", label: "Carreras" },
    { to: "/admin", label: "Mis banqueros" },
    { to: "/resumen-ban", label: "Resumen" },
    { to: "/banquero_jugadores", label: "Resumen financiero" },
    { to: "/ajuste", label: "Ajuste" },
  ],
  banquero: [
    { to: "/banquero", label: "Vender" },
    { to: "/jugadores", label: "Mis jugadores" },
    { to: "/resumen-ban", label: "Resumen" },
    { to: "/banquero_jugadores", label: "Resumen financiero" },
  ],
  jugador: [
    { to: "/pizarra", label: "Pizarra" },
    { to: "/vincular", label: "Mi banquero" },
  ],
};

export function AppNav({ title, subtitle }: { title: string; subtitle?: string }) {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const links = session ? linksByRole[session.role] : [];

  return (
    <header className="turf-grain -mx-4 mb-5 border-b-2 border-amber-400/60 bg-black px-4 pb-4 pt-6 text-white">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-amber-400">
            {subtitle ?? (session ? roleLabel[session.role] : "Tabla Fija")}
          </p>
          <h1 className="truncate text-3xl sm:text-4xl font-black text-white">{title}</h1>
        </div>
        <button
          onClick={signOut}
          className="shrink-0 rounded-xl border-2 border-rose-500 bg-rose-950/60 px-4 py-2 text-xs sm:text-sm font-black uppercase text-rose-200 hover:bg-rose-600 hover:text-white transition-colors"
        >
          Salir
        </button>
      </div>
      <nav className="mt-4 flex gap-2.5 overflow-x-auto pb-1">
        {links.map((l) => (
          <Link
            key={l.to}
            to={l.to}
            className="shrink-0 rounded-full border-2 border-amber-400/50 bg-[#0b110d] px-4 py-2 text-sm font-black text-amber-200 hover:border-amber-400 hover:bg-amber-950/50 transition-colors"
            activeProps={{
              className:
                "shrink-0 rounded-full border-2 border-amber-300 bg-amber-400 px-4 py-2 text-sm font-black text-black shadow-[0_0_15px_rgba(251,191,36,0.45)]",
            }}
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
