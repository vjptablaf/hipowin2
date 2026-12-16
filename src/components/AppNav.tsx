import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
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

const linksByRole: Record<AppRole, { to: string; label: string; requiresWin?: boolean }[]> = {
  superadmin: [
    { to: "/panel", label: "Panel" },
    { to: "/cargar-programa", label: "Cargar programa" },
  ],
  admin: [
    { to: "/carreras", label: "Carreras", requiresWin: true },
    { to: "/admin", label: "Mis banqueros" },
    { to: "/ajuste", label: "Ajuste" },
  ],
  banquero: [
    { to: "/admin", label: "VOLVER" },
    { to: "/jugadores", label: "Mis jugadores" },
    { to: "/resumen-ban", label: "Resumen" },
    { to: "/banquero_jugadores", label: "Resumen financiero" },
  ],
  jugador: [
    { to: "/pizarra", label: "Pizarra" },
    { to: "/vincular", label: "Mi banquero" },
  ],
};

type ModalidadesFlags = {
  win: number;
  tabla: number;
  remate: number;
  dupleta: number;
  apostar: number;
  dividendos: number;
  resultados: number;
  retrospectos: number;
  cargar: number;
};

const FLAGS_CERO: ModalidadesFlags = {
  win: 0,
  tabla: 0,
  remate: 0,
  dupleta: 0,
  apostar: 0,
  dividendos: 0,
  resultados: 0,
  retrospectos: 0,
  cargar: 0,
};

function limpiarCacheModalidades() {
  try {
    sessionStorage.removeItem("hipico_active_modalidades");
    localStorage.removeItem("hipico_active_modalidades");
  } catch {
    // ignorar errores de storage
  }
}

function esUno(val: unknown): number {
  if (val === 1 || val === true) return 1;
  const num = Number(val);
  return !Number.isNaN(num) && num === 1 ? 1 : 0;
}

function construirFlags(source: any): ModalidadesFlags {
  const win = esUno(source?.win);
  const tabla = esUno(source?.tabla);
  const remate = esUno(source?.remate);
  const dupleta = esUno(source?.dupleta);
  const tieneWinOTabla = win === 1 || tabla === 1;
  const tieneAlguna = win === 1 || tabla === 1 || remate === 1 || dupleta === 1;

  return {
    win,
    tabla,
    remate,
    dupleta,
    apostar:
      source?.apostar === undefined || source?.apostar === null
        ? tieneWinOTabla
          ? 1
          : 0
        : esUno(source.apostar),
    dividendos:
      source?.dividendos === undefined || source?.dividendos === null
        ? tieneWinOTabla
          ? 1
          : 0
        : esUno(source.dividendos),
    resultados:
      source?.resultados === undefined || source?.resultados === null
        ? tieneAlguna
          ? 1
          : 0
        : esUno(source.resultados),
    retrospectos:
      source?.retrospectos === undefined || source?.retrospectos === null
        ? tieneAlguna
          ? 1
          : 0
        : esUno(source.retrospectos),
    cargar:
      source?.cargar === undefined || source?.cargar === null
        ? tieneAlguna
          ? 1
          : 0
        : esUno(source.cargar),
  };
}

function leerCacheModalidades(userId?: string): ModalidadesFlags | null {
  if (!userId) return null;
  try {
    const raw =
      sessionStorage.getItem("hipico_active_modalidades") ||
      localStorage.getItem("hipico_active_modalidades");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.userId && parsed.userId !== userId) return null;

    return construirFlags(parsed);
  } catch {
    return null;
  }
}

