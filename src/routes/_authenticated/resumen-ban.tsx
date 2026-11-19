/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import {
  RefreshCw,
  Eye,
  X,
  FileText,
  MessageCircle,
  ArrowDownCircle,
  ArrowUpCircle,
  Ticket,
  Flame,
  Calendar,
  Users,
  Search,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/resumen-ban")({
  head: () => ({
    meta: [
      { title: "Resumen del banquero — Tabla Fija" },
      {
        name: "description",
        content: "Ventas, remates, depósitos, retiros y detalle de tickets de tus jugadores.",
      },
      { property: "og:title", content: "Resumen del banquero — Tabla Fija" },
      {
        property: "og:description",
        content: "Ventas y movimientos de tus jugadores.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero"]}>
      <ResumenBanqueroPage />
    </RoleGate>
  ),
});

function todayCaracasISO() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function fechaCaracasISO(iso?: string | null) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function esMovimientoPremio(tipoRaw: string, subTipoRaw: string, descLower: string, estUpper: string) {
  return (
    subTipoRaw.includes("premio") ||
    tipoRaw.includes("premio") ||
    tipoRaw.includes("ganador") ||
    tipoRaw.includes("cobrar") ||
    descLower.includes("pago de remate") ||
    descLower.includes("premio") ||
    descLower.includes("ganador") ||
    ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper)
  );
}

type MovimientoBanquero = {
  id: string;
  player_id: string;
  player_name: string;
  tipo: string;
  sub_tipo: string;
  esPremio: boolean;
  monto: number;
  montoReal: number;
  descripcion: string;
  estado: string;
  created_at: string;
  raw: any;
};

