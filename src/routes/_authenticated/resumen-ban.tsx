/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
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
  Tv,
  SlidersHorizontal,
  Layers,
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

function esRematePremio(tipoRaw: string, subTipoRaw: string, descLower: string, estUpper: string) {
  return (
    subTipoRaw === "remate_premio" ||
    subTipoRaw.includes("premio") ||
    tipoRaw.includes("premio") ||
    descLower.includes("pago de remate") ||
    descLower.includes("premio") ||
    descLower.includes("ganador") ||
    esEstadoGanador(estUpper)
  );
}

function esAjusteMovimiento(m: any) {
  const subTipo = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  return subTipo === "ajuste" || desc.startsWith("ajuste ");
}

function esRetiroMovimiento(tipoRaw: string, subTipoRaw: string, descLower: string) {
  return (
    subTipoRaw === "retiro" ||
    subTipoRaw === "retiros" ||
    subTipoRaw.includes("retiro") ||
    tipoRaw.includes("retiro") ||
    tipoRaw.includes("withdrawal") ||
    descLower.startsWith("retiro ")
  );
}

function esDupletaMovimiento(m: any): boolean {
  const tipoLower = String(m?.tipo || "").toLowerCase();
  const subTipoLower = String(m?.sub_tipo || "").toLowerCase();
  const descLower = String(m?.descripcion || "").toLowerCase();
  return tipoLower.includes("dupleta") || subTipoLower.includes("dupleta") || descLower.includes("dupleta");
}

function esReembolsoMovimiento(tipoRaw: string, subTipoRaw: string, descLower: string) {
  // Reembolso tiene prioridad: no es depósito, jugada ni premio.
  return [tipoRaw, subTipoRaw, descLower].some((v) => v.includes("reembolso"));
}

type ItemDetalleBanquero = {
  id: string;
  player_id: string;
  player_name: string;
  categoria: "ticket" | "remate" | "deposito" | "retiro" | "ajuste" | "dupleta" | "reembolso";
  tipoJugada: string;
  hipodromo: string;
  carrera: string;
  horaJugada: string;
  serial: string;
  caballo: string;
  montoJugada: number;
  esGanador: boolean;
  esPerdedor: boolean;
  condicionLabel: "GANADOR" | "PERDEDOR" | "MOVIMIENTO";
  montoACobrar: number;
  descripcion: string;
  estadoRaw: string;
  fechaOrd: number;
  created_at: string;
};