export function AppNav({ title, subtitle }: { title: string; subtitle?: string }) {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const userId = session?.userId || session?.profile?.id;
  const role = session?.role;
  const isSuperAdmin = role === "superadmin";
  const isAdmin = role === "admin";
  const isBanquero = role === "banquero";
  const isJugador = role === "jugador";
  const aplicaFiltroModalidades = isAdmin || isBanquero || isJugador;

  const [flags, setFlags] = useState<ModalidadesFlags>(() => {
    if (session?.profile && aplicaFiltroModalidades) {
      return construirFlags(session.profile);
    }
    return leerCacheModalidades(userId) ?? FLAGS_CERO;
  });

  useEffect(() => {
    let active = true;
    const cached = leerCacheModalidades(userId);
    if (session?.profile && aplicaFiltroModalidades) {
      const fromProfile = construirFlags(session.profile);
      setFlags(fromProfile);
      if (userId) {
        const payloadCache = JSON.stringify({ userId, ...fromProfile });
        sessionStorage.setItem("hipico_active_modalidades", payloadCache);
        localStorage.setItem("hipico_active_modalidades", payloadCache);
      }
    } else if (cached) {
      setFlags(cached);
    }

    async function cargarFlags() {
      if (!userId || !aplicaFiltroModalidades) return;
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "win, tabla, remate, dupleta, apostar, dividendos, resultados, retrospectos, cargar"
        )
        .eq("id", userId)
        .maybeSingle();

      if (!active) return;
      if (!error && data) {
        const nextFlags = construirFlags(data);
        setFlags(nextFlags);
        const payloadCache = JSON.stringify({ userId, ...nextFlags });
        sessionStorage.setItem("hipico_active_modalidades", payloadCache);
        localStorage.setItem("hipico_active_modalidades", payloadCache);
      } else if (!cached && !session?.profile) {
        setFlags(FLAGS_CERO);
      }
    }

    cargarFlags();
    return () => {
      active = false;
    };
  }, [userId, aplicaFiltroModalidades, session?.profile]);

  async function signOut() {
    limpiarCacheModalidades();
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const rawLinks = session ? linksByRole[session.role] : [];
  const links = rawLinks.filter((l) => {
    if (l.requiresWin && aplicaFiltroModalidades) {
      return flags.win === 1;
    }
    return true;
  });

  const tieneAlgunaActiva =
    flags.win === 1 ||
    flags.tabla === 1 ||
    flags.remate === 1 ||
    flags.dupleta === 1 ||
    flags.apostar === 1 ||
    flags.dividendos === 1 ||
    flags.resultados === 1 ||
    flags.retrospectos === 1 ||
    flags.cargar === 1;

  const showMonitorear = isSuperAdmin || (aplicaFiltroModalidades && tieneAlgunaActiva);
  const showDupleta = isSuperAdmin || (aplicaFiltroModalidades && flags.dupleta === 1);
  const showApostar = isSuperAdmin || (aplicaFiltroModalidades && flags.apostar === 1);
  const showRemates = isSuperAdmin || (aplicaFiltroModalidades && flags.remate === 1);
  const showCerrarRemate = isSuperAdmin || (isAdmin && flags.remate === 1);
  const showDividendos = isSuperAdmin || (aplicaFiltroModalidades && flags.dividendos === 1);
  const showResultados = isSuperAdmin || (aplicaFiltroModalidades && flags.resultados === 1);
  const showRetrospectos = isSuperAdmin || (aplicaFiltroModalidades && flags.retrospectos === 1);
  const showCargarPrograma = isSuperAdmin || (isAdmin && flags.cargar === 1);

  const tieneAlgunAccesoRapido =
    isSuperAdmin ||
    (aplicaFiltroModalidades &&
      (showMonitorear ||
        showDupleta ||
        showApostar ||
        showRemates ||
        showCerrarRemate ||
        showDividendos ||
        showResultados ||
        showRetrospectos ||
        showCargarPrograma));

  return (
    <header className="turf-grain -mx-4 mb-5 border-b-2 border-amber-400/60 bg-black px-4 pb-4 pt-6 text-white">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-amber-400">
            {subtitle ?? (session ? roleLabel[session.role] : "Tabla Fija")}
          </p>
          <h1 className="truncate text-3xl sm:text-4xl font-black text-white">{title}</h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={signOut}
            className="shrink-0 rounded-xl border-2 border-rose-500 bg-rose-950/60 px-4 py-2 text-xs sm:text-sm font-black uppercase text-rose-200 hover:bg-rose-600 hover:text-white transition-colors"
          >
            Salir
          </button>
        </div>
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

      {tieneAlgunAccesoRapido && (
        <div className="mt-4 space-y-2.5 border-t border-amber-400/20 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {showMonitorear && (
              <Link
                to="/monitorear"
                className="h-10 px-5 rounded-full font-black text-sm bg-amber-500 text-black hover:bg-amber-400 flex items-center gap-1.5 shadow-[0_0_15px_rgba(245,158,11,0.4)] transition-all"
              >
                <Tv className="h-4 w-4 text-black fill-black" />
                Monitorear
              </Link>
            )}

            {showDupleta && (
              <Link
                to="/dupleta"
                className="h-10 px-5 rounded-full font-black text-sm bg-emerald-500 text-black hover:bg-emerald-400 flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.4)] transition-all"
              >
                <Trophy className="h-4 w-4 text-black fill-black" />
                Dupleta
              </Link>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {showApostar && (
              <Link
                to="/apuestas-hipicas"
                className="h-10 px-3.5 rounded-xl border border-[#00ff66]/40 bg-[#060a08] text-white hover:border-[#00ff66] font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(0,255,102,0.1)]"
              >
                <Ticket className="h-4 w-4 text-[#00ff66]" />
                APOSTAR
              </Link>
            )}

            {showRemates && (
              <Link
                to="/remates"
                className="h-10 px-3.5 rounded-xl border border-orange-500/40 bg-[#060a08] text-white hover:border-orange-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(249,115,22,0.1)]"
              >
                <Flame className="h-4 w-4 text-orange-400" />
                REMATES
              </Link>
            )}

            {showCerrarRemate && (
              <Link
                to="/remates"
                className="h-10 px-3.5 rounded-xl border border-rose-500/40 bg-[#060a08] text-white hover:border-rose-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(244,63,94,0.12)]"
              >
                <Flame className="h-4 w-4 text-rose-400" />
                CERRAR REMATE
              </Link>
            )}

            {showDividendos && (
              <Link
                to="/dividendos"
                className="h-10 px-3.5 rounded-xl border border-amber-500/40 bg-[#060a08] text-white hover:border-amber-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(245,158,11,0.1)]"
              >
                <Coins className="h-4 w-4 text-amber-400" />
                DIVIDENDOS
              </Link>
            )}

            {showResultados && (
              <Link
                to="/resultados"
                className="h-10 px-3.5 rounded-xl border border-purple-500/40 bg-[#060a08] text-white hover:border-purple-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(168,85,247,0.1)]"
              >
                <Trophy className="h-4 w-4 text-purple-400" />
                RESULTADOS
              </Link>
            )}

            {showRetrospectos && (
              <Link
                to="/retrospectos"
                className="h-10 px-3.5 rounded-xl border border-blue-500/40 bg-[#060a08] text-white hover:border-blue-500 font-extrabold text-xs flex items-center gap-1.5 shadow-[0_0_10px_rgba(59,130,246,0.1)]"
              >
                <FileText className="h-4 w-4 text-blue-400" />
                RETROSPECTOS
              </Link>
            )}
          </div>

          {showCargarPrograma && (
            <div>
              <Link
                to="/cargar-programa"
                className="w-full h-14 bg-[#00ff66] text-black font-black text-base hover:bg-[#00e65c] active:scale-95 transition-all shadow-[0_0_25px_rgba(0,255,102,0.4)] rounded-2xl flex items-center justify-center gap-2 border-2 border-black/20"
              >
                <Zap className="h-6 w-6 text-black fill-black" />
                CARGAR PROGRAMA HÍPICO
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
