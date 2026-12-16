// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
  Ticket as TicketIcon,
  Wallet,
  History,
  HelpCircle,
  Trophy,
  Zap,
  Calculator,
  BookOpen,
  ShieldCheck,
  Flame,
  TrendingUp,
  Layers,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
import { useSession } from "@/hooks/useSession";
import { bs, newTicketCode, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type HorseRow = Horse & {
  retired?: boolean;
  blocked?: boolean;
  amount?: number;
  valor?: number;
  valor_ticket?: number;
  multiplier?: number;
};

type TicketWithHorse = Ticket & {
  horses?: {
    id: string;
    number: number;
    name: string;
    retired?: boolean;
    blocked?: boolean;
  } | null;
};

export const Route = createFileRoute("/_authenticated/pizarra")({
  head: () => ({
    meta: [
      { title: "Tabla Fija en vivo" },
      {
        name: "description",
        content: "Mira la tabla fija de tu banquero, calcula cuánto paga cada caballo y revisa tus tickets.",
      },
      { property: "og:title", content: "Tabla Fija en vivo" },
      { property: "og:description", content: "Multiplicadores fijos, calculadora de pago y el estado di tus tickets." },
    ],
  }),
  component: PizarraPage,
});

function esUno(val: unknown): boolean {
  if (val === 1 || val === true || String(val).trim() === "1") return true;
  const num = Number(val);
  return !Number.isNaN(num) && num === 1;
}

function resolverNombreJugador(perfil: any, session: any): string {
  const candidato =
    perfil?.display_name ??
    perfil?.nombre ??
    perfil?.full_name ??
    perfil?.username ??
    session?.profile?.display_name ??
    session?.profile?.nombre ??
    session?.profile?.full_name ??
    session?.profile?.username ??
    "";
  const limpio = String(candidato ?? "").trim();
  if (limpio) return limpio;
  const email = String(session?.email ?? "").trim();
  if (email.includes("@")) {
    return email.split("@")[0];
  }
  return "Jugador";
}

function valorDe(h: HorseRow | undefined | null, race: Race | null) {
  return Number(
    h?.amount ?? h?.valor ?? h?.multiplier ?? (race as unknown as { valor_ticket?: number })?.valor_ticket ?? 0,
  );
}

// Selección inicial por el instante real de cierre, independiente de la zona horaria.
function carreraMasCercanaCierre<T extends { status: string; close_at?: string | null }>(
  carreras: T[],
  ahora = Date.now(),
): T | null {
  let candidata: T | null = null;
  let cierreMasCercano = Infinity;
  for (const carrera of carreras) {
    if (carrera.status !== "open" || !carrera.close_at) continue;
    const cierre = Date.parse(carrera.close_at);
    if (!Number.isFinite(cierre) || cierre <= ahora || cierre >= cierreMasCercano) continue;
    candidata = carrera;
    cierreMasCercano = cierre;
  }
  return candidata;
}

function PizarraPage() {
  const { data: session } = useSession();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const [selectedHorseId, setSelectedHorseId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitAmount, setUnitAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const quantityInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ticketsSectionRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();

  const userId = session?.userId || session?.profile?.id;

  // PERFIL Y LÍMITES DEL JUGADOR LEÍDOS DIRECTAMENTE DE SU PERFIL (tabla profiles)
  const perfilQ = useQuery({
    queryKey: ["my-profile-pizarra", userId],
    enabled: !!userId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const perfilData = perfilQ.data ?? session?.profile ?? null;
  const canWin = esUno(perfilData?.win);
  const canTabla = esUno(perfilData?.tabla);
  const canRemate = esUno(perfilData?.remate);
  const canDupleta = esUno(perfilData?.dupleta);
  const nombreJugador = useMemo(
    () => resolverNombreJugador(perfilQ.data, session),
    [perfilQ.data, session],
  );

  const racesQ = useQuery({
    queryKey: ["races"],
    enabled: canTabla,
    refetchInterval: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("races")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Race[];
    },
  });

  const allRaces = canTabla ? (racesQ.data ?? []) : [];
  const races = (fecha ? allRaces.filter((r) => r.race_date === fecha) : allRaces).filter(
    (r) => r.status === "open",
  );
  const race = races.find((r) => r.id === raceId) ?? carreraMasCercanaCierre(races);

  const horsesQ = useQuery({
    queryKey: ["horses", race?.id],
    enabled: canTabla && !!race,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("horses")
        .select("*")
        .eq("race_id", race!.id)
        .order("number");
      if (error) throw error;
      return (data ?? []) as HorseRow[];
    },
  });

  const ticketsQ = useQuery({
    queryKey: ["my-tickets", userId, race?.id],
    enabled: canTabla && !!userId && !!race?.id,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select(`
          *,
          horses:horse_id (
            id,
            number,
            name,
            retired,
            blocked
          )
        `)
        .eq("player_id", userId!)
        .eq("race_id", race!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TicketWithHorse[];
    },
  });

  const horses = canTabla ? (horsesQ.data ?? []) : [];
  const tickets = canTabla ? (ticketsQ.data ?? []) : [];
  const sinBanquero = session?.role === "jugador" && !perfilData?.banquero_id;
  const saldo = Number(perfilData?.balance ?? 0);
  const puedeJugar = session?.role === "jugador" && !!perfilData?.banquero_id && canTabla;
  const maxTablasPermitidas = Number(perfilData?.max_tablas ?? 40);

  // LÍMITES REALES CONFIGURADOS EN EL PERFIL DEL JUGADOR (tabla profiles)
  const isInternacional =
    race?.track_type === 1 ||
    race?.track_type === "1" ||
    race?.is_international === true;

  const limitePersonalCarrera = Number(
    isInternacional
      ? perfilData?.limite_tabla_int_carrera ?? perfilData?.limite_int_carrera ?? 100
      : perfilData?.limite_tabla_nac_carrera ?? perfilData?.limite_nac_carrera ?? 120
  );

  const limitePersonalCaballo = Number(
    isInternacional
      ? perfilData?.limite_tabla_int_caballo ?? perfilData?.limite_int_caballo ?? 30
      : perfilData?.limite_tabla_nac_caballo ?? perfilData?.limite_nac_caballo ?? 40
  );

  const primerDisponible = horses.find((h) => !h.retired && !h.blocked);
  const horseId = selectedHorseId && horses.some((h) => h.id === selectedHorseId)
    ? selectedHorseId
    : primerDisponible?.id || horses[0]?.id || "";

  const horse = horses.find((h) => h.id === horseId) ?? primerDisponible ?? null;

  useEffect(() => {
    if (horse) {
      setUnitAmount(String(valorDe(horse, race)));
    }
  }, [horseId, horse, race]);

  useEffect(() => {
    if (!selectedHorseId) return;
    const t = setTimeout(() => {
      quantityInputRef.current?.focus();
      quantityInputRef.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [selectedHorseId]);

  const numTablas = Number.parseInt(quantity, 10) || 1;
  const valorPagoTabla = Number.parseFloat(String(unitAmount).replace(",", ".")) || 0;
  const montoTotal = numTablas * valorPagoTabla;

  // CÁLCULO DE ACUMULADOS ACTUALES DEL JUGADOR EN CANTIDAD DE TABLAS (ESTRICTO POR EJEMPLAR)
  const misTablasCaballo = useMemo(
    () =>
      tickets
        .filter((t) => t.horse_id === horse?.id && t.status !== "cancelled")
        .reduce((acc, t) => acc + Number(t.multiplier || t.amount / (valorDe(horse, race) || 1) || 0), 0),
    [tickets, horse?.id, race],
  );

  const miCantidadAcumuladaCarrera = useMemo(
    () =>
      tickets
        .filter((t) => t.status !== "cancelled")
        .reduce((acc, t) => acc + Number(t.multiplier || 0), 0),
    [tickets],
  );

  // Sumatoria limpia para el ejemplar seleccionado actual
  const miCantidadAcumuladaCaballo = misTablasCaballo;

  const excederiaLimiteTablasCount = misTablasCaballo + numTablas > maxTablasPermitidas;
  const excederiaLimiteCantidadCarrera = miCantidadAcumuladaCarrera + numTablas > limitePersonalCarrera;
  const excederiaLimiteCantidadCaballo = miCantidadAcumuladaCaballo + numTablas > limitePersonalCaballo;

  const isHorseInvalid = !horse || !!horse.retired || !!horse.blocked;
  const sinSaldo = montoTotal > saldo;
  const cerrada = !race || race.status !== "open";

  const isRefreshing =
    perfilQ.isFetching ||
    (canTabla && (racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching));

  async function handleRefresh() {
    await Promise.all([
      perfilQ.refetch(),
      canTabla ? racesQ.refetch() : Promise.resolve(),
      canTabla && race ? horsesQ.refetch() : Promise.resolve(),
      canTabla && race ? ticketsQ.refetch() : Promise.resolve(),
    ]);
    toast.success("Tabla Fija actualizada");
  }

  async function registrarJugada() {
    if (!canTabla) {
      toast.error("No tienes habilitada la modalidad Tabla Fija.");
      return;
    }
    if (!userId || !perfilData?.banquero_id || !race || !horse) return;

    setSaving(true);

    // Refrescar datos antes de validar y registrar para asegurar saldo y límites al día
    await Promise.all([
      perfilQ.refetch(),
      ticketsQ.refetch(),
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
    ]);

    if (horse.retired || horse.blocked) {
      setSaving(false);
      toast.error("Acción denegada: este caballo está retirado o bloqueado y no permite jugadas.");
      return;
    }
    if (excederiaLimiteTablasCount) {
      setSaving(false);
      toast.error(
        `Límite excedido: ya tienes ${misTablasCaballo} tablas en este caballo. Con ${numTablas} más superarías el límite de ${maxTablasPermitidas} tablas.`,
      );
      return;
    }
    if (excederiaLimiteCantidadCarrera) {
      setSaving(false);
      toast.error(
        `Límite de cantidad excedido por carrera: Tu límite personal es ${limitePersonalCarrera} Cantidad. Acumulas ${miCantidadAcumuladaCarrera} Cantidad.`,
      );
      return;
    }
    if (excederiaLimiteCantidadCaballo) {
      setSaving(false);
      toast.error(
        `Límite de cantidad excedido para este caballo: Tu límite personal es ${limitePersonalCaballo} Cantidad. Acumulas ${miCantidadAcumuladaCaballo} Cantidad.`,
      );
      return;
    }
    if (montoTotal <= 0) {
      setSaving(false);
      toast.error("Escribe cuántas tablas vas a jugar");
      return;
    }
    if (sinSaldo) {
      setSaving(false);
      toast.error("No tienes saldo suficiente");
      return;
    }

    const code = newTicketCode();
    const { error } = await supabase.from("tickets").insert({
      race_id: race.id,
      horse_id: horse.id,
      code,
      player_name: nombreJugador,
      player_id: userId,
      banquero_id: perfilData.banquero_id,
      amount: montoTotal,
      multiplier: numTablas,
    });
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`Jugada ${code} registrada: ${numTablas} tablas por Bs ${bs(montoTotal)}`);
    setQuantity("1");
    setUnitAmount(String(valorDe(horse, race)));
    qc.invalidateQueries({ queryKey: ["my-tickets"] });
    qc.invalidateQueries({ queryKey: ["my-profile-pizarra"] });
    qc.invalidateQueries({ queryKey: ["session"] });
    quantityInputRef.current?.focus();
    quantityInputRef.current?.select();
  }

  const bloqueado =
    !canTabla ||
    saving ||
    sinSaldo ||
    montoTotal <= 0 ||
    isHorseInvalid ||
    horses.length === 0 ||
    excederiaLimiteTablasCount ||
    excederiaLimiteCantidadCarrera ||
    excederiaLimiteCantidadCaballo ||
    cerrada;

  return (
    <main className="min-h-screen bg-black text-slate-100 pb-24 select-none">
      <style>{`
        :root {
          --neon-green: #00ff66;
          --neon-glow: rgba(0, 255, 102, 0.35);
          --neon-border: rgba(0, 255, 102, 0.4);
        }
        .bg-neon-card {
          background: #060a08;
          border: 2px solid var(--neon-border);
          box-shadow: 0 0 25px rgba(0, 255, 102, 0.15);
          border-radius: 1.25rem;
        }
        .neon-glow-btn {
          background: #00ff66;
          color: #000000;
          font-weight: 900;
          box-shadow: 0 0 25px rgba(0, 255, 102, 0.5);
          transition: all 0.2s ease;
        }
        .neon-glow-btn:hover:not(:disabled) {
          background: #22c55e;
          box-shadow: 0 0 35px rgba(0, 255, 102, 0.75);
          transform: translateY(-1px);
        }
        .neon-input {
          background: #030504 !important;
          border: 2px solid var(--neon-border) !important;
          color: #00ff66 !important;
          border-radius: 0.85rem !important;
        }
        .neon-input:focus {
          border-color: #00ff66 !important;
          box-shadow: 0 0 15px rgba(0, 255, 102, 0.6) !important;
        }
        @media (max-width: 640px) {
          .neon-input {
            font-size: 20px !important;
          }
        }
      `}</style>

      <div className="mx-auto w-full max-w-xl px-3 sm:px-4 pt-3">
        <AppNav title="Tabla Fija" />

        {/* BARRA DE ACCESOS RÁPIDOS MÓVIL ESTILO REMATES */}
        <div className="my-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {canWin && (
            <Button
              variant="outline"
              size="lg"
              className="gap-2 h-13 bg-black border-2 border-emerald-500/60 text-[#00ff66] hover:bg-emerald-950/60 font-black text-sm shadow-[0_0_12px_rgba(0,255,102,0.2)] rounded-xl"
              asChild
            >
              <Link to="/apuestas-hipicas">
                <Trophy className="h-5 w-5 text-[#00ff66]" />
                <span>Apostar Ganadores</span>
              </Link>
            </Button>
          )}

          {canRemate && (
            <Button
              variant="outline"
              size="lg"
              className="gap-2 h-13 bg-black border-2 border-amber-500/60 text-amber-400 hover:bg-amber-950/60 font-black text-sm shadow-[0_0_12px_rgba(245,158,11,0.2)] rounded-xl"
              asChild
            >
              <Link to="/remates">
                <Flame className="h-5 w-5 text-amber-400" />
                <span>Apuesta Remate</span>
              </Link>
            </Button>
          )}

          {canDupleta && (
            <Button
              variant="outline"
              size="lg"
              className="gap-2 h-13 bg-black border-2 border-emerald-500/60 text-[#00ff66] hover:bg-emerald-950/60 font-black text-sm shadow-[0_0_12px_rgba(0,255,102,0.2)] rounded-xl"
              asChild
            >
              <Link to="/dupleta">
                <Layers className="h-5 w-5 text-[#00ff66]" />
                <span>Dupleta</span>
              </Link>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-emerald-500/60 hover:text-[#00ff66] font-bold text-xs rounded-xl"
            asChild
          >
            <Link to="/depositos">
              <ArrowDownLeft className="h-4 w-4 text-[#00ff66]" />
              <span>Depósitos</span>
            </Link>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-rose-500/60 hover:text-rose-300 font-bold text-xs rounded-xl"
            asChild
          >
            <Link to="/retiros">
              <ArrowUpRight className="h-4 w-4 text-rose-400" />
              <span>Retiros</span>
            </Link>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-emerald-500/60 hover:text-[#00ff66] font-bold text-xs rounded-xl"
            asChild
          >
            <Link to="/movimientos">
              <History className="h-4 w-4 text-[#00ff66]" />
              <span>Movimientos</span>
            </Link>
          </Button>

          {canTabla && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-emerald-500/60 hover:text-[#00ff66] font-bold text-xs rounded-xl"
              onClick={() => ticketsSectionRef.current?.scrollIntoView({ behavior: "smooth" })}
            >
              <TicketIcon className="h-4 w-4 text-[#00ff66]" />
              <span>Jugadas</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-emerald-500/60 hover:text-[#00ff66] font-bold text-xs rounded-xl"
            asChild
          >
            <Link to="/calculadora">
              <Calculator className="h-4 w-4 text-[#00ff66]" />
              <span>Calculadora</span>
            </Link>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 h-12 bg-black border-2 border-zinc-700 text-slate-100 hover:border-emerald-500/60 hover:text-[#00ff66] font-bold text-xs rounded-xl"
            asChild
          >
            <Link to="/retrospectos">
              <BookOpen className="h-4 w-4 text-[#00ff66]" />
              <span>Retrospectos</span>
            </Link>
          </Button>

          {/* SALDO DEL JUGADOR ESTILO TARJETA DOBLE (FOTO REFERENCIA ÁMBAR) */}
          {session?.role === "jugador" && !sinBanquero ? (
            <div className="col-span-2 sm:col-span-1 rounded-2xl border-2 border-amber-500/60 bg-[#0a0603] p-3 shadow-[0_0_20px_rgba(245,158,11,0.2)] text-center space-y-1.5">
              <div className="rounded-xl bg-black border border-amber-500/40 py-2 px-3 shadow-inner">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Tu saldo disponible</p>
                <p className="font-display text-xl sm:text-2xl font-black text-amber-400 drop-shadow-[0_0_10px_rgba(245,158,11,0.6)] mt-0.5">
                  Bs {bs(saldo)}
                </p>
              </div>
              <div className="rounded-xl bg-amber-500 text-black py-2 px-3 shadow-[0_0_15px_rgba(245,158,11,0.5)] flex items-center justify-center gap-1.5 font-black text-xs">
                <TrendingUp className="h-4 w-4 text-black" />
                <span>ACTIVO</span>
              </div>
              <p className="text-[10px] text-slate-300 font-bold truncate">
                {nombreJugador}
              </p>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="gap-2 h-12 font-mono font-black col-span-2 sm:col-span-1 bg-amber-950/80 border-2 border-amber-500/60 text-amber-400 text-sm rounded-xl shadow-[0_0_10px_rgba(245,158,11,0.2)]"
              asChild
            >
              <div>
                <Wallet className="h-5 w-5 text-amber-400" />
                <span>Bs {bs(saldo)}</span>
              </div>
            </Button>
          )}

          {/* BOTÓN DE AYUDA DETALLADA */}
          <Dialog>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 h-12 bg-black col-span-2 sm:col-span-1 border-2 border-amber-500/60 text-amber-400 hover:bg-amber-950/40 font-bold text-xs rounded-xl"
              >
                <HelpCircle className="h-5 w-5" />
                <span>Ayuda</span>
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto bg-zinc-950 text-slate-100 border-2 border-amber-500/50 rounded-2xl font-mono">
              <DialogHeader>
                <DialogTitle className="text-xl flex items-center gap-2 text-white font-black">
                  <HelpCircle className="h-6 w-6 text-amber-400" />
                  Guía de Tabla Fija
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300">
                  Instrucciones sencillas para realizar tus apuestas cómodamente.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm mt-3">
                <div className="space-y-1.5 bg-black/80 p-3.5 rounded-xl border border-amber-500/30">
                  <h4 className="font-bold text-amber-400 text-base">1. Selecciona el Hipódromo y Carrera</h4>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Usa el selector superior para elegir la carrera activa. Verás la lista completa de caballos listos para jugar en pantalla grande.
                  </p>
                </div>

                <div className="space-y-1.5 bg-black/80 p-3.5 rounded-xl border border-amber-500/30">
                  <h4 className="font-bold text-amber-400 text-base">2. Elige tu Caballo y Cantidad</h4>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Haz clic directamente sobre el ejemplar de tu preferencia en la lista o selecciónalo en el formulario inferior. Ingresa la cantidad exacta de tablas.
                  </p>
                </div>

                <div className="space-y-1.5 bg-black/80 p-3.5 rounded-xl border border-amber-500/30">
                  <h4 className="font-bold text-amber-400 text-base">3. Confirma tu Jugada</h4>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    Verifica el monto total en bolívares y presiona el botón ámbar <strong>"CONFIRMAR JUGADA"</strong>. Tu ticket quedará registrado al instante.
                  </p>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {/* BOTÓN ACTUALIZAR */}
        <div className="mb-4 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            className="gap-2 bg-black border-2 border-zinc-700 text-slate-200 hover:border-amber-500/60 hover:text-amber-400 font-bold h-11 px-5 rounded-xl"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className={`h-4 w-4 text-amber-400 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Actualizando..." : "Actualizar Pizarra"}
          </Button>
        </div>

        {/* SIN BANQUERO */}
        {sinBanquero && (
          <section className="bg-neon-card p-6 text-center shadow-[0_0_30px_rgba(245,158,11,0.2)] mb-4 border-2 border-amber-500/40">
            <p className="text-base text-slate-200 font-bold mb-4">
              No estás vinculado con ningún banquero. Pídele su código para ver la pizarra.
            </p>
            <Link
              to="/vincular"
              className="inline-block rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-black uppercase text-black hover:bg-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.6)]"
            >
              Vincularme Ahora
            </Link>
          </section>
        )}

        {/* PARTE DE ABAJO DE TABLA FIJA: SOLO SI PROFILE.TABLA === 1 */}
        {canTabla && !sinBanquero && (
          <>
            <RaceDateFilter value={fecha} onChange={setFecha} count={races.length} />

            {races.length > 0 && (
              <label className="mb-5 block space-y-2 text-xs uppercase tracking-widest text-slate-200 font-black">
                Seleccionar Hipódromo y Carrera
                <select
                  value={race?.id ?? ""}
                  onChange={(e) => {
                    setRaceId(e.target.value);
                    setSelectedHorseId("");
                  }}
                  className="w-full h-14 px-4 text-base font-black normal-case tracking-normal focus:outline-none bg-[#030504] border-2 border-amber-500/50 text-amber-400 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.15)]"
                >
                  {races.map((r) => (
                    <option key={r.id} value={r.id} className="bg-zinc-950 text-amber-400 text-base font-bold">
                      {r.track} · {r.race_number}ª Carrera
                    </option>
                  ))}
                </select>
              </label>
            )}

            {/* PIZARRA DE LA CARRERA ESTILO EXACTO REFERENCIA ÁMBAR */}
            {race ? (
              <section className="rounded-2xl border-2 border-amber-500/50 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(245,158,11,0.15)] space-y-4">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <h2 className="truncate text-xl sm:text-2xl font-black uppercase text-white tracking-wide">
                    {race.track} — {race.race_number}ª Carrera
                  </h2>
                  <span className="shrink-0 rounded-full bg-amber-950 border-2 border-amber-500/60 px-4 py-1 text-xs font-black uppercase text-amber-400">
                    {statusLabel[race.status]}
                  </span>
                </div>

                {/* Premio por cada tabla (Estilo Exacto de la Imagen de Referencia con color Ámbar) */}
                <div className="rounded-2xl border-2 border-amber-500/60 bg-black p-4 shadow-[0_0_25px_rgba(245,158,11,0.2)] space-y-3">
                  <p className="text-center font-black text-xs uppercase tracking-widest text-amber-400">
                    TABLA OFICIAL
                  </p>

                  {/* Bloque superior oscuro */}
                  <div className="rounded-xl bg-[#030504] border-2 border-amber-500/40 py-4 px-3 text-center shadow-inner">
                    <span className="font-display text-3xl sm:text-4xl font-black text-amber-400 tracking-tight drop-shadow-[0_0_12px_rgba(245,158,11,0.6)]">
                      {bs(race.premio_tabla || 0)}
                    </span>
                  </div>

                  {/* Bloque inferior brillante con flecha en color ámbar */}
                  <div className="rounded-xl bg-amber-500 text-black py-3.5 px-4 text-center font-black text-lg sm:text-xl shadow-[0_0_20px_rgba(245,158,11,0.5)] flex items-center justify-center gap-2">
                    <TrendingUp className="h-6 w-6 text-black stroke-[3]" />
                    <span>+ Bs. {bs(race.premio_tabla || 0)}</span>
                  </div>

                  <p className="text-center text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    {nombreJugador}
                  </p>
                </div>

                {/* PANEL INFORMATIVO DE LÍMITES */}
                {puedeJugar && (
                  <div className="rounded-xl border-2 border-amber-500/40 bg-black/90 p-4 text-xs space-y-2 font-mono">
                    <div className="flex items-center gap-2 text-amber-400 font-black border-b border-amber-500/30 pb-2 text-sm">
                      <ShieldCheck className="h-5 w-5" />
                      <span>Tus Límites de Jugada Autorizados</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                      <div>
                        <span className="text-slate-400 block font-bold">Límite por Carrera:</span>
                        <span className="font-black text-white text-sm">{limitePersonalCarrera} Cantidad</span>
                        <span className="block text-[11px] text-amber-400 font-bold mt-0.5">
                          (Acumulado: {miCantidadAcumuladaCarrera})
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block font-bold">Límite por Ejemplar:</span>
                        <span className="font-black text-white text-sm">{limitePersonalCaballo} Cantidad</span>
                        <span className="block text-[11px] text-amber-400 font-bold mt-0.5">
                          (Acumulado: {miCantidadAcumuladaCaballo})
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* LISTA DE CABALLOS ESTILO TARJETAS GRANDES Y VISIBLES */}
                <ul className="divide-y divide-zinc-800 overflow-hidden rounded-xl border-2 border-zinc-700 bg-black/90">
                  {horses.map((h) => {
                    const ganador = race.winner_horse_id === h.id;
                    const isInactivo = h.retired || h.blocked;
                    const seleccionado = h.id === horseId;
                    const valCab = valorDe(h, race);

                    return (
                      <li
                        key={h.id}
                        onClick={() => {
                          if (isInactivo) return;
                          setSelectedHorseId(h.id);
                          setQuantity("1");
                        }}
                        className={`flex cursor-pointer flex-col justify-between gap-3 px-4 py-4.5 sm:flex-row sm:items-center transition-all ${
                          ganador ? "bg-amber-950/70 border-l-4 border-l-amber-400" : ""
                        } ${
                          seleccionado
                            ? "ring-2 ring-inset ring-amber-400 bg-amber-950/50 shadow-[0_0_18px_rgba(245,158,11,0.35)]"
                            : ""
                        } ${
                          isInactivo ? "cursor-not-allowed bg-zinc-950/90 opacity-50" : "hover:bg-zinc-900/85 active:bg-zinc-800"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <span
                            className={`grid h-13 w-13 shrink-0 place-items-center rounded-xl font-mono text-xl font-black ${
                              seleccionado
                                ? "bg-amber-400 text-black shadow-[0_0_18px_rgba(245,158,11,0.8)]"
                                : "bg-black text-amber-400 border-2 border-amber-500/60"
                            }`}
                          >
                            {h.number}
                          </span>
                          <div className="min-w-0">
                            <p className="flex items-center gap-2.5 truncate font-bold text-lg sm:text-xl text-white">
                              {h.name} {ganador && <span className="text-amber-400 font-black">· ¡GANADOR! 🏆</span>}
                              {h.retired && (
                                <span className="rounded bg-rose-950 border border-rose-500 px-2.5 py-0.5 text-xs font-bold text-rose-300">
                                  RETIRADO
                                </span>
                              )}
                              {h.blocked && (
                                <span className="rounded bg-amber-950 border border-amber-500 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                                  BLOQUEADO
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-slate-300 font-mono mt-0.5 font-bold">
                              {!isInactivo ? "Toca para seleccionar este caballo" : "No disponible para jugar"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 sm:justify-end">
                          {!isInactivo ? (
                            <div className="inline-flex flex-col sm:flex-row items-start sm:items-center gap-1.5 sm:gap-2.5 rounded-xl bg-black px-4 py-2 border-2 border-amber-500/50 shadow-sm">
                              <span className="text-xs uppercase font-bold text-slate-300 tracking-wider">Precio tabla:</span>
                              <span className="font-mono text-lg font-black text-amber-400 tracking-wide">
                                Bs {bs(valCab)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                  {horses.length === 0 && (
                    <li className="px-4 py-8 text-center text-sm text-slate-300 font-mono font-bold">
                      La tabla de esta carrera aún no está cargada.
                    </li>
                  )}
                </ul>

                {/* FORMULARIO DE REGISTRO DE JUGADA */}
                {puedeJugar && horses.length > 0 && (
                  <form
                    ref={formRef}
                    className="space-y-4 rounded-2xl border-2 border-amber-500/60 bg-black p-5 shadow-[0_0_25px_rgba(245,158,11,0.2)]"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void registrarJugada();
                    }}
                  >
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                      <h3 className="text-lg sm:text-xl font-black uppercase text-white flex items-center gap-2">
                        <Zap className="w-6 h-6 text-amber-400" /> Registrar jugada
                      </h3>
                      <span className="text-xs font-mono text-amber-400 bg-amber-950/80 px-3 py-1 rounded-lg border border-amber-500/50 font-bold">
                        TABLA FIJA
                      </span>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cab" className="font-black text-sm uppercase text-slate-200">
                        Caballo Seleccionado
                      </Label>
                      <select
                        id="cab"
                        value={horseId}
                        onChange={(e) => {
                          setSelectedHorseId(e.target.value);
                          setQuantity("1");
                        }}
                        className="w-full h-14 px-4 text-base font-black bg-[#030504] border-2 border-amber-500/50 text-amber-400 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.15)] focus:outline-none"
                      >
                        {horses.map((h) => {
                          const desc = h.retired ? " [RETIRADO]" : h.blocked ? " [BLOQUEADO]" : "";
                          return (
                            <option key={h.id} value={h.id} disabled={h.retired || h.blocked} className="bg-zinc-950 text-white text-base">
                              #{h.number} · {h.name} · Precio tabla: Bs {bs(valorDe(h, race))}
                              {desc}
                            </option>
                          );
                        })}
                      </select>
                      {isHorseInvalid && (
                        <p className="text-xs font-bold text-rose-400">
                          El caballo seleccionado está retirado o bloqueado. Por favor elija otro.
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3.5">
                      <div className="space-y-2">
                        <Label htmlFor="qty" className="font-black text-sm uppercase text-slate-200">
                          Cant. Tablas
                        </Label>
                        <Input
                          ref={quantityInputRef}
                          id="qty"
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={quantity}
                          onChange={(e) => setQuantity(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              if (bloqueado) return;
                              formRef.current?.requestSubmit();
                            }
                          }}
                          className="w-full h-15 px-4 text-center font-mono font-black text-2xl bg-[#030504] border-2 border-amber-500/50 text-amber-400 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.15)] focus:outline-none"
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="monto" className="font-black text-sm uppercase text-slate-200">
                          Precio (Bs)
                        </Label>
                        <Input
                          id="monto"
                          inputMode="decimal"
                          value={unitAmount}
                          readOnly
                          className="w-full h-15 px-4 text-right font-mono font-black text-2xl bg-black/60 border-2 border-amber-500/50 text-amber-400 rounded-xl shadow-[0_0_15px_rgba(245,158,11,0.15)] focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* RESUMEN DE LA JUGADA */}
                    <div className="space-y-1.5 rounded-xl bg-zinc-950 border-2 border-amber-500/40 p-4 text-xs sm:text-sm text-slate-200 font-mono">
                      <p>
                        Resumen: <strong className="text-white font-bold">{numTablas} tablas</strong> x{" "}
                        <strong className="text-white font-bold">Bs {bs(valorPagoTabla)}</strong> ={" "}
                        <strong className="font-black text-xl text-amber-400 ml-1">Bs {bs(montoTotal)}</strong>
                      </p>

                      {excederiaLimiteTablasCount && (
                        <p className="pt-1 font-bold text-rose-400">
                          ⚠️ Supera el límite de tablas permitido ({misTablasCaballo + numTablas}/{maxTablasPermitidas})
                        </p>
                      )}

                      {excederiaLimiteCantidadCarrera && (
                        <p className="pt-1 font-bold text-rose-400">
                          ⚠️ Supera tu límite personal por carrera ({miCantidadAcumuladaCarrera + numTablas}/{limitePersonalCarrera})
                        </p>
                      )}

                      {excederiaLimiteCantidadCaballo && (
                        <p className="pt-1 font-bold text-rose-400">
                          ⚠️ Supera tu límite personal en este ejemplar (Máx: {limitePersonalCaballo})
                        </p>
                      )}

                      {sinSaldo && <p className="font-bold text-rose-400">⚠️ No tienes saldo suficiente en cuenta</p>}
                    </div>

                    {/* BOTÓN SUBMIT ÁMBAR BRILLANTE */}
                    <Button
                      type="submit"
                      className="w-full font-black h-15 text-lg uppercase tracking-wider bg-amber-500 text-black hover:bg-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.6)] mt-2 rounded-xl"
                      disabled={bloqueado}
                    >
                      {cerrada
                        ? "CARRERA CERRADA"
                        : excederiaLimiteTablasCount
                        ? "SUPERA LÍMITE DE TABLAS"
                        : excederiaLimiteCantidadCarrera
                        ? "EXCEDE LÍMITE CARRERA"
                        : excederiaLimiteCantidadCaballo
                        ? "EXCEDE LÍMITE EJEMPLAR"
                        : saving
                        ? "REGISTRANDO JUGADA…"
                        : "CONFIRMAR JUGADA"}
                    </Button>
                  </form>
                )}
              </section>
            ) : (
              <p className="bg-neon-card p-6 text-center text-sm text-slate-200 font-bold shadow-[0_0_20px_rgba(245,158,11,0.15)] border-2 border-amber-500/40">
                Tu banquero todavía no ha montado carreras disponibles.
              </p>
            )}

            {/* SECCIÓN MIS TICKETS */}
            <div ref={ticketsSectionRef} />
            <section className="mt-6 rounded-2xl border-2 border-amber-500/50 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(245,158,11,0.15)]">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <h2 className="text-lg sm:text-xl font-black uppercase text-white flex items-center gap-2">
                  <TicketIcon className="w-6 h-6 text-amber-400" /> Mis tickets ({tickets.length})
                </h2>
                <span className="text-xs font-mono text-amber-400 bg-amber-950/80 px-3 py-1 rounded-lg border border-amber-500/50 font-bold">
                  Historial
                </span>
              </div>

              <ul className="mt-4 divide-y divide-zinc-800 overflow-hidden rounded-xl border-2 border-zinc-700 bg-black/90">
                {tickets.map((t) => {
                  const h = t.horses;
                  const isCancelled = t.status === "cancelled" || h?.retired;

                  return (
                    <li
                      key={t.id}
                      className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-4 py-4 ${
                        isCancelled ? "opacity-60 bg-zinc-950/80" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <p
                          className={`truncate font-mono font-black text-base sm:text-lg ${
                            isCancelled ? "line-through text-slate-500" : "text-white"
                          }`}
                        >
                          {t.code}
                        </p>
                        <p className="truncate text-xs sm:text-sm text-slate-300 font-mono mt-1 font-bold">
                          {h ? `#${h.number} · ${h.name}` : "—"} · {Number(t.multiplier)} tablas · Bs {bs(Number(t.amount))}
                          {isCancelled && <span className="text-rose-400 font-bold ml-1.5">(ANULADO / RETIRADO)</span>}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 self-center text-sm sm:text-base font-black font-mono ${
                          isCancelled
                            ? "text-rose-400 line-through"
                            : t.status === "won"
                            ? "text-amber-400 drop-shadow-[0_0_12px_rgba(245,158,11,0.8)]"
                            : t.status === "lost"
                            ? "text-rose-400"
                            : "text-amber-400"
                        }`}
                      >
                        {isCancelled
                          ? "Anulado"
                          : t.status === "won"
                          ? `Bs ${bs(Number(t.payout))}`
                          : t.status === "lost"
                          ? "No pegó"
                          : "En juego"}
                      </span>
                    </li>
                  );
                })}
                {tickets.length === 0 && (
                  <li className="px-4 py-8 text-center text-sm text-slate-300 font-mono font-bold">
                    Aún no tienes tickets registrados para esta carrera.
                  </li>
                )}
              </ul>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
