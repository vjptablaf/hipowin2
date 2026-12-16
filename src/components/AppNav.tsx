import { useState, useEffect } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  HelpCircle,
  X,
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

function leerCacheModalidades(userId?: string): ModalidadesFlags | null {
  if (!userId) return null;
  try {
    const raw =
      sessionStorage.getItem("hipico_active_modalidades") ||
      localStorage.getItem("hipico_active_modalidades");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.userId && parsed.userId !== userId) return null;

    const win = Number(parsed?.win ?? 0) === 1 ? 1 : 0;
    const tabla = Number(parsed?.tabla ?? 0) === 1 ? 1 : 0;
    const remate = Number(parsed?.remate ?? 0) === 1 ? 1 : 0;
    const dupleta = Number(parsed?.dupleta ?? 0) === 1 ? 1 : 0;
    const tieneWinOTabla = win === 1 || tabla === 1;
    const tieneAlguna = win === 1 || tabla === 1 || remate === 1 || dupleta === 1;

    return {
      win,
      tabla,
      remate,
      dupleta,
      apostar:
        parsed?.apostar === undefined || parsed?.apostar === null
          ? tieneWinOTabla
            ? 1
            : 0
          : Number(parsed.apostar) === 1
          ? 1
          : 0,
      dividendos:
        parsed?.dividendos === undefined || parsed?.dividendos === null
          ? tieneWinOTabla
            ? 1
            : 0
          : Number(parsed.dividendos) === 1
          ? 1
          : 0,
      resultados:
        parsed?.resultados === undefined || parsed?.resultados === null
          ? tieneAlguna
            ? 1
            : 0
          : Number(parsed.resultados) === 1
          ? 1
          : 0,
      retrospectos:
        parsed?.retrospectos === undefined || parsed?.retrospectos === null
          ? tieneAlguna
            ? 1
            : 0
          : Number(parsed.retrospectos) === 1
          ? 1
          : 0,
      cargar:
        parsed?.cargar === undefined || parsed?.cargar === null
          ? tieneAlguna
            ? 1
            : 0
          : Number(parsed.cargar) === 1
          ? 1
          : 0,
    };
  } catch {
    return null;
  }
}

