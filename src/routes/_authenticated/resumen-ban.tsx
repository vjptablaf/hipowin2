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

function horaCaracasStr(iso?: string | null) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "N/D";
  return new Date(iso).toLocaleTimeString("es-VE", {
    timeZone: "America/Caracas",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function esEstadoGanador(status?: string | null) {
  const est = String(status || "").toUpperCase().trim();
  return ["GANADOR", "WON", "COBRADO", "GANÓ", "GANO"].includes(est);
}

function esEstadoPerdedor(status?: string | null) {
  const est = String(status || "").toUpperCase().trim();
  return ["PERDEDOR", "LOST", "PERDIÓ", "PERDIO"].includes(est);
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
    esEstadoGanador(estUpper)
  );
}

type MovimientoBanquero = {
  id: string;
  player_id: string;
  player_name: string;
  tipo: string;
  tipoJugadaLabel: string;
  sub_tipo: string;
  esPremio: boolean;
  monto: number;
  montoReal: number;
  montoPremio: number;
  serial: string;
  hipodromo: string;
  carrera: string;
  caballo: string;
  horaJugada: string;
  resultadoLabel: "GANÓ" | "PERDIÓ" | "PENDIENTE";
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

  const allPlayerIds = useMemo(() => Object.keys(playersMap), [playersMap]);
  const targetPlayerIds = useMemo(() => {
    if (filtroJugador !== "todos") return [filtroJugador];
    return allPlayerIds;
  }, [filtroJugador, allPlayerIds]);

  // 2. Carreras y caballos en el rango de fechas para enriquecer tickets de Tabla Fija
  const carrerasCtxQ = useQuery({
    queryKey: ["banquero-resumen-carreras-horses", fechaDesde, fechaHasta],
    queryFn: async () => {
      let rQuery = supabase.from("races").select("id, race_number, track, premio_tabla, race_date");
      if (fechaDesde) rQuery = rQuery.gte("race_date", fechaDesde);
      if (fechaHasta) rQuery = rQuery.lte("race_date", fechaHasta);
      const { data: racesData } = await rQuery;
      const races = racesData ?? [];
      if (races.length === 0) {
        return { racesMap: {} as Record<string, any>, horsesMap: {} as Record<string, any> };
      }
      const raceIds = races.map((r: any) => r.id);
      const { data: horsesData } = await supabase
        .from("horses")
        .select("id, race_id, number, name")
        .in("race_id", raceIds);

      const racesMap: Record<string, any> = {};
      races.forEach((r: any) => {
        racesMap[r.id] = r;
      });

      const horsesMap: Record<string, any> = {};
      (horsesData ?? []).forEach((h: any) => {
        horsesMap[h.id] = h;
      });

      return { racesMap, horsesMap };
    },
  });

  // 3. Tickets de Tabla Fija en el rango
  const ticketsTablaQ = useQuery({
    queryKey: ["banquero-resumen-tickets-tf", targetPlayerIds, fechaDesde, fechaHasta, Object.keys(carrerasCtxQ.data?.racesMap ?? {}).length],
    enabled: targetPlayerIds.length > 0,
    queryFn: async () => {
      const racesMap = carrerasCtxQ.data?.racesMap ?? {};
      const raceIds = Object.keys(racesMap);
      if (raceIds.length === 0) return [];

      const { data, error } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, amount, multiplier, status, payout, code, created_at")
        .in("player_id", targetPlayerIds)
        .in("race_id", raceIds);

      if (error) return [];
      return (data ?? []).filter((t: any) => !["cancelled", "cancelado", "anulado"].includes(String(t.status || "").toLowerCase()));
    },
  });

  // 4. Apuestas Win / Place / Show en el rango
  const apuestasWinQ = useQuery({
    queryKey: ["banquero-resumen-apuestas-win", targetPlayerIds, fechaDesde, fechaHasta],
    enabled: targetPlayerIds.length > 0,
    queryFn: async () => {
      let q = supabase.from("apuestas_win").select("*").in("user_id", targetPlayerIds);
      if (fechaDesde) q = q.gte("fecha", fechaDesde);
      if (fechaHasta) q = q.lte("fecha", fechaHasta);
      const { data, error } = await q;
      if (error) return [];
      return (data ?? []).filter((t: any) => !["cancelled", "cancelado", "anulado"].includes(String(t.status || "").toLowerCase()));
    },
  });

  // 5. Movimientos contables (Tickets, Remates, Depósitos, Retiros)
  const movsQ = useQuery({
    queryKey: ["banquero-resumen-movimientos", session?.userId, allPlayerIds.length],
    enabled: !!session?.userId && !playersQ.isLoading,
    queryFn: async () => {
      if (allPlayerIds.length === 0) return [];

      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .or(`banquero_id.eq.${session!.userId},player_id.in.(${allPlayerIds.join(",")})`)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const racesMap = carrerasCtxQ.data?.racesMap ?? {};
      const horsesMap = carrerasCtxQ.data?.horsesMap ?? {};

      return (data ?? []).map((m: any) => {
        const tipoRaw = String(m.tipo || "movimiento").toLowerCase().trim();
        const subTipoRaw = String(m.sub_tipo || "").toLowerCase().trim();
        const descLower = String(m.descripcion || "").toLowerCase().trim();
        const estUpper = String(m.estado || "").toUpperCase().trim();

        const esPremio = esMovimientoPremio(tipoRaw, subTipoRaw, descLower, estUpper);

        let tipoNormalizado = tipoRaw;
        let tipoJugadaLabel = (m.tipo || "MOVIMIENTO").toString().toUpperCase();

        if (
          subTipoRaw.includes("remate") ||
          tipoRaw.includes("remate") ||
          descLower.includes("remate")
        ) {
          tipoNormalizado = "remate";
          tipoJugadaLabel = "REMATE";
        } else if (
          subTipoRaw === "deposito" ||
          ["deposito", "reembolso"].includes(tipoRaw) ||
          tipoRaw.includes("deposito")
        ) {
          tipoNormalizado = "deposito";
          tipoJugadaLabel = tipoRaw.includes("reembolso") ? "REEMBOLSO" : "DEPÓSITO";
        } else if (subTipoRaw === "retiro" || tipoRaw.includes("retiro")) {
          tipoNormalizado = "retiro";
          tipoJugadaLabel = "RETIRO";
        } else if (
          ["apuesta", "ticket", "jugada", "apuesta_win"].includes(tipoRaw) ||
          tipoRaw.includes("ticket") ||
          tipoRaw.includes("tabla") ||
          tipoRaw.includes("win")
        ) {
          tipoNormalizado = "ticket";
          tipoJugadaLabel = tipoRaw.includes("win") ? "WIN / PLACE / SHOW" : "TABLA FIJA";
        } else if (esPremio) {
          tipoNormalizado = "premio";
          tipoJugadaLabel = "PREMIO";
        }

        const raceRef = m.race_id ? racesMap[m.race_id] : null;
        const horseRef = m.horse_id ? horsesMap[m.horse_id] : null;

        const montoCrudo = Number(m.monto || 0);
        const absMonto = Math.abs(montoCrudo);
        const gano = esPremio || esEstadoGanador(estUpper);
        const perdio = !gano && esEstadoPerdedor(estUpper);

        return {
          id: String(m.id),
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          tipo: tipoNormalizado,
          tipoJugadaLabel,
          sub_tipo: subTipoRaw,
          esPremio,
          monto: absMonto,
          montoReal: montoCrudo,
          montoPremio: gano ? absMonto : 0,
          serial: m.code || m.nroticket || m.referencia_id || m.ticket_id || String(m.id),
          hipodromo: m.hipodromo || m.track || raceRef?.track || "N/D",
          carrera: m.carrera || (m.race_number ? `${m.race_number}ª Carrera` : raceRef?.race_number ? `${raceRef.race_number}ª Carrera` : "N/D"),
          caballo:
            m.caballo_nombre ||
            m.nombre_caballo ||
            m.ejemplar ||
            (horseRef ? `#${horseRef.number} ${horseRef.name}` : "") ||
            m.descripcion ||
            "Ejemplar",
          horaJugada: horaCaracasStr(m.created_at),
          resultadoLabel: gano ? "GANÓ" : perdio ? "PERDIÓ" : "PENDIENTE",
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

  // Totales de Depósitos y Retiros desde movimientos filtrados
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

  // Totales consolidados alineados con banquero_jugadores (Remates + Tabla Fija + Win)
  const consolidado = useMemo(() => {
    const racesMap = carrerasCtxQ.data?.racesMap ?? {};
    const ticketsList = ticketsTablaQ.data ?? [];
    const winList = apuestasWinQ.data ?? [];

    let tfJugado = 0;
    let tfGanado = 0;
    ticketsList.forEach((t: any) => {
      const rInfo = racesMap[t.race_id];
      const cantTablas = Number(t.multiplier ?? 1);
      const premioBase = Number(rInfo?.premio_tabla ?? 1000);
      const pagoReal = Number(t.payout ?? 0);
      const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * premioBase;

      tfJugado += Number(t.amount || 0);
      if (esEstadoGanador(t.status)) {
        tfGanado += pagoMostrar;
      }
    });

    let winJugado = 0;
    let winGanado = 0;
    winList.forEach((w: any) => {
      winJugado += Number(w.monto || 0);
      if (esEstadoGanador(w.status)) {
        winGanado += Number(w.monto_pagar || 0);
      }
    });

    const movsRemateEnRango = movimientos.filter((m) => {
      if (filtroJugador !== "todos" && m.player_id !== filtroJugador) return false;
      const est = String(m.estado || "").toLowerCase();
      if (["cancelado", "cancelled", "anulado"].includes(est)) return false;
      if (m.tipo !== "remate") return false;
      const fechaMov = fechaCaracasISO(m.created_at);
      if (fechaDesde && fechaMov && fechaMov < fechaDesde) return false;
      if (fechaHasta && fechaMov && fechaMov > fechaHasta) return false;
      return true;
    });

    let rematesJugados = 0;
    let rematesGanados = 0;
    movsRemateEnRango.forEach((m) => {
      if (m.esPremio) rematesGanados += m.monto;
      else rematesJugados += m.monto;
    });

    // Respaldo si no hay registros en tickets/apuestas_win pero sí movimientos de ticket
    const movsTicketEnRango = movimientosFiltrados.filter((m) => {
      const est = String(m.estado || "").toLowerCase();
      return m.tipo === "ticket" && !m.esPremio && !["cancelado", "cancelled", "anulado"].includes(est);
    });
    const movsTicketMonto = movsTicketEnRango.reduce((acc, m) => acc + m.monto, 0);

    const totalTicketsJugado = tfJugado + winJugado > 0 ? tfJugado + winJugado : movsTicketMonto;
    const totalPremios =
      rematesGanados + tfGanado + winGanado > 0
        ? rematesGanados + tfGanado + winGanado
        : movimientosFiltrados
            .filter((m) => m.esPremio && !["cancelado", "cancelled", "anulado"].includes(String(m.estado || "").toLowerCase()))
            .reduce((acc, m) => acc + m.monto, 0);

    return {
      totalTicketsJugado,
      rematesJugados,
      totalPremios,
    };
  }, [carrerasCtxQ.data?.racesMap, ticketsTablaQ.data, apuestasWinQ.data, movimientos, movimientosFiltrados, filtroJugador, fechaDesde, fechaHasta]);

  const totalJugado = consolidado.totalTicketsJugado;
  const totalRemates = consolidado.rematesJugados;
  const totalPremiosPagados = consolidado.totalPremios;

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
              disabled={movsQ.isFetching || ticketsTablaQ.isFetching || apuestasWinQ.isFetching}
              onClick={async () => {
                await Promise.all([
                  playersQ.refetch(),
                  carrerasCtxQ.refetch(),
                  ticketsTablaQ.refetch(),
                  apuestasWinQ.refetch(),
                  movsQ.refetch(),
                ]);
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
                  const isGanador = m.resultadoLabel === "GANÓ";
                  const isPerdedor = m.resultadoLabel === "PERDIÓ";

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
                            📅 {fechaHora} · Serial: <span className="text-slate-300 font-bold">{m.serial}</span>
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
                              ? "🏆 GANÓ"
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

      {/* MODAL DE DETALLE DEL TICKET CON FORMATO DE TICKET Y LOS 9 CAMPOS REQUERIDOS */}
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
  const [ticketInfo, setTicketInfo] = useState<{
    hipodromo: string;
    carrera: string;
    horaJugada: string;
    serial: string;
    caballo: string;
    tipoJugada: string;
    montoJugada: number;
    gano: boolean;
    perdio: boolean;
    montoSiGano: number;
    items: Array<{
      caballo: string;
      carrera: string;
      hipodromo: string;
      monto: number | null;
      premio: number | null;
    }>;
  }>(() => ({
    hipodromo: movement.hipodromo || "N/D",
    carrera: movement.carrera || "N/D",
    horaJugada: movement.horaJugada || horaCaracasStr(movement.created_at),
    serial: movement.serial || movement.id,
    caballo: movement.caballo || movement.descripcion,
    tipoJugada: movement.tipoJugadaLabel || movement.tipo.toUpperCase(),
    montoJugada: movement.monto,
    gano: movement.resultadoLabel === "GANÓ",
    perdio: movement.resultadoLabel === "PERDIÓ",
    montoSiGano: movement.resultadoLabel === "GANÓ" ? movement.montoPremio : 0,
    items: [],
  }));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadDetails() {
      try {
        setLoading(true);
        const raw = movement.raw || {};
        const refId = raw.ticket_id || raw.referencia_id || raw.id;

        if (refId && movement.tipo === "ticket") {
          const { data: ticketData } = await supabase
            .from("tickets")
            .select("*, ticket_items(*)")
            .eq("id", refId)
            .maybeSingle();

          if (ticketData && active) {
            let raceObj: any = null;
            let horseObj: any = null;

            if (ticketData.race_id) {
              const { data: rData } = await supabase
                .from("races")
                .select("race_number, track, premio_tabla")
                .eq("id", ticketData.race_id)
                .maybeSingle();
              raceObj = rData;
            }

            if (ticketData.horse_id) {
              const { data: hData } = await supabase
                .from("horses")
                .select("number, name")
                .eq("id", ticketData.horse_id)
                .maybeSingle();
              horseObj = hData;
            }

            const ganoTicket = movement.esPremio || esEstadoGanador(ticketData.status);
            const perdioTicket = !ganoTicket && esEstadoPerdedor(ticketData.status);
            const montoApuesta = Number(ticketData.amount ?? movement.monto ?? 0);
            const cantTablas = Number(ticketData.multiplier ?? 1);
            const premioBase = Number(raceObj?.premio_tabla ?? 1000);
            const pagoCalc =
              Number(ticketData.payout ?? 0) > 0
                ? Number(ticketData.payout)
                : cantTablas * premioBase;

            const itemsList = Array.isArray(ticketData.ticket_items)
              ? ticketData.ticket_items.map((it: any) => ({
                  caballo: `#${it.numero_caballo || it.caballo_numero || horseObj?.number || "?"} ${
                    it.nombre_caballo || it.caballo_nombre || horseObj?.name || "Ejemplar"
                  }`,
                  carrera: it.carrera || (raceObj?.race_number ? `${raceObj.race_number}ª Carrera` : "N/D"),
                  hipodromo: it.hipodromo || raceObj?.track || movement.hipodromo || "N/D",
                  monto: it.monto_jugado != null ? Number(it.monto_jugado) : null,
                  premio: it.premio != null ? Number(it.premio) : null,
                }))
              : [];

            const caballoPrincipal =
              itemsList[0]?.caballo ||
              (horseObj ? `#${horseObj.number} ${horseObj.name}` : movement.caballo);

            setTicketInfo({
              hipodromo: itemsList[0]?.hipodromo || raceObj?.track || movement.hipodromo || "N/D",
              carrera:
                itemsList[0]?.carrera ||
                (raceObj?.race_number ? `${raceObj.race_number}ª Carrera` : movement.carrera || "N/D"),
              horaJugada: horaCaracasStr(ticketData.created_at || movement.created_at),
              serial: ticketData.code || raw.code || String(ticketData.id || movement.serial),
              caballo: caballoPrincipal,
              tipoJugada: "TABLA FIJA",
              montoJugada: montoApuesta,
              gano: ganoTicket,
              perdio: perdioTicket,
              montoSiGano: ganoTicket ? (pagoCalc > 0 ? pagoCalc : movement.montoPremio) : 0,
              items: itemsList,
            });
            return;
          }
        }

        if (refId && movement.tipo === "remate") {
          const { data: remateData } = await supabase
            .from("remates")
            .select("*")
            .eq("id", refId)
            .maybeSingle();

          if (remateData && active) {
            const ganoRem = movement.esPremio || esEstadoGanador(remateData.status || remateData.estado);
            const perdioRem = !ganoRem && esEstadoPerdedor(remateData.status || remateData.estado);
            const montoRem = Number(remateData.monto ?? remateData.amount ?? movement.monto ?? 0);
            const premioRem = Number(remateData.premio ?? remateData.payout ?? movement.montoPremio ?? 0);

            setTicketInfo({
              hipodromo: remateData.hipodromo || remateData.track || movement.hipodromo || "N/D",
              carrera: remateData.carrera
                ? `${remateData.carrera}ª Carrera`
                : remateData.race_number
                ? `${remateData.race_number}ª Carrera`
                : movement.carrera || "N/D",
              horaJugada: horaCaracasStr(remateData.created_at || movement.created_at),
              serial: remateData.code || remateData.serial || String(remateData.id || movement.serial),
              caballo:
                remateData.caballo_nombre ||
                remateData.nombre_caballo ||
                remateData.ejemplar ||
                movement.caballo,
              tipoJugada: "REMATE",
              montoJugada: Math.abs(montoRem),
              gano: ganoRem,
              perdio: perdioRem,
              montoSiGano: ganoRem ? (premioRem > 0 ? premioRem : Math.abs(montoRem)) : 0,
              items: [],
            });
            return;
          }
        }

        if (active) {
          const ganoRaw = movement.esPremio || esEstadoGanador(raw.estado || raw.status);
          const perdioRaw = !ganoRaw && esEstadoPerdedor(raw.estado || raw.status);
          setTicketInfo({
            hipodromo: raw.hipodromo || raw.track || movement.hipodromo || "N/D",
            carrera: raw.carrera || (raw.race_number ? `${raw.race_number}ª Carrera` : movement.carrera || "N/D"),
            horaJugada: horaCaracasStr(raw.created_at || movement.created_at),
            serial: raw.code || raw.nroticket || raw.referencia_id || movement.serial || movement.id,
            caballo: raw.caballo_nombre || raw.nombre_caballo || raw.ejemplar || movement.caballo,
            tipoJugada: movement.tipoJugadaLabel || movement.tipo.toUpperCase(),
            montoJugada: Math.abs(Number(raw.monto ?? movement.monto ?? 0)),
            gano: ganoRaw,
            perdio: perdioRaw,
            montoSiGano: ganoRaw ? Number(raw.monto_pagar ?? raw.payout ?? movement.montoPremio ?? movement.monto) : 0,
            items: [],
          });
        }
      } catch (err) {
        console.error("Error cargando detalle del ticket:", err);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDetails();
    return () => {
      active = false;
    };
  }, [movement]);

  const resultadoTexto = ticketInfo.gano
    ? "🏆 GANÓ"
    : ticketInfo.perdio
    ? "❌ PERDIÓ"
    : "⏳ PENDIENTE";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-6 font-mono">
      <div className="w-full max-w-xl rounded-2xl border-2 border-dashed border-[#00ff66] bg-[#060a08] p-5 sm:p-6 shadow-[0_0_50px_rgba(0,255,102,0.25)] text-white space-y-4 max-h-[92vh] overflow-y-auto">
        {/* ENCABEZADO TIPO TICKET */}
        <div className="flex items-center justify-between border-b-2 border-dashed border-[#00ff66]/40 pb-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-[#00ff66] font-black text-lg sm:text-xl">
              <FileText className="h-6 w-6" />
              <span>TICKET DE JUGADA</span>
            </div>
            <p className="text-xs text-slate-300 font-bold">
              Jugador: <span className="text-white">{movement.player_name}</span>
            </p>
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

        {loading ? (
          <p className="py-8 text-center text-base text-[#00ff66] animate-pulse">
            Cargando datos del ticket...
          </p>
        ) : (
          <div className="rounded-xl border-2 border-[#00ff66]/40 bg-black p-4 space-y-3 text-sm sm:text-base">
            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">SERIAL DEL TICKET:</span>
              <span className="font-black text-amber-300 text-sm sm:text-base">{ticketInfo.serial}</span>
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">HIPÓDROMO:</span>
              <span className="font-black text-white uppercase">{ticketInfo.hipodromo}</span>
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">CARRERA:</span>
              <span className="font-black text-cyan-300">{ticketInfo.carrera}</span>
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">HORA DE LA JUGADA:</span>
              <span className="font-black text-white">{ticketInfo.horaJugada}</span>
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">TIPO DE JUGADA:</span>
              <span className="font-black text-amber-400 uppercase">{ticketInfo.tipoJugada}</span>
            </div>

            <div className="border-b border-dashed border-zinc-800 pb-2 space-y-1.5">
              <span className="text-xs uppercase font-bold text-cyan-300 block">
                🐎 NOMBRE DEL CABALLO:
              </span>
              {ticketInfo.items.length > 0 ? (
                <div className="space-y-1.5">
                  {ticketInfo.items.map((it, idx) => (
                    <div key={idx} className="rounded-lg border border-[#00ff66]/30 bg-[#060a08] px-3 py-2 flex justify-between items-center">
                      <span className="font-black text-[#00ff66]">{it.caballo}</span>
                      {it.monto != null && (
                        <span className="text-xs text-slate-300 font-bold">Bs. {bs(it.monto)}</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-lg sm:text-xl font-black text-[#00ff66]">{ticketInfo.caballo}</p>
              )}
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">MONTO DE LA JUGADA:</span>
              <span className="text-lg sm:text-xl font-black text-white">
                Bs. {bs(ticketInfo.montoJugada)}
              </span>
            </div>

            <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2">
              <span className="text-slate-400 font-bold">RESULTADO:</span>
              <span
                className={`text-base sm:text-lg font-black uppercase ${
                  ticketInfo.gano
                    ? "text-[#00ff66]"
                    : ticketInfo.perdio
                    ? "text-rose-400"
                    : "text-amber-300"
                }`}
              >
                {resultadoTexto}
              </span>
            </div>

            <div className="flex justify-between items-center pt-1">
              <span className="text-slate-300 font-black">MONTO SI GANÓ:</span>
              <span
                className={`text-xl sm:text-2xl font-black ${
                  ticketInfo.gano ? "text-[#00ff66]" : "text-slate-400"
                }`}
              >
                Bs. {bs(ticketInfo.gano ? ticketInfo.montoSiGano : 0)}
              </span>
            </div>
          </div>
        )}

        <Button
          onClick={onClose}
          className="w-full h-12 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider text-base"
        >
          Cerrar Ticket
        </Button>
      </div>
    </div>
  );
}