function ResumenBanqueroPage() {
  const { data: session } = useSession();
  const [fechaDesde, setFechaDesde] = useState(todayCaracasISO);
  const [fechaHasta, setFechaHasta] = useState(todayCaracasISO);
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [filtroJugador, setFiltroJugador] = useState("todos");
  const [selectedMovement, setSelectedMovement] = useState<MovimientoBanquero | null>(null);

  // 1. Cargar jugadores vinculados al banquero
  const playersQ = useQuery({
    queryKey: ["banquero-players-resumen", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance")
        .eq("banquero_id", session!.userId)
        .order("display_name", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const playersMap = useMemo(() => {
    const map: Record<string, string> = {};
    (playersQ.data ?? []).forEach((p: any) => {
      map[p.id] = p.display_name || p.email || "Jugador";
    });
    return map;
  }, [playersQ.data]);

  // 2. Cargar todos los movimientos (Tickets, Remates, Depósitos, Retiros)
  const movsQ = useQuery({
    queryKey: ["banquero-resumen-movimientos", session?.userId, Object.keys(playersMap).length],
    enabled: !!session?.userId && !playersQ.isLoading,
    queryFn: async () => {
      const playerIds = Object.keys(playersMap);
      if (playerIds.length === 0) return [];

      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .or(`banquero_id.eq.${session!.userId},player_id.in.(${playerIds.join(",")})`)
        .order("created_at", { ascending: false });

      if (error) throw error;

      return (data ?? []).map((m: any) => {
        const tipoRaw = String(m.tipo || "movimiento").toLowerCase().trim();
        const subTipoRaw = String(m.sub_tipo || "").toLowerCase().trim();
        const descLower = String(m.descripcion || "").toLowerCase().trim();
        const estUpper = String(m.estado || "").toUpperCase().trim();

        const esPremio = esMovimientoPremio(tipoRaw, subTipoRaw, descLower, estUpper);

        let tipoNormalizado = tipoRaw;
        if (
          subTipoRaw.includes("remate") ||
          tipoRaw.includes("remate") ||
          descLower.includes("remate")
        ) {
          tipoNormalizado = "remate";
        } else if (
          subTipoRaw === "deposito" ||
          ["deposito", "reembolso"].includes(tipoRaw) ||
          tipoRaw.includes("deposito")
        ) {
          tipoNormalizado = "deposito";
        } else if (subTipoRaw === "retiro" || tipoRaw.includes("retiro")) {
          tipoNormalizado = "retiro";
        } else if (
          ["apuesta", "ticket", "jugada", "apuesta_win"].includes(tipoRaw) ||
          tipoRaw.includes("ticket") ||
          tipoRaw.includes("tabla") ||
          tipoRaw.includes("win")
        ) {
          tipoNormalizado = "ticket";
        } else if (esPremio) {
          tipoNormalizado = "premio";
        }

        const montoCrudo = Number(m.monto || 0);
        return {
          id: String(m.id),
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          tipo: tipoNormalizado,
          sub_tipo: subTipoRaw,
          esPremio,
          monto: Math.abs(montoCrudo),
          montoReal: montoCrudo,
          descripcion: m.descripcion || `Operación ${m.tipo}`,
          estado: m.estado || "completado",
          created_at: m.created_at,
          raw: m,
        } as MovimientoBanquero;
      });
    },
  });

  const movimientos = movsQ.data ?? [];

  // Filtrado por fecha (Caracas), tipo y jugador
  const movimientosFiltrados = useMemo(() => {
    return movimientos.filter((m) => {
      if (filtroJugador !== "todos" && m.player_id !== filtroJugador) return false;

      if (filtroTipo !== "todos") {
        if (filtroTipo === "ticket" && m.tipo !== "ticket") return false;
        if (filtroTipo === "remate" && m.tipo !== "remate") return false;
        if (filtroTipo === "deposito" && m.tipo !== "deposito") return false;
        if (filtroTipo === "retiro" && m.tipo !== "retiro") return false;
        if (filtroTipo === "premio" && !m.esPremio) return false;
      }

      if (m.created_at) {
        const fechaMov = fechaCaracasISO(m.created_at);
        if (fechaDesde && fechaMov && fechaMov < fechaDesde) return false;
        if (fechaHasta && fechaMov && fechaMov > fechaHasta) return false;
      }

      return true;
    });
  }, [movimientos, filtroJugador, filtroTipo, fechaDesde, fechaHasta]);

  // Cálculos financieros limpios (sin duplicar premios con jugadas)
  const totalJugado = useMemo(() => {
    return movimientosFiltrados
      .filter((m) => {
        const est = String(m.estado || "").toLowerCase();
        return m.tipo === "ticket" && !m.esPremio && !["cancelado", "cancelled", "anulado"].includes(est);
      })
      .reduce((acc, m) => acc + m.monto, 0);
  }, [movimientosFiltrados]);

  const totalRemates = useMemo(() => {
    return movimientosFiltrados
      .filter((m) => {
        const est = String(m.estado || "").toLowerCase();
        return m.tipo === "remate" && !m.esPremio && !["cancelado", "cancelled", "anulado"].includes(est);
      })
      .reduce((acc, m) => acc + m.monto, 0);
  }, [movimientosFiltrados]);

  const totalPremiosPagados = useMemo(() => {
    return movimientosFiltrados
      .filter((m) => {
        const est = String(m.estado || "").toLowerCase();
        return m.esPremio && !["cancelado", "cancelled", "anulado"].includes(est);
      })
      .reduce((acc, m) => acc + m.monto, 0);
  }, [movimientosFiltrados]);

  const totalDepositos = useMemo(() => {
    return movimientosFiltrados
      .filter((m) => {
        const est = String(m.estado || "").toLowerCase();
        return m.tipo === "deposito" && !["cancelado", "cancelled", "anulado"].includes(est);
      })
      .reduce((acc, m) => acc + m.monto, 0);
  }, [movimientosFiltrados]);

  const totalRetiros = useMemo(() => {
    return movimientosFiltrados
      .filter((m) => {
        const est = String(m.estado || "").toLowerCase();
        return m.tipo === "retiro" && !["cancelado", "cancelled", "anulado"].includes(est);
      })
      .reduce((acc, m) => acc + m.monto, 0);
  }, [movimientosFiltrados]);

  // Utilidad neta de la banca en el periodo (Ventas + Remates - Premios)
  const balanceBanca = totalJugado + totalRemates - totalPremiosPagados;

  const handleShareWhatsApp = () => {
    const jugadorLabel =
      filtroJugador === "todos"
        ? "Todos los jugadores"
        : playersMap[filtroJugador] || "Jugador";
    const msg =
      `📊 *RESUMEN GENERAL DEL BANQUERO*\n` +
      `👤 Jugador: ${jugadorLabel}\n` +
      `📅 Periodo: ${fechaDesde || "Inicio"} al ${fechaHasta || "Hoy"}\n\n` +
      `🎟️ *Jugado (Tickets):* Bs. ${bs(totalJugado)}\n` +
      `🔥 *Jugado en Remates:* Bs. ${bs(totalRemates)}\n` +
      `🏆 *Premios Ganados:* Bs. ${bs(totalPremiosPagados)}\n` +
      `💵 *Depósitos:* Bs. ${bs(totalDepositos)}\n` +
      `💸 *Retiros:* Bs. ${bs(totalRetiros)}\n` +
      `📈 *Balance Banca:* Bs. ${bs(balanceBanca)}\n`;

    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-6 pb-24">
      <div className="mx-auto w-full max-w-5xl space-y-6 pt-4">
        <AppNav title="Resumen del Banquero" subtitle="Panel del Banquero" />

        <div className="rounded-2xl border-2 border-[#00ff66]/40 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_25px_rgba(0,255,102,0.1)] space-y-6">
          {/* CABECERA Y BOTÓN ACTUALIZAR GRANDE */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#00ff66]/30 pb-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
                RESUMEN DE VENTAS Y REMATES
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                Consulta clara de tickets, remates y movimientos de tus jugadores.
              </p>
            </div>
            <Button
              size="lg"
              variant="outline"
              disabled={movsQ.isFetching}
              onClick={async () => {
                await Promise.all([playersQ.refetch(), movsQ.refetch()]);
                toast.success("Datos actualizados");
              }}
              className="h-12 px-5 text-sm sm:text-base font-black uppercase tracking-wider border-2 border-[#00ff66] bg-[#00ff66]/15 text-[#00ff66] hover:bg-[#00ff66] hover:text-black transition-all"
            >
              <RefreshCw className={`h-5 w-5 mr-2 ${movsQ.isFetching ? "animate-spin" : ""}`} />
              {movsQ.isFetching ? "Cargando..." : "Actualizar"}
            </Button>
          </div>

          {/* FILTROS GRANDES Y CLAROS PARA FÁCIL LECTURA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-[#00ff66]/30 bg-black/80 p-4">
            <div className="space-y-1.5">
              <Label className="text-xs sm:text-sm uppercase font-bold text-[#00ff66] flex items-center gap-1.5">
                <Calendar className="h-4 w-4" /> Desde Fecha:
              </Label>
              <Input
                type="date"
                value={fechaDesde}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaDesde(val);
                  if (fechaHasta && val && val > fechaHasta) setFechaHasta(val);
                }}
                className="h-12 text-base font-bold bg-black border-2 border-[#00ff66]/50 text-white px-3"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs sm:text-sm uppercase font-bold text-[#00ff66] flex items-center gap-1.5">
                <Calendar className="h-4 w-4" /> Hasta Fecha:
              </Label>
              <Input
                type="date"
                value={fechaHasta}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaHasta(val);
                  if (fechaDesde && val && val < fechaDesde) setFechaDesde(val);
                }}
                className="h-12 text-base font-bold bg-black border-2 border-[#00ff66]/50 text-white px-3"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs sm:text-sm uppercase font-bold text-[#00ff66] flex items-center gap-1.5">
                <Users className="h-4 w-4" /> Jugador:
              </Label>
              <select
                value={filtroJugador}
                onChange={(e) => setFiltroJugador(e.target.value)}
                className="h-12 w-full rounded-lg border-2 border-[#00ff66]/50 bg-black px-3 text-base font-bold text-white focus:border-[#00ff66] focus:outline-none"
              >
                <option value="todos">Todos los jugadores</option>
                {(playersQ.data ?? []).map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name || p.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs sm:text-sm uppercase font-bold text-[#00ff66] flex items-center gap-1.5">
                <Search className="h-4 w-4" /> Tipo de Jugada:
              </Label>
              <select
                value={filtroTipo}
                onChange={(e) => setFiltroTipo(e.target.value)}
                className="h-12 w-full rounded-lg border-2 border-[#00ff66]/50 bg-black px-3 text-base font-bold text-white focus:border-[#00ff66] focus:outline-none"
              >
                <option value="todos">Todos (Tickets y Remates)</option>
                <option value="ticket">Solo Jugadas / Tickets</option>
                <option value="remate">Solo Remates</option>
                <option value="premio">Solo Premios</option>
                <option value="deposito">Depósitos</option>
                <option value="retiro">Retiros</option>
              </select>
            </div>
          </div>

          {/* TARJETAS DE TOTALES CON NÚMEROS GRANDES Y ALTO CONTRASTE */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border-2 border-cyan-500/50 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-cyan-300 block">
                🎟️ Total Jugado (Tickets)
              </span>
              <span className="text-2xl sm:text-3xl font-black text-white mt-1 block">
                Bs. {bs(totalJugado)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-amber-500/60 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-amber-400 block">
                🔥 Total Jugado en Remates
              </span>
              <span className="text-2xl sm:text-3xl font-black text-amber-300 mt-1 block">
                Bs. {bs(totalRemates)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-rose-500/50 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-rose-400 block">
                🏆 Premios Ganados
              </span>
              <span className="text-2xl sm:text-3xl font-black text-rose-300 mt-1 block">
                Bs. {bs(totalPremiosPagados)}
              </span>
            </div>

            <div className="rounded-xl border border-[#00ff66]/40 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-slate-300 block">
                💵 Depósitos Recibidos
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#00ff66] mt-1 block">
                Bs. {bs(totalDepositos)}
              </span>
            </div>

            <div className="rounded-xl border border-[#00ff66]/40 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-slate-300 block">
                💸 Retiros Pagados
              </span>
              <span className="text-xl sm:text-2xl font-black text-slate-200 mt-1 block">
                Bs. {bs(totalRetiros)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/10 p-4">
              <span className="text-xs sm:text-sm uppercase font-black text-[#00ff66] block">
                📈 Balance Neto Banca
              </span>
              <span className={`text-2xl sm:text-3xl font-black mt-1 block ${balanceBanca >= 0 ? "text-white" : "text-rose-400"}`}>
                Bs. {bs(balanceBanca)}
              </span>
            </div>
          </div>

          {/* BOTÓN WHATSAPP GRANDE */}
          <Button
            onClick={handleShareWhatsApp}
            className="w-full h-12 bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase tracking-wider text-sm sm:text-base shadow-[0_0_15px_rgba(37,211,102,0.3)]"
          >
            <MessageCircle className="h-5 w-5 mr-2 fill-black" />
            Enviar Resumen por WhatsApp
          </Button>

          {/* LISTADO DE MOVIMIENTOS CON LETRA GRANDE Y BOTÓN OJO VISIBLE */}
          <div className="space-y-3 pt-2">
            <h2 className="text-lg sm:text-xl font-black text-white border-b border-[#00ff66]/30 pb-2">
              Detalle de Jugadas y Movimientos ({movimientosFiltrados.length})
            </h2>

            {movsQ.isLoading ? (
              <p className="py-10 text-center text-base text-[#00ff66] animate-pulse">
                Cargando jugadas y remates...
              </p>
            ) : movimientosFiltrados.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#00ff66]/40 p-8 text-center text-base text-slate-300">
                No hay jugadas ni remates registrados en las fechas seleccionadas.
              </div>
            ) : (
              <div className="space-y-3">
                {movimientosFiltrados.map((m) => {
                  const fechaHora = m.created_at
                    ? new Date(m.created_at).toLocaleString("es-VE", { timeZone: "America/Caracas" })
                    : "";
                  const isRemate = m.tipo === "remate";
                  const isDeposito = m.tipo === "deposito";
                  const isRetiro = m.tipo === "retiro";
                  const estUpper = String(m.estado || "").toUpperCase();
                  const isGanador = m.esPremio || ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);
                  const isPerdedor = ["PERDEDOR", "LOST", "PERDIÓ"].includes(estUpper);

                  return (
                    <div
                      key={m.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-[#00ff66]/25 bg-black/90 p-4 hover:border-[#00ff66]/70 transition-all"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="mt-1 shrink-0">
                          {isRemate ? (
                            <Flame className="h-7 w-7 text-amber-400" />
                          ) : isDeposito ? (
                            <ArrowDownCircle className="h-7 w-7 text-[#00ff66]" />
                          ) : isRetiro ? (
                            <ArrowUpCircle className="h-7 w-7 text-rose-400" />
                          ) : (
                            <Ticket className="h-7 w-7 text-cyan-400" />
                          )}
                        </div>

                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-black uppercase border ${
                                isRemate
                                  ? "bg-amber-950 text-amber-300 border-amber-500/50"
                                  : isDeposito
                                  ? "bg-emerald-950 text-[#00ff66] border-[#00ff66]/50"
                                  : isRetiro
                                  ? "bg-rose-950 text-rose-300 border-rose-500/50"
                                  : "bg-cyan-950 text-cyan-300 border-cyan-500/50"
                              }`}
                            >
                              {isRemate ? "🔥 REMATE" : m.tipo.toUpperCase()}
                            </span>
                            <span className="text-sm sm:text-base font-black text-white">
                              {m.player_name}
                            </span>
                          </div>

                          <p className="text-sm sm:text-base text-slate-200 font-semibold break-words">
                            {m.descripcion}
                          </p>

                          <p className="text-xs sm:text-sm text-slate-400">
                            📅 {fechaHora}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 border-t sm:border-t-0 border-slate-800 pt-3 sm:pt-0 shrink-0">
                        <div className="text-left sm:text-right">
                          <p
                            className={`text-lg sm:text-xl font-black ${
                              isRemate
                                ? "text-amber-400"
                                : isDeposito
                                ? "text-[#00ff66]"
                                : isRetiro
                                ? "text-rose-400"
                                : "text-cyan-300"
                            }`}
                          >
                            Bs. {bs(m.monto)}
                          </p>
                          <span
                            className={`text-xs sm:text-sm font-black uppercase ${
                              isGanador
                                ? "text-[#00ff66]"
                                : isPerdedor
                                ? "text-rose-400"
                                : "text-amber-300"
                            }`}
                          >
                            {isGanador
                              ? "🏆 GANADOR"
                              : isPerdedor
                              ? "❌ PERDIÓ"
                              : m.estado}
                          </span>
                        </div>

                        {/* BOTÓN GRANDE DE OJO PARA VER DETALLE DEL TICKET / REMATE */}
                        <Button
                          onClick={() => setSelectedMovement(m)}
                          className="h-11 px-4 bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black border-2 border-cyan-500/60 font-black text-sm flex items-center gap-2 transition-all"
                          title="Ver detalle completo del ticket o remate"
                        >
                          <Eye className="h-5 w-5" />
                          <span>VER TICKET</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL DE DETALLE DEL TICKET / REMATE CON LETRA GRANDE */}
      {selectedMovement && (
        <TicketDetailModal
          movement={selectedMovement}
          onClose={() => setSelectedMovement(null)}
        />
      )}
    </main>
  );
}

function TicketDetailModal({
  movement,
  onClose,
}: {
  movement: MovimientoBanquero;
  onClose: () => void;
}) {
  const [detalles, setDetalles] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    async function loadDetails() {
      try {
        setLoading(true);
        const raw = movement.raw;
        if (!raw) return;

        // 1. Buscar si es Ticket / Jugada
        const ticketId = raw.ticket_id || raw.referencia_id || raw.id;
        if (ticketId && movement.tipo === "ticket") {
          const { data: ticketData } = await supabase
            .from("tickets")
            .select("*, ticket_items(*)")
            .eq("id", ticketId)
            .maybeSingle();

          if (ticketData) {
            setDetalles(ticketData);
            return;
          }
        }

        // 2. Buscar si es Remate
        if (movement.tipo === "remate") {
          const remateId = raw.referencia_id || raw.id;
          if (remateId) {
            const { data: remateData } = await supabase
              .from("remates")
              .select("*")
              .eq("id", remateId)
              .maybeSingle();

            if (remateData) {
              setDetalles(remateData);
              return;
            }
          }
        }

        setDetalles(raw);
      } catch (err) {
        console.error("Error cargando detalle:", err);
      } finally {
        setLoading(false);
      }
    }

    loadDetails();
  }, [movement]);

  const estUpper = String(movement.estado || "").toUpperCase();
  const isGanador = movement.esPremio || ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);
  const isPerdedor = ["PERDEDOR", "LOST", "PERDIÓ"].includes(estUpper);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-6 font-mono">
      <div className="w-full max-w-xl rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-5 sm:p-6 shadow-[0_0_50px_rgba(0,255,102,0.25)] text-white space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#00ff66]/40 pb-3">
          <div className="flex items-center gap-2.5 text-[#00ff66] font-black text-lg sm:text-xl">
            <FileText className="h-6 w-6" />
            <span>DETALLE DE LA JUGADA</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-10 w-10 text-slate-300 hover:text-white hover:bg-slate-800 rounded-full"
          >
            <X className="h-6 w-6" />
          </Button>
        </div>

        <div className="space-y-4 text-sm sm:text-base">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#00ff66]/30 bg-black p-4">
            <div>
              <span className="text-xs uppercase text-slate-400 block">Jugador:</span>
              <span className="font-black text-white text-base sm:text-lg">
                {movement.player_name}
              </span>
            </div>
            <div>
              <span className="text-xs uppercase text-slate-400 block">Monto:</span>
              <span className="font-black text-[#00ff66] text-lg sm:text-xl">
                Bs. {bs(movement.monto)}
              </span>
            </div>
            <div>
              <span className="text-xs uppercase text-slate-400 block">Tipo:</span>
              <span className="font-bold text-amber-300 uppercase">
                {movement.esPremio ? `${movement.tipo} (premio)` : movement.tipo}
              </span>
            </div>
            <div>
              <span className="text-xs uppercase text-slate-400 block">Resultado:</span>
              <span
                className={`font-black uppercase ${
                  isGanador
                    ? "text-[#00ff66]"
                    : isPerdedor
                    ? "text-rose-400"
                    : "text-amber-300"
                }`}
              >
                {isGanador ? "🏆 GANÓ" : isPerdedor ? "❌ PERDIÓ" : movement.estado}
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/40 bg-black p-4 space-y-3">
            <span className="text-sm uppercase font-black text-cyan-300 block">
              🐎 EJEMPLAR / CABALLO JUGADO:
            </span>

            {loading ? (
              <p className="text-base text-slate-300 animate-pulse">
                Buscando datos del caballo...
              </p>
            ) : detalles?.ticket_items && detalles.ticket_items.length > 0 ? (
              <div className="space-y-3">
                {detalles.ticket_items.map((item: any, idx: number) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-[#00ff66]/40 bg-[#060a08] p-3 space-y-1"
                  >
                    <p className="text-lg sm:text-xl font-black text-[#00ff66]">
                      #{item.numero_caballo || item.caballo_numero || "?"}{" "}
                      {item.nombre_caballo || item.caballo_nombre || "Ejemplar"}
                    </p>
                    <p className="text-sm sm:text-base text-slate-200">
                      Carrera: <strong>{item.carrera || "?"}</strong>{" "}
                      {item.hipodromo ? `· ${item.hipodromo}` : ""}
                    </p>
                    {item.monto_jugado && (
                      <p className="text-sm text-slate-300">
                        Monto: Bs. {bs(item.monto_jugado)}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : detalles?.caballo_nombre || detalles?.nombre_caballo || detalles?.ejemplar ? (
              <div className="rounded-lg border border-amber-500/50 bg-[#060a08] p-3 space-y-1">
                <p className="text-lg sm:text-xl font-black text-amber-300">
                  #{detalles.numero || detalles.caballo_id || "?"}{" "}
                  {detalles.caballo_nombre || detalles.nombre_caballo || detalles.ejemplar}
                </p>
                <p className="text-sm sm:text-base text-slate-200">
                  Carrera: <strong>{detalles.carrera || "?"}</strong>{" "}
                  {detalles.hipodromo ? `· ${detalles.hipodromo}` : ""}
                </p>
              </div>
            ) : (
              <p className="text-base text-white font-semibold">
                {movement.descripcion}
              </p>
            )}
          </div>
        </div>

        <Button
          onClick={onClose}
          className="w-full h-12 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider text-base"
        >
          Cerrar Detalle
        </Button>
      </div>
    </div>
  );
}