function ResumenBanqueroPage() {
  const { data: session } = useSession();
  const [fechaDesde, setFechaDesde] = useState(todayCaracasISO);
  const [fechaHasta, setFechaHasta] = useState(todayCaracasISO);
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [filtroJugador, setFiltroJugador] = useState("todos");
  const [selectedItem, setSelectedItem] = useState<ItemDetalleBanquero | null>(null);

  // 1. Jugadores vinculados al banquero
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

  // 2. Carreras y caballos en el rango de fechas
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

  // 3. Tickets de Tabla Fija
  const ticketsTablaQ = useQuery({
    queryKey: [
      "banquero-resumen-tickets-tf",
      targetPlayerIds,
      fechaDesde,
      fechaHasta,
      Object.keys(carrerasCtxQ.data?.racesMap ?? {}).length,
    ],
    enabled: targetPlayerIds.length > 0,
    queryFn: async () => {
      const racesMap = carrerasCtxQ.data?.racesMap ?? {};
      const raceIds = Object.keys(racesMap);
      if (raceIds.length === 0) return [];

      const { data, error } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, amount, multiplier, status, payout, code, created_at")
        .in("player_id", targetPlayerIds)
        .in("race_id", raceIds)
        .order("created_at", { ascending: false });

      if (error) return [];
      return (data ?? []).filter(
        (t: any) => !["cancelled", "cancelado", "anulado"].includes(String(t.status || "").toLowerCase())
      );
    },
  });

  // 4. Apuestas Win / Place / Show
  const apuestasWinQ = useQuery({
    queryKey: ["banquero-resumen-apuestas-win", targetPlayerIds, fechaDesde, fechaHasta],
    enabled: targetPlayerIds.length > 0,
    queryFn: async () => {
      let q = supabase.from("apuestas_win").select("*").in("user_id", targetPlayerIds);
      if (fechaDesde) q = q.gte("fecha", fechaDesde);
      if (fechaHasta) q = q.lte("fecha", fechaHasta);
      const { data, error } = await q;
      if (error) return [];
      return (data ?? []).filter(
        (t: any) => !["cancelled", "cancelado", "anulado"].includes(String(t.status || "").toLowerCase())
      );
    },
  });

  // 5. Movimientos (Remates, Depósitos, Retiros, Ajustes)
  const movsQ = useQuery({
    queryKey: ["banquero-resumen-movimientos", session?.userId, allPlayerIds],
    enabled: !!session?.userId && !playersQ.isLoading,
    queryFn: async () => {
      if (allPlayerIds.length === 0) return [];

      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .or(`banquero_id.eq.${session!.userId},player_id.in.(${allPlayerIds.join(",")})`)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  // Consolidación de filas detalladas y totales exactos (alineados con banquero_jugadores)
  const { itemsDetallados, totales } = useMemo(() => {
    const racesMap = carrerasCtxQ.data?.racesMap ?? {};
    const horsesMap = carrerasCtxQ.data?.horsesMap ?? {};
    const ticketsList = ticketsTablaQ.data ?? [];
    const winList = apuestasWinQ.data ?? [];
    const rawMovs = movsQ.data ?? [];

    const lista: ItemDetalleBanquero[] = [];

    let tfJugado = 0;
    let tfGanado = 0;
    let winJugado = 0;
    let winGanado = 0;
    let rematesJugados = 0;
    let rematesGanados = 0;
    let totalDepositos = 0;
    let totalRetiros = 0;
    let totalAjustesNetos = 0;
    let totalReembolsos = 0;
    let dupletaJugado = 0;
    let dupletaGanado = 0;

    // A) Tabla Fija
    ticketsList.forEach((t: any) => {
      if (filtroJugador !== "todos" && t.player_id !== filtroJugador) return;
      const raceObj = racesMap[t.race_id];
      const horseObj = horsesMap[t.horse_id];
      const cantTablas = Number(t.multiplier ?? 1);
      const premioBase = Number(raceObj?.premio_tabla ?? 1000);
      const pagoReal = Number(t.payout ?? 0);
      const premioCalculado = pagoReal > 0 ? pagoReal : cantTablas * premioBase;
      const montoJug = Number(t.amount || 0);
      const gano = esEstadoGanador(t.status);
      const perdio = !gano;

      tfJugado += montoJug;
      if (gano) tfGanado += premioCalculado;

      const caballoStr = horseObj
        ? `#${horseObj.number} ${horseObj.name} (${cantTablas} Tabla/s)`
        : `Ejemplar (${cantTablas} Tabla/s)`;
      const carreraStr = raceObj?.race_number ? `${raceObj.race_number}ª Carrera` : "N/D";
      const hipodromoStr = raceObj?.track || "LA RINCONADA";

      lista.push({
        id: `tf-${t.id}`,
        player_id: t.player_id,
        player_name: playersMap[t.player_id] || "Jugador",
        categoria: "ticket",
        tipoJugada: "TABLA FIJA",
        hipodromo: hipodromoStr,
        carrera: carreraStr,
        horaJugada: horaCaracasStr(t.created_at),
        serial: t.code || String(t.id),
        caballo: caballoStr,
        montoJugada: montoJug,
        esGanador: gano,
        esPerdedor: perdio,
        condicionLabel: gano ? "GANADOR" : "PERDEDOR",
        montoACobrar: gano ? premioCalculado : 0,
        descripcion: `${carreraStr} (${hipodromoStr}) · ${caballoStr}`,
        estadoRaw: t.status || (gano ? "GANADOR" : "PERDEDOR"),
        fechaOrd: t.created_at ? new Date(t.created_at).getTime() : 0,
        created_at: t.created_at || `${raceObj?.race_date || fechaDesde}T12:00:00`,
      });
    });

    // B) Win / Place / Show
    winList.forEach((w: any) => {
      if (filtroJugador !== "todos" && w.user_id !== filtroJugador) return;
      const montoJug = Number(w.monto || 0);
      const montoPag = Number(w.monto_pagar || 0);
      const gano = esEstadoGanador(w.status);
      const perdio = !gano;

      winJugado += montoJug;
      if (gano) winGanado += montoPag;

      const carreraStr = w.carrera ? `${w.carrera}ª Carrera` : "N/D";
      const caballoStr = w.caballo_nombre || w.nombre_caballo || `Ejemplar #${w.nroejem || "?"}`;
      const hipodromoStr = w.hipodromo || w.track || "LA RINCONADA";

      lista.push({
        id: `win-${w.id}`,
        player_id: w.user_id,
        player_name: playersMap[w.user_id] || "Jugador",
        categoria: "ticket",
        tipoJugada: "WIN / PLACE / SHOW",
        hipodromo: hipodromoStr,
        carrera: carreraStr,
        horaJugada: horaCaracasStr(w.created_at),
        serial: String(w.nroticket || w.id),
        caballo: caballoStr,
        montoJugada: montoJug,
        esGanador: gano,
        esPerdedor: perdio,
        condicionLabel: gano ? "GANADOR" : "PERDEDOR",
        montoACobrar: gano ? montoPag : 0,
        descripcion: `Ticket #${w.nroticket || w.id} · ${carreraStr} · ${caballoStr}`,
        estadoRaw: w.status || (gano ? "GANADOR" : "PERDEDOR"),
        fechaOrd: w.created_at ? new Date(w.created_at).getTime() : (w.fecha ? new Date(`${w.fecha}T12:00:00`).getTime() : 0),
        created_at: w.created_at || `${w.fecha || fechaDesde}T12:00:00`,
      });
    });

    // C) Movimientos (Ajustes, Remates, Depósitos, Retiros)
    const movsEnRango = rawMovs.filter((m: any) => {
      if (!targetPlayerIds.includes(m.player_id)) return false;
      if (filtroJugador !== "todos" && m.player_id !== filtroJugador) return false;
      const estLower = String(m.estado || "").toLowerCase().trim();
      if (["cancelado", "cancelled", "anulado", "rechazado", "rejected"].includes(estLower)) return false;
      const fechaMov = fechaCaracasISO(m.created_at);
      if (fechaDesde && fechaMov && fechaMov < fechaDesde) return false;
      if (fechaHasta && fechaMov && fechaMov > fechaHasta) return false;
      return true;
    });

    movsEnRango.forEach((m: any) => {
      const tipoRaw = String(m.tipo || "movimiento").toLowerCase().trim();
      const subTipoRaw = String(m.sub_tipo || "").toLowerCase().trim();
      const descLower = String(m.descripcion || "").toLowerCase().trim();
      const estLower = String(m.estado || "").toLowerCase().trim();
      const estUpper = String(m.estado || "").toUpperCase().trim();
      const montoFirmado = Number(m.monto || 0);
      const absMonto = Math.abs(montoFirmado);

      if (esAjusteMovimiento(m)) {
        const esDebitoAjuste =
          montoFirmado < 0 || tipoRaw.includes("retiro") || tipoRaw.includes("debito");
        totalAjustesNetos += esDebitoAjuste ? -absMonto : absMonto;

        lista.push({
          id: `mov-aju-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "ajuste",
          tipoJugada: esDebitoAjuste ? "AJUSTE DÉBITO" : "AJUSTE CRÉDITO",
          hipodromo: "N/A",
          carrera: "N/A",
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: "N/A",
          montoJugada: absMonto,
          esGanador: false,
          esPerdedor: false,
          condicionLabel: "MOVIMIENTO",
          montoACobrar: 0,
          descripcion: m.descripcion || "Ajuste administrativo",
          estadoRaw: m.estado || "approved",
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
        return;
      }

      if (esRetiroMovimiento(tipoRaw, subTipoRaw, descLower)) {
        if (estLower !== "approved") return;
        totalRetiros += absMonto;
        lista.push({
          id: `mov-ret-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "retiro",
          tipoJugada: "RETIRO",
          hipodromo: "N/A",
          carrera: "N/A",
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: "N/A",
          montoJugada: absMonto,
          esGanador: false,
          esPerdedor: false,
          condicionLabel: "MOVIMIENTO",
          montoACobrar: 0,
          descripcion: m.descripcion || "Retiro de cuenta",
          estadoRaw: m.estado || "approved",
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
        return;
      }

      // Reembolso tiene prioridad: no es depósito, jugada ni premio.
      if (esReembolsoMovimiento(tipoRaw, subTipoRaw, descLower)) {
        if (estLower !== "approved") return;
        totalReembolsos += absMonto;
        lista.push({
          id: `mov-reemb-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "reembolso",
          tipoJugada: "REEMBOLSO",
          hipodromo: "N/A",
          carrera: "N/A",
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: "N/A",
          montoJugada: absMonto,
          esGanador: false,
          esPerdedor: false,
          condicionLabel: "MOVIMIENTO",
          montoACobrar: 0,
          descripcion: m.descripcion || "Reembolso acreditado",
          estadoRaw: m.estado || "approved",
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
        return;
      }

      if (esDupletaMovimiento(m)) {
        const ganoDup =
          ["won", "ganador", "ganado"].includes(estLower) ||
          tipoRaw.includes("premio") ||
          subTipoRaw.includes("premio") ||
          descLower.includes("premio") ||
          descLower.includes("ganador");
        const perdioDup = ["lost", "perdedor", "perdido", "perdida"].includes(estLower);
        if (ganoDup) {
          dupletaGanado += absMonto;
        } else {
          dupletaJugado += absMonto;
        }
        lista.push({
          id: `mov-dup-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "dupleta",
          tipoJugada: "DUPLETA",
          hipodromo: m.hipodromo || m.track || "LA RINCONADA",
          carrera: m.carrera ? `${m.carrera}ª Carrera` : "N/D",
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: m.caballo_nombre || m.nombre_caballo || "Combinada A x B",
          montoJugada: absMonto,
          esGanador: ganoDup,
          esPerdedor: perdioDup,
          condicionLabel: ganoDup ? "GANADOR" : perdioDup ? "PERDEDOR" : "MOVIMIENTO",
          montoACobrar: ganoDup ? absMonto : 0,
          descripcion: m.descripcion || "Jugada de Dupleta",
          estadoRaw: m.estado || (ganoDup ? "won" : "approved"),
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
        return;
      }

      const esDep =
        subTipoRaw === "deposito" ||
        tipoRaw === "deposito" ||
        tipoRaw.includes("deposito");
      const esRem =
        subTipoRaw.includes("remate") ||
        tipoRaw.includes("remate") ||
        descLower.includes("remate") ||
        descLower.includes("cierre");

      if (esDep) {
        if (estLower !== "approved") return;
        totalDepositos += absMonto;
        lista.push({
          id: `mov-dep-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "deposito",
          tipoJugada: "DEPÓSITO",
          hipodromo: "N/A",
          carrera: "N/A",
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: "N/A",
          montoJugada: absMonto,
          esGanador: false,
          esPerdedor: false,
          condicionLabel: "MOVIMIENTO",
          montoACobrar: 0,
          descripcion: m.descripcion || "Depósito en cuenta",
          estadoRaw: m.estado || "approved",
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
        return;
      }

      if (esRem) {
        const ganoRem = esRematePremio(tipoRaw, subTipoRaw, descLower, estUpper);
        if (ganoRem) {
          rematesGanados += absMonto;
        } else {
          rematesJugados += absMonto;
        }

        const campoApuestaExplicito = [
          m.monto_apuesta,
          m.apuesta,
          m.monto_jugado,
          m.monto_apostado,
          m.cierre_monto,
        ].find((v) => v != null && !Number.isNaN(Number(v)) && Number(v) > 0);

        const matchCarrera = (m.descripcion || "").match(/carrera\s*#?\s*(\d+)/i);
        const carreraRem = m.carrera
          ? `${m.carrera}ª Carrera`
          : matchCarrera
          ? `${matchCarrera[1]}ª Carrera`
          : descLower.includes("última carrera") || descLower.includes("ultima carrera")
          ? "Última Carrera"
          : "N/D";

        const matchCaballo = (m.descripcion || "").match(/caballo\s*#?\s*([^\-·]+)/i);
        const caballoRem =
          m.caballo_nombre ||
          m.nombre_caballo ||
          m.ejemplar ||
          (matchCaballo ? matchCaballo[1].trim() : m.descripcion || "Remate");

        let montoApuestaRemate = absMonto;
        if (ganoRem) {
          if (campoApuestaExplicito != null) {
            montoApuestaRemate = Math.abs(Number(campoApuestaExplicito));
          } else {
            const cierreAsociado = movsEnRango.find((otro: any) => {
              if (otro.id === m.id || otro.player_id !== m.player_id) return false;
              if (esAjusteMovimiento(otro)) return false;
              const oTipo = String(otro.tipo || "").toLowerCase().trim();
              const oSub = String(otro.sub_tipo || "").toLowerCase().trim();
              const oDesc = String(otro.descripcion || "").toLowerCase().trim();
              const oEst = String(otro.estado || "").toUpperCase().trim();
              const esOtroRem =
                oSub.includes("remate") ||
                oTipo.includes("remate") ||
                oDesc.includes("remate") ||
                oDesc.includes("cierre");
              if (!esOtroRem || esRematePremio(oTipo, oSub, oDesc, oEst)) return false;
              if (m.referencia_id && otro.referencia_id && String(m.referencia_id) === String(otro.referencia_id)) {
                return true;
              }
              return carreraRem !== "N/D" && oDesc.includes(carreraRem.toLowerCase().replace("ª carrera", ""));
            });
            montoApuestaRemate = cierreAsociado ? Math.abs(Number(cierreAsociado.monto || 0)) : 0;
          }
        }

        lista.push({
          id: `mov-rem-${m.id}`,
          player_id: m.player_id,
          player_name: playersMap[m.player_id] || "Jugador",
          categoria: "remate",
          tipoJugada: "REMATE",
          hipodromo: m.hipodromo || m.track || "LA RINCONADA",
          carrera: carreraRem,
          horaJugada: horaCaracasStr(m.created_at),
          serial: String(m.referencia_id || m.id),
          caballo: caballoRem,
          montoJugada: montoApuestaRemate,
          esGanador: ganoRem,
          esPerdedor: !ganoRem,
          condicionLabel: ganoRem ? "GANADOR" : "PERDEDOR",
          montoACobrar: ganoRem ? absMonto : 0,
          descripcion: m.descripcion || "Operación de remate",
          estadoRaw: m.estado || (ganoRem ? "won" : "lost"),
          fechaOrd: m.created_at ? new Date(m.created_at).getTime() : 0,
          created_at: m.created_at,
        });
      }
    });

    const ordenados = lista.sort((a, b) => b.fechaOrd - a.fechaOrd);
    const totalJugadoTickets = tfJugado + winJugado;
    const totalPremiosGanados = rematesGanados + tfGanado + winGanado + dupletaGanado;
    const totalInversionGeneral = totalJugadoTickets + rematesJugados + dupletaJugado;
    const balanceNetoBanca =
      totalDepositos +
      totalPremiosGanados +
      totalReembolsos -
      totalInversionGeneral -
      totalRetiros +
      totalAjustesNetos;

    return {
      itemsDetallados: ordenados,
      totales: {
        totalJugadoTickets,
        totalRemates: rematesJugados,
        totalDupleta: dupletaJugado,
        totalPremiosGanados,
        totalDepositos,
        totalRetiros,
        totalReembolsos,
        totalAjustesNetos,
        totalInversionGeneral,
        balanceNetoBanca,
      },
    };
  }, [
    carrerasCtxQ.data,
    ticketsTablaQ.data,
    apuestasWinQ.data,
    movsQ.data,
    filtroJugador,
    targetPlayerIds,
    fechaDesde,
    fechaHasta,
    playersMap,
  ]);

  const itemsFiltrados = useMemo(() => {
    return itemsDetallados.filter((item) => {
      if (filtroTipo === "todos") return true;
      if (filtroTipo === "ticket") return item.categoria === "ticket";
      if (filtroTipo === "remate") return item.categoria === "remate";
      if (filtroTipo === "deposito") return item.categoria === "deposito";
      if (filtroTipo === "retiro") return item.categoria === "retiro";
      if (filtroTipo === "ajuste") return item.categoria === "ajuste";
      if (filtroTipo === "dupleta") return item.categoria === "dupleta";
      if (filtroTipo === "reembolso") return item.categoria === "reembolso";
      if (filtroTipo === "ganador") return item.esGanador;
      if (filtroTipo === "perdedor") return item.esPerdedor;
      return true;
    });
  }, [itemsDetallados, filtroTipo]);

  const handleShareWhatsApp = () => {
    const jugadorLabel =
      filtroJugador === "todos"
        ? "Todos los jugadores"
        : playersMap[filtroJugador] || "Jugador";
    const msg =
      `📊 *RESUMEN GENERAL DEL BANQUERO*\n` +
      `👤 Jugador: ${jugadorLabel}\n` +
      `📅 Periodo: ${fechaDesde || "Inicio"} al ${fechaHasta || "Hoy"}\n\n` +
      `🎟️ *Jugado (Tickets):* Bs. ${bs(totales.totalJugadoTickets)}\n` +
      `🔥 *Jugado en Remates:* Bs. ${bs(totales.totalRemates)}\n` +
      `🟣 *Jugado en Dupleta:* Bs. ${bs(totales.totalDupleta)}\n` +
      `🏆 *Premios Ganados:* Bs. ${bs(totales.totalPremiosGanados)}\n` +
      `💵 *Depósitos:* Bs. ${bs(totales.totalDepositos)}\n` +
      `💸 *Retiros:* Bs. ${bs(totales.totalRetiros)}\n` +
      `↩️ *Reembolsos:* Bs. ${bs(totales.totalReembolsos)}\n` +
      `📈 *Balance Banca:* Bs. ${bs(totales.balanceNetoBanca)}\n`;

    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  };

  const isRefreshing =
    playersQ.isFetching ||
    carrerasCtxQ.isFetching ||
    ticketsTablaQ.isFetching ||
    apuestasWinQ.isFetching ||
    movsQ.isFetching;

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
              disabled={isRefreshing}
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
              <RefreshCw className={`h-5 w-5 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "Cargando..." : "Actualizar"}
            </Button>
          </div>

          {/* FILTROS GRANDES Y CLAROS */}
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
                <option value="ganador">Solo Ganadores</option>
                <option value="perdedor">Solo Perdedores</option>
                <option value="dupleta">Solo Dupleta</option>
                <option value="deposito">Depósitos</option>
                <option value="retiro">Retiros</option>
                <option value="reembolso">Reembolsos</option>
                <option value="ajuste">Ajustes</option>
              </select>
            </div>
          </div>

          {/* TARJETAS DE TOTALES */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border-2 border-cyan-500/50 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-cyan-300 block">
                🎟️ Total Jugado (Tickets)
              </span>
              <span className="text-2xl sm:text-3xl font-black text-white mt-1 block">
                Bs. {bs(totales.totalJugadoTickets)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-amber-500/60 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-amber-400 block">
                🔥 Total Jugado en Remates
              </span>
              <span className="text-2xl sm:text-3xl font-black text-amber-300 mt-1 block">
                Bs. {bs(totales.totalRemates)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-purple-500/60 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-purple-400 block">
                🟣 Total Jugado en Dupleta
              </span>
              <span className="text-2xl sm:text-3xl font-black text-purple-300 mt-1 block">
                Bs. {bs(totales.totalDupleta)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-rose-500/50 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-rose-400 block">
                🏆 Premios Ganados
              </span>
              <span className="text-2xl sm:text-3xl font-black text-rose-300 mt-1 block">
                Bs. {bs(totales.totalPremiosGanados)}
              </span>
            </div>

            <div className="rounded-xl border border-[#00ff66]/40 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-slate-300 block">
                💵 Depósitos Recibidos
              </span>
              <span className="text-xl sm:text-2xl font-black text-[#00ff66] mt-1 block">
                Bs. {bs(totales.totalDepositos)}
              </span>
            </div>

            <div className="rounded-xl border border-[#00ff66]/40 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-slate-300 block">
                💸 Retiros Pagados
              </span>
              <span className="text-xl sm:text-2xl font-black text-slate-200 mt-1 block">
                Bs. {bs(totales.totalRetiros)}
              </span>
            </div>

            <div className="rounded-xl border border-teal-500/50 bg-black p-4">
              <span className="text-xs sm:text-sm uppercase font-bold text-teal-300 block">
                ↩️ Reembolsos
              </span>
              <span className="text-xl sm:text-2xl font-black text-teal-300 mt-1 block">
                Bs. {bs(totales.totalReembolsos)}
              </span>
            </div>

            <div className="rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/10 p-4">
              <span className="text-xs sm:text-sm uppercase font-black text-[#00ff66] block">
                📈 Balance Neto Banca
              </span>
              <span
                className={`text-2xl sm:text-3xl font-black mt-1 block ${
                  totales.balanceNetoBanca >= 0 ? "text-white" : "text-rose-400"
                }`}
              >
                Bs. {bs(totales.balanceNetoBanca)}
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

          {/* LISTADO DE JUGADAS Y MOVIMIENTOS */}
          <div className="space-y-3 pt-2">
            <h2 className="text-lg sm:text-xl font-black text-white border-b border-[#00ff66]/30 pb-2">
              Detalle de Jugadas y Movimientos ({itemsFiltrados.length})
            </h2>

            {isRefreshing && itemsFiltrados.length === 0 ? (
              <p className="py-10 text-center text-base text-[#00ff66] animate-pulse">
                Cargando jugadas y remates...
              </p>
            ) : itemsFiltrados.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#00ff66]/40 p-8 text-center text-base text-slate-300">
                No hay jugadas ni remates registrados en las fechas seleccionadas.
              </div>
            ) : (
              <div className="space-y-3">
                {itemsFiltrados.map((item) => {
                  const isRemate = item.categoria === "remate";
                  const isDeposito = item.categoria === "deposito";
                  const isRetiro = item.categoria === "retiro";
                  const isAjuste = item.categoria === "ajuste";
                  const isDupleta = item.categoria === "dupleta";
                  const isReembolso = item.categoria === "reembolso";

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-[#00ff66]/25 bg-black/90 p-4 hover:border-[#00ff66]/70 transition-all"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="mt-1 shrink-0">
                          {isAjuste ? (
                            <SlidersHorizontal className="h-7 w-7 text-amber-300" />
                          ) : isDupleta ? (
                            <Layers className="h-7 w-7 text-purple-400" />
                          ) : isReembolso ? (
                            <ArrowDownCircle className="h-7 w-7 text-teal-300" />
                          ) : isRemate ? (
                            <Flame className="h-7 w-7 text-amber-400" />
                          ) : isDeposito ? (
                            <ArrowDownCircle className="h-7 w-7 text-[#00ff66]" />
                          ) : isRetiro ? (
                            <ArrowUpCircle className="h-7 w-7 text-rose-400" />
                          ) : item.tipoJugada.includes("WIN") ? (
                            <Tv className="h-7 w-7 text-cyan-400" />
                          ) : (
                            <Ticket className="h-7 w-7 text-cyan-400" />
                          )}
                        </div>

                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded text-xs font-black uppercase border ${
                                isAjuste
                                  ? "bg-amber-950 text-amber-200 border-amber-400/60"
                                  : isDupleta
                                  ? "bg-purple-950 text-purple-300 border-purple-500/50"
                                  : isReembolso
                                  ? "bg-teal-950 text-teal-300 border-teal-500/50"
                                  : isRemate
                                  ? "bg-amber-950 text-amber-300 border-amber-500/50"
                                  : isDeposito
                                  ? "bg-emerald-950 text-[#00ff66] border-[#00ff66]/50"
                                  : isRetiro
                                  ? "bg-rose-950 text-rose-300 border-rose-500/50"
                                  : "bg-cyan-950 text-cyan-300 border-cyan-500/50"
                              }`}
                            >
                              {item.tipoJugada}
                            </span>
                            <span className="text-sm sm:text-base font-black text-white">
                              {item.player_name}
                            </span>
                          </div>

                          <p className="text-sm sm:text-base text-slate-200 font-semibold break-words">
                            {item.descripcion}
                          </p>

                          <p className="text-xs sm:text-sm text-slate-400">
                            🕐 {item.horaJugada} · Serial:{" "}
                            <span className="text-slate-300 font-bold">{item.serial}</span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 border-t sm:border-t-0 border-slate-800 pt-3 sm:pt-0 shrink-0">
                        <div className="text-left sm:text-right space-y-0.5">
                          <p
                            className={`text-lg sm:text-xl font-black ${
                              isAjuste
                                ? "text-amber-200"
                                : isDupleta
                                ? "text-purple-300"
                                : isReembolso
                                ? "text-teal-300"
                                : isRemate
                                ? "text-amber-400"
                                : isDeposito
                                ? "text-[#00ff66]"
                                : isRetiro
                                ? "text-rose-400"
                                : "text-cyan-300"
                            }`}
                          >
                            Bs. {bs(item.montoJugada)}
                          </p>

                          {item.condicionLabel !== "MOVIMIENTO" && (
                            <span
                              className={`block text-xs sm:text-sm font-black uppercase ${
                                item.esGanador ? "text-[#00ff66]" : "text-rose-400"
                              }`}
                            >
                              {item.esGanador ? "🏆 GANADOR" : "❌ PERDEDOR"}
                            </span>
                          )}

                          <span className="block text-xs font-bold text-amber-300">
                            Cobrar: Bs. {bs(item.montoACobrar)}
                          </span>
                        </div>

                        <Button
                          onClick={() => setSelectedItem(item)}
                          className="h-11 px-4 bg-cyan-500/20 hover:bg-cyan-500 text-cyan-300 hover:text-black border-2 border-cyan-500/60 font-black text-sm flex items-center gap-2 transition-all"
                          title="Ver ticket completo"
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

      {selectedItem && (
        <TicketFormatoModal item={selectedItem} onClose={() => setSelectedItem(null)} />
      )}
    </main>
  );
}

function TicketFormatoModal({
  item,
  onClose,
}: {
  item: ItemDetalleBanquero;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-6 font-mono">
      <div className="w-full max-w-lg rounded-2xl border-2 border-dashed border-[#00ff66] bg-[#060a08] p-5 sm:p-6 shadow-[0_0_50px_rgba(0,255,102,0.25)] text-white space-y-4 max-h-[92vh] overflow-y-auto">
        {/* CABECERA DEL TICKET */}
        <div className="flex items-start justify-between border-b-2 border-dashed border-[#00ff66]/40 pb-3">
          <div>
            <div className="flex items-center gap-2 text-[#00ff66] font-black text-lg sm:text-xl">
              <FileText className="h-6 w-6" />
              <span>TICKET OFICIAL</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 font-bold mt-0.5">
              Jugador: <span className="text-white">{item.player_name}</span>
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

        {/* CUERPO DEL TICKET */}
        <div className="rounded-xl border-2 border-[#00ff66]/40 bg-black p-4 space-y-2.5 text-sm sm:text-base">
          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">HIPÓDROMO:</span>
            <span className="font-black text-white uppercase text-right">{item.hipodromo}</span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">CARRERA:</span>
            <span className="font-black text-cyan-300 text-right">{item.carrera}</span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">HORA DE LA JUGADA:</span>
            <span className="font-black text-white text-right">{item.horaJugada}</span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">SERIAL DEL TICKET:</span>
            <span className="font-black text-amber-300 text-xs sm:text-sm break-all text-right">
              {item.serial}
            </span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">NOMBRE DEL CABALLO:</span>
            <span className="font-black text-[#00ff66] text-right">{item.caballo}</span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">TIPO DE JUGADA:</span>
            <span className="font-black text-amber-400 uppercase text-right">{item.tipoJugada}</span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">MONTO DE LA JUGADA:</span>
            <span className="font-black text-white text-lg text-right">
              Bs. {bs(item.montoJugada)}
            </span>
          </div>

          <div className="flex justify-between items-center border-b border-dashed border-zinc-800 pb-2 gap-2">
            <span className="text-slate-400 font-bold">CONDICIÓN:</span>
            <span
              className={`font-black uppercase text-right ${
                item.esGanador
                  ? "text-[#00ff66]"
                  : item.esPerdedor
                  ? "text-rose-400"
                  : "text-amber-300"
              }`}
            >
              {item.esGanador
                ? "🏆 GANADOR"
                : item.esPerdedor
                ? "❌ PERDEDOR"
                : item.condicionLabel}
            </span>
          </div>

          <div className="flex justify-between items-center pt-1 gap-2">
            <span className="text-slate-200 font-black">MONTO A COBRAR:</span>
            <span
              className={`font-black text-xl sm:text-2xl text-right ${
                item.esGanador ? "text-[#00ff66]" : "text-slate-400"
              }`}
            >
              Bs. {bs(item.montoACobrar)}
            </span>
          </div>
        </div>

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