export function AppNav({ title, subtitle }: { title: string; subtitle?: string }) {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);

  const userId = session?.userId || session?.profile?.id;
  const role = session?.role;
  const isSuperAdmin = role === "superadmin";
  const isAdmin = role === "admin";
  const isBanquero = role === "banquero";
  const isJugador = role === "jugador";
  const aplicaFiltroModalidades = isAdmin || isBanquero || isJugador;

  const [flags, setFlags] = useState<ModalidadesFlags>(
    () => leerCacheModalidades(userId) ?? FLAGS_CERO
  );

  useEffect(() => {
    let active = true;
    const cached = leerCacheModalidades(userId);
    if (cached) {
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
        const win = Number(data.win ?? 0) === 1 ? 1 : 0;
        const tabla = Number(data.tabla ?? 0) === 1 ? 1 : 0;
        const remate = Number(data.remate ?? 0) === 1 ? 1 : 0;
        const dupleta = Number(data.dupleta ?? 0) === 1 ? 1 : 0;
        const tieneWinOTabla = win === 1 || tabla === 1;
        const tieneAlguna = win === 1 || tabla === 1 || remate === 1 || dupleta === 1;

        const nextFlags: ModalidadesFlags = {
          win,
          tabla,
          remate,
          dupleta,
          apostar:
            data.apostar === undefined || data.apostar === null
              ? tieneWinOTabla
                ? 1
                : 0
              : Number(data.apostar) === 1
              ? 1
              : 0,
          dividendos:
            data.dividendos === undefined || data.dividendos === null
              ? tieneWinOTabla
                ? 1
                : 0
              : Number(data.dividendos) === 1
              ? 1
              : 0,
          resultados:
            data.resultados === undefined || data.resultados === null
              ? tieneAlguna
                ? 1
                : 0
              : Number(data.resultados) === 1
              ? 1
              : 0,
          retrospectos:
            data.retrospectos === undefined || data.retrospectos === null
              ? tieneAlguna
                ? 1
                : 0
              : Number(data.retrospectos) === 1
              ? 1
              : 0,
          cargar:
            data.cargar === undefined || data.cargar === null
              ? tieneAlguna
                ? 1
                : 0
              : Number(data.cargar) === 1
              ? 1
              : 0,
        };

        setFlags(nextFlags);
        const payloadCache = JSON.stringify({ userId, ...nextFlags });
        sessionStorage.setItem("hipico_active_modalidades", payloadCache);
        localStorage.setItem("hipico_active_modalidades", payloadCache);
      } else if (!cached) {
        setFlags(FLAGS_CERO);
      }
    }

    cargarFlags();
    return () => {
      active = false;
    };
  }, [userId, aplicaFiltroModalidades]);

  async function signOut() {
    sessionStorage.removeItem("hipico_active_modalidades");
    localStorage.removeItem("hipico_active_modalidades");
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

  const showMonitorear = isSuperAdmin || tieneAlgunaActiva;
  const showDupleta = isSuperAdmin || flags.dupleta === 1;
  const showApostar = isSuperAdmin || flags.apostar === 1;
  const showRemates = isSuperAdmin || flags.remate === 1;
  const showDividendos = isSuperAdmin || flags.dividendos === 1;
  const showResultados = isSuperAdmin || flags.resultados === 1;
  const showRetrospectos = isSuperAdmin || flags.retrospectos === 1;
  const showCargarPrograma = isSuperAdmin || (isAdmin && flags.cargar === 1);

  const tieneAlgunAccesoRapido =
    isSuperAdmin ||
    (aplicaFiltroModalidades &&
      (showMonitorear ||
        showDupleta ||
        showApostar ||
        showRemates ||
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
          {session && (
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="shrink-0 rounded-xl border-2 border-amber-400/70 bg-amber-950/40 px-3.5 py-2 text-xs sm:text-sm font-black uppercase text-amber-200 hover:bg-amber-400 hover:text-black transition-colors inline-flex items-center gap-1.5"
            >
              <HelpCircle className="h-4 w-4 shrink-0" />
              <span>Ayuda</span>
            </button>
          )}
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

      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#060a08] border border-amber-400/50 p-6 shadow-[0_0_30px_rgba(251,191,36,0.15)] max-h-[90vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-xl font-black text-white flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-amber-400 shrink-0" />
                <span>¿Qué hace el Admin y el Banquero?</span>
              </h2>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-900 hover:text-white transition-colors"
                aria-label="Cerrar ayuda"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-zinc-300">
              <div className="rounded-xl border border-[#00ff66]/30 bg-black/60 p-4 space-y-1.5">
                <p className="font-black uppercase tracking-wider text-xs text-[#00ff66]">
                  Rol Admin
                </p>
                <p>
                  Gestiona las carreras, ejemplares, retiros/bloqueos, cierre de apuestas,
                  declaración del ganador y balance general desde{" "}
                  <strong className="text-white">Carreras</strong>.
                </p>
                <p>
                  Administra sus banqueros en <strong className="text-white">Mis banqueros</strong>,
                  aplica correcciones manuales en <strong className="text-white">Ajuste</strong> y
                  accede a sus accesos rápidos (<strong className="text-white">Monitorear</strong>,{" "}
                  <strong className="text-white">Dupleta</strong>, <strong className="text-white">Apostar</strong>,{" "}
                  <strong className="text-white">Remates</strong>, <strong className="text-white">Dividendos</strong>,{" "}
                  <strong className="text-white">Resultados</strong>, <strong className="text-white">Retrospectos</strong> y{" "}
                  <strong className="text-white">Cargar programa hípico</strong>).
                </p>
              </div>

              <div className="rounded-xl border border-amber-400/30 bg-black/60 p-4 space-y-1.5">
                <p className="font-black uppercase tracking-wider text-xs text-amber-400">
                  Rol Banquero
                </p>
                <p>
                  Registra ventas en <strong className="text-white">Vender</strong> y gestiona su
                  cartera de jugadores en <strong className="text-white">Mis jugadores</strong>.
                </p>
                <p>
                  Consulta el cuadre operativo en <strong className="text-white">Resumen</strong> y el
                  detalle de depósitos, retiros, jugadas, premios, ajustes y saldo neto por jugador en{" "}
                  <strong className="text-white">Resumen financiero</strong>.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-black hover:bg-amber-300 transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
