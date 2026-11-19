import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Tv,
  Trophy,
  Ticket,
  Flame,
  Coins,
  FileText,
  Zap,
} from "lucide-react";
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
  const isAdmin = session?.role === "admin";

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

      {isAdmin && (
        <div className="mt-4 space-y-2.5 border-t border-amber-400/20 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/monitorear"
              className="h-10 px-5 rounded-full font-black text-sm bg-amber-500 text-black hover:bg-amber-400 flex items-center gap-1.5 shadow-[0_0_15px_rgba(245,158,11,0.4)] transition-all"
            >
              <Tv className="h-4 w-4 text-black fill-black" />
              Monitorear
            </Link>

            <Link
              to="/dupleta"
              className="h-10 px-5 rounded-full font-black text-sm bg-emerald-500 text-black hover:bg-emerald-400 flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all"
            >
              <Trophy className="h-4 w-4 text-black fill-black" />
              Dupleta
            </Link>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/apuestas-hipicas"
              className="h-10 px-3.5 rounded-xl border border-[#00ff66]/40 bg-[#060a08] text-white hover:border-[#00ff66] font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(0,255,102,0.1)]"
            >
              <Ticket className="h-4 w-4 text-[#00ff66]" />
              APOSTAR
            </Link>

            <Link
              to="/remates"
              className="h-10 px-3.5 rounded-xl border border-orange-500/40 bg-[#060a08] text-white hover:border-orange-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(249,115,22,0.1)]"
            >
              <Flame className="h-4 w-4 text-orange-400" />
              REMATES
            </Link>

            <Link
              to="/dividendos"
              className="h-10 px-3.5 rounded-xl border border-amber-500/40 bg-[#060a08] text-white hover:border-amber-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(245,158,11,0.1)]"
            >
              <Coins className="h-4 w-4 text-amber-400" />
              DIVIDENDOS
            </Link>

            <Link
              to="/resultados"
              className="h-10 px-3.5 rounded-xl border border-purple-500/40 bg-[#060a08] text-white hover:border-purple-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(168,85,247,0.1)]"
            >
              <Trophy className="h-4 w-4 text-purple-400" />
              RESULTADOS
            </Link>

            <Link
              to="/retrospectos"
              className="h-10 px-3.5 rounded-xl border border-blue-500/40 bg-[#060a08] text-white hover:border-blue-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(59,130,246,0.1)]"
            >
              <FileText className="h-4 w-4 text-blue-400" />
              RETROSPECTOS
            </Link>
          </div>

          <div>
            <Link
              to="/cargar-programa"
              className="w-full h-14 bg-[#00ff66] text-black font-black text-base hover:bg-[#00e65c] active:scale-95 transition-all shadow-[0_0_25px_rgba(0,255,102,0.4)] rounded-2xl flex items-center justify-center gap-2 border-2 border-black/20"
            >
              <Zap className="h-6 w-6 text-black fill-black" />
              CARGAR PROGRAMA HÍPICO
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
