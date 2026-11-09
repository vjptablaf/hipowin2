/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Calendar, ArrowLeft, Lock, Unlock, Printer, Share2, Eye, FileText, CheckCircle2, Ticket as TicketIcon, MessageCircle, Users, X, Search, Save, Calendar as CalendarIcon, ShieldAlert, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBs } from "@/lib/format";
import { bs } from "@/lib/tabla";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/panel")({
  head: () => ({
    meta: [
      { title: "Panel Hípico — Tabla Fija" },
      { name: "description", content: "Panel de control general de operaciones hípicas y taquilla." },
    ],
  }),
  component: PanelPage,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

type PlayerRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  balance: number;
  created_at: string;
  limite_win_nac_carrera?: number | null;
  limite_win_nac_caballo?: number | null;
  limite_win_int_carrera?: number | null;
  limite_win_int_caballo?: number | null;
  limite_tabla_nac_carrera?: number | null;
  limite_tabla_nac_caballo?: number | null;
  limite_tabla_int_carrera?: number | null;
  limite_tabla_int_caballo?: number | null;
};

type MovimientoAuditoria = {
  id: string;
  tipo: string;
  monto: number;
  montoJugado?: number;
  montoGanado?: number;
  descripcion: string;
  estado: string;
  created_at: string;
  detallesExtra?: any;
};

function PanelPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<string>("");
  const [tipoModalidad, setTipoModalidad] = useState<string>("TODOS"); // "TODOS" | "TABLAS" | "WIN"
  
  const [caballoTickets, setCaballoTickets] = useState<any>(null);

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [auditingPlayer, setAuditingPlayer] = useState<PlayerRow | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<PlayerRow | null>(null);

  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    queryKey: ["admin-hipodromos-panel", fecha],
    queryFn: async () => {
      const { data: progs, error: errProg } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);

      if (errProg) throw errProg;
      const ids = Array.from(new Set((progs ?? []).map((p) => String(p.idhip).trim())));
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip")
        .in("idhip", ids)
        .eq("activo", true);

      if (error) throw error;
      return (data ?? []).sort((a, b) => a.nomhip.localeCompare(b.nomhip));
    },
  });

  const { data: allPlayers = [] } = useQuery({
    queryKey: ["admin-all-players-audit"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          id, display_name, email, balance, created_at,
          limite_win_nac_carrera, limite_win_nac_caballo,
          limite_win_int_carrera, limite_win_int_caballo,
          limite_tabla_nac_carrera, limite_tabla_nac_caballo,
          limite_tabla_int_carrera, limite_tabla_int_caballo
        `)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const updateLimitsMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      limite_win_nac_carrera: number;
      limite_win_nac_caballo: number;
      limite_win_int_carrera: number;
      limite_win_int_caballo: number;
      limite_tabla_nac_carrera: number;
      limite_tabla_nac_caballo: number;
      limite_tabla_int_carrera: number;
      limite_tabla_int_caballo: number;
    }) => {
      const { error } = await supabase
        .from("profiles")
        .update({
          limite_win_nac_carrera: payload.limite_win_nac_carrera,
          limite_win_nac_caballo: payload.limite_win_nac_caballo,
          limite_win_int_carrera: payload.limite_win_int_carrera,
          limite_win_int_caballo: payload.limite_win_int_caballo,
          limite_tabla_nac_carrera: payload.limite_tabla_nac_carrera,
          limite_tabla_nac_caballo: payload.limite_tabla_nac_caballo,
          limite_tabla_int_carrera: payload.limite_tabla_int_carrera,
          limite_tabla_int_caballo: payload.limite_tabla_int_caballo,
        })
        .eq("id", payload.id);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Límites del jugador actualizados con éxito.");
      setEditingPlayer(null);
      qc.invalidateQueries({ queryKey: ["admin-all-players-audit"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Error al actualizar los límites.");
    },
  });

  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera("");
  }, [fecha]);

  useEffect(() => {
    if (selectedPlayerId) {
      const found = allPlayers.find((p) => p.id === selectedPlayerId);
      if (found) {
        setAuditingPlayer(found);
      }
    }
  }, [selectedPlayerId, allPlayers]);

  // Resumen General Combinado (Tablas y WIN)
  const { data: resumenHipodromos = [], isLoading: loadingResumenHips } = useQuery({
    enabled: !!fecha,
    queryKey: ["admin-resumen-general-combinado", fecha, tipoModalidad, hipodromos],
    queryFn: async () => {
      let totalTablasMap = new Map<string, { jugado: number; pagado: number }>();
      let totalWinMap = new Map<string, { jugado: number; pagado: number }>();

      if (tipoModalidad === "TODOS" || tipoModalidad === "TABLAS") {
        const { data: tickets } = await supabase
          .from("tickets")
          .select("id, amount, payout, status, created_at")
          .gte("created_at", `${fecha}T00:00:00`)
          .lte("created_at", `${fecha}T23:59:59`);

        (tickets ?? []).forEach((t) => {
          const jugado = Number(t.amount || 0);
          const pagado = String(t.status || "").toLowerCase() === "won" || String(t.status || "").toLowerCase() === "ganador" ? Number(t.payout || 0) : 0;
          const curr = totalTablasMap.get("GENERAL") || { jugado: 0, pagado: 0 };
          totalTablasMap.set("GENERAL", { jugado: curr.jugado + jugado, pagado: curr.pagado + pagado });
        });
      }

      if (tipoModalidad === "TODOS" || tipoModalidad === "WIN") {
        const { data: apusWin } = await supabase
          .from("apuestas_win")
          .select("idhip, monto, monto_pagar, status")
          .eq("fecha", fecha);

        (apusWin ?? []).forEach((w) => {
          const idH = String(w.idhip || "RINC").trim();
          const jugado = Number(w.monto || 0);
          const pagado = String(w.status || "").toLowerCase() === "ganador" ? Number(w.monto_pagar || 0) : 0;
          const curr = totalWinMap.get(idH) || { jugado: 0, pagado: 0 };
          totalWinMap.set(idH, { jugado: curr.jugado + jugado, pagado: curr.pagado + pagado });
        });
      }

      const listaFinal: any[] = [];

      if (tipoModalidad === "TODOS" || tipoModalidad === "WIN") {
        hipodromos.forEach((h) => {
          const idH = String(h.idhip).trim();
          const dataWin = totalWinMap.get(idH) || { jugado: 0, pagado: 0 };
          if (dataWin.jugado > 0 || tipoModalidad === "WIN") {
            listaFinal.push({
              idhip: idH,
              nomhip: `${h.nomhip.trim()} (WIN)`,
              tipo: "WIN",
              jugado: dataWin.jugado,
              pagado: dataWin.pagado,
              saldo: dataWin.jugado - dataWin.pagado,
            });
          }
        });
      }

      if (tipoModalidad === "TODOS" || tipoModalidad === "TABLAS") {
        const dataTablas = totalTablasMap.get("GENERAL") || { jugado: 0, pagado: 0 };
        if (dataTablas.jugado > 0 || tipoModalidad === "TABLAS") {
          listaFinal.push({
            idhip: "TABLAS_FIJAS",
            nomhip: "TAQUILLA TABLAS FIJAS",
            tipo: "TABLAS",
            jugado: dataTablas.jugado,
            pagado: dataTablas.pagado,
            saldo: dataTablas.jugado - dataTablas.pagado,
          });
        }
      }

      return listaFinal;
    },
  });

  const totalGlobalJugado = resumenHipodromos.reduce((sum, r) => sum + r.jugado, 0);
  const totalGlobalPagado = resumenHipodromos.reduce((sum, r) => sum + r.pagado, 0);
  const totalGlobalSaldo = totalGlobalJugado - totalGlobalPagado;

  const { data: carreras = [], isLoading: loadingCarreras } = useQuery({
    enabled: !!selectedHip && selectedHip !== "TABLAS_FIJAS",
    queryKey: ["admin-carreras-panel", selectedHip, fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, conf_ok, bloquea_ok")
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha);

      if (error) throw error;
      return (data ?? []).sort((a, b) => Number(a.carrera) - Number(b.carrera));
    },
  });

  useEffect(() => {
    setSelectedCarrera("");
  }, [selectedHip]);

  const { data: resumenCarreras = [], isLoading: loadingResumen } = useQuery({
    enabled: !!selectedHip && selectedHip !== "TABLAS_FIJAS" && !!fecha && carreras.length > 0,
    queryKey: ["admin-resumen-hipodromo-panel", selectedHip, fecha, carreras],
    queryFn: async () => {
      const strHip = selectedHip.trim();
      const { data: apuestas, error: errApu } = await supabase
        .from("apuestas_win")
        .select("carrera, monto, monto_pagar, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha);

      if (errApu) throw errApu;

      const resumen = carreras.map((c) => {
        const numC = Number(c.carrera);
        const apus = (apuestas ?? []).filter((a) => Number(a.carrera) === numC);
        const jugado = apus.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagado = apus.filter((a) => a.status === "ganador").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldo = jugado - pagado;

        return {
          carrera: numC,
          hora: c.hora,
          bloqueada: c.bloquea_ok,
          jugado,
          pagado,
          saldo,
        };
      });

      return resumen.sort((a, b) => a.carrera - b.carrera);
    },
  });

  const { data: caballos = [] } = useQuery({
    enabled: !!selectedHip && selectedHip !== "TABLAS_FIJAS" && !!selectedCarrera && !!fecha,
    queryKey: ["admin-caballos-panel", selectedHip, fecha, selectedCarrera],
    queryFn: async () => {
      const nCarrera = Number(selectedCarrera);
      const strHip = selectedHip.trim();

      const { data: inscritos, error: errIns } = await supabase
        .from("detprog")
        .select("id, nroejem, nombreeje, ret_ok, bloquea_ok, carrera, div_fijo")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (errIns) throw errIns;

      const { data: apuestas } = await supabase
        .from("apuestas_win")
        .select("nroejem, monto, monto_pagar, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      const lista = (inscritos ?? []).map((ins) => {
        const nroClean = String(ins.nroejem).trim();
        const ejApuestas = (apuestas ?? []).filter((a) => String(a.nroejem).trim() === nroClean);
        const jugado = ejApuestas.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagado = ejApuestas.filter((a) => a.status === "ganador").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldo = jugado - pagado;

        return {
          id: ins.id,
          nro: ins.nroejem,
          ejemplar: ins.nombreeje,
          retirado: ins.ret_ok,
          bloqueado: ins.bloquea_ok ?? false,
          divFijo: ins.div_fijo ?? 0,
          jugado,
          pagado,
          saldo,
        };
      });

      return lista.sort((a, b) => Number(a.nro) - Number(b.nro));
    },
  });

  const toggleBloqueoCarrera = useMutation({
    mutationFn: async ({ carrera, estadoActual }: { carrera: number; estadoActual: boolean }) => {
      const { error } = await supabase
        .from("programa")
        .update({ bloquea_ok: !estadoActual })
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .eq("carrera", carrera);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-carreras-panel"] });
      qc.invalidateQueries({ queryKey: ["admin-resumen-hipodromo-panel"] });
      toast.success("Estado de carrera actualizado");
    },
    onError: (err: any) => toast.error(`Error: ${err.message}`),
  });

  const { data: ticketsTablaFijaDetalle = [] } = useQuery({
    enabled: selectedHip === "TABLAS_FIJAS" && !!fecha,
    queryKey: ["admin-tickets-tabla-fija-detalle", fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, code, amount, payout, status, multiplier, created_at, player_id")
        .gte("created_at", `${fecha}T00:00:00`)
        .lte("created_at", `${fecha}T23:59:59`)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const totalJugado = resumenCarreras.reduce((sum, r) => sum + r.jugado, 0);
  const totalPagado = resumenCarreras.reduce((sum, r) => sum + r.pagado, 0);
  const totalSaldo = totalJugado - totalPagado;

  const nomHipodromo = hipodromos.find((h) => h.idhip === selectedHip)?.nomhip?.trim() || selectedHip;

  const handleShareWhatsApp = () => {
    let mensaje = `*RESUMEN GENERAL DE OPERACIONES*\n`;
    mensaje += `📅 *Fecha:* ${fecha} | 📌 *Filtro:* ${tipoModalidad}\n`;
    mensaje += `-----------------------------------\n`;

    resumenHipodromos.forEach((h) => {
      mensaje += `🏇 *${h.nomhip}*:\n`;
      mensaje += `• Jugado: ${formatBs(h.jugado)} | Pagado: ${formatBs(h.pagado)} | *Saldo: ${formatBs(h.saldo)}*\n\n`;
    });

    mensaje += `-----------------------------------\n`;
    mensaje += `🏆 *GRAN TOTAL JORNADA*\n`;
    mensaje += `🔹 *Jugado:* ${formatBs(totalGlobalJugado)}\n`;
    mensaje += `🔸 *Pagado:* ${formatBs(totalGlobalPagado)}\n`;
    mensaje += `💵 *SALDO TOTAL:* *${formatBs(totalGlobalSaldo)}*\n`;

    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(mensaje)}`;
    window.open(url, "_blank");
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-16">
      <div className="my-6 text-center print:hidden">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]">
          <span className="text-[#00ff66]">●</span> PANEL HÍPICO
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-slate-400">
          Control general de operaciones hípicas y taquilla
        </p>
      </div>

      <div className="mx-auto max-w-6xl mb-6 print:hidden">
        <div className="flex items-center justify-between">
          <Link
            to="/carreras"
            className="group flex h-10 items-center gap-2 rounded-lg border border-[#00ff66]/60 bg-black/80 px-4 font-bold text-xs text-[#00ff66] transition-all duration-200 hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_12px_rgba(0,255,102,0.15)] active:scale-[0.98]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 transition-transform group-hover:-translate-x-1 text-[#00ff66]" />
            <span className="tracking-wide uppercase">VOLVER A CARRERAS</span>
          </Link>
        </div>
      </div>

      <div className="mx-auto max-w-5xl space-y-5">
        <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_20px_rgba(0,255,102,0.08)] print:hidden">
          <h2 className="text-base font-bold text-[#00ff66] mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#00ff66]" />
            Control y Gestión de Operaciones (Tablas & WIN) & Auditoría Banquero-Jugador
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Fecha</Label>
              <div className="relative">
                <Input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="h-11 text-sm bg-black border-[#00ff66]/50 text-white focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] pr-10 shadow-[0_0_10px_rgba(0,255,102,0.05)]"
                />
                <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#00ff66] pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Filtrar Modalidad</Label>
              <select
                value={tipoModalidad}
                onChange={(e) => setTipoModalidad(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#00ff66]/40 bg-black px-3 text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.05)]"
              >
                <option value="TODOS" className="bg-[#060a08] text-white">🔄 Tablas Fijas y WIN (Todos)</option>
                <option value="TABLAS" className="bg-[#060a08] text-white">📊 Solo Tablas Fijas</option>
                <option value="WIN" className="bg-[#060a08] text-white">🏇 Solo Apuestas WIN</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Hipódromo</Label>
              <select
                value={selectedHip}
                onChange={(e) => setSelectedHip(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#00ff66]/40 bg-black px-3 text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.05)]"
              >
                <option value="" className="bg-[#060a08] text-slate-300">
                  {loadingHip ? "Cargando…" : hipodromos.length ? "Todos los Hipódromos (Resumen Día)" : "Sin programa hoy"}
                </option>
                {hipodromos.map((h) => (
                  <option key={h.idhip} value={h.idhip} className="bg-[#060a08] text-white">
                    {h.nomhip.trim()}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                <Users className="w-4 h-4" /> Auditoría Jugador
              </Label>
              <select
                value={selectedPlayerId}
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                className="h-11 w-full rounded-lg border border-cyan-500/50 bg-black px-3 text-sm text-cyan-300 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.1)]"
              >
                <option value="" className="bg-[#060a08] text-slate-400">
                  Seleccionar jugador para auditar...
                </option>
                {allPlayers.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#060a08] text-white">
                    {p.display_name || p.email} (Saldo: Bs. {bs(p.balance)})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* VISTA 1: RESUMEN GENERAL (TABLAS FIJAS & WIN) */}
        {!selectedHip && (
          <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] overflow-hidden shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <div className="bg-[#00ff66]/10 border-b border-[#00ff66]/30 px-4 py-3 font-bold text-sm text-[#00ff66] flex flex-wrap justify-between items-center gap-2">
              <span className="text-white text-base">
                RESUMEN GENERAL POR HIPÓDROMOS / TAQUILLA — <span className="text-[#00ff66]">{fecha}</span>
              </span>

              <div className="flex items-center gap-2 print:hidden">
                <Button
                  size="sm"
                  onClick={handleShareWhatsApp}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5 h-8 px-3"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WhatsApp
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handlePrint}
                  className="border-[#00ff66]/50 text-[#00ff66] hover:bg-[#00ff66]/20 text-xs font-bold gap-1.5 h-8 px-3 bg-black"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                  <TableRow className="border-[#00ff66]/20 hover:bg-transparent">
                    <TableHead className="text-[#00ff66] font-bold">Hipódromo / Modalidad</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Jugado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Pagado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Saldo</TableHead>
                    <TableHead className="text-center text-[#00ff66] font-bold w-28">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#00ff66]/15">
                  {loadingResumenHips && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-[#00ff66] animate-pulse">
                        Cargando resumen de operaciones...
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingResumenHips && resumenHipodromos.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-slate-400">
                        No hay programas ni jugadas registradas para la fecha seleccionada.
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingResumenHips &&
                    resumenHipodromos.map((h, i) => (
                      <TableRow key={i} className="border-[#00ff66]/15 hover:bg-[#00ff66]/5 transition-colors">
                        <TableCell className="font-mono font-bold text-white text-base">
                          {h.nomhip}
                        </TableCell>
                        <TableCell className="text-right font-mono text-slate-200">{formatBs(h.jugado)}</TableCell>
                        <TableCell className="text-right font-mono text-slate-200">{formatBs(h.pagado)}</TableCell>
                        <TableCell className={`text-right font-mono font-bold ${h.saldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                          {formatBs(h.saldo)}
                        </TableCell>
                        <TableCell className="text-center">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedHip(h.idhip)}
                            className="h-8 px-3 text-xs font-bold border-[#00ff66]/50 bg-black text-[#00ff66] hover:bg-[#00ff66]/20"
                          >
                            Ver Detalle
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
                {!loadingResumenHips && resumenHipodromos.length > 0 && (
                  <tfoot className="bg-black border-t-2 border-[#00ff66]/50">
                    <TableRow>
                      <TableCell className="font-mono font-black text-white uppercase text-base">
                        GRAN TOTAL JORNADA
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-white text-base">
                        {formatBs(totalGlobalJugado)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-white text-base">
                        {formatBs(totalGlobalPagado)}
                      </TableCell>
                      <TableCell className={`text-right font-mono font-black text-base ${totalGlobalSaldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {formatBs(totalGlobalSaldo)}
                      </TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </tfoot>
                )}
              </Table>
            </div>
          </div>
        )}

        {/* VISTA 1.1: DETALLE DE TICKETS DE TABLAS FIJAS */}
        {selectedHip === "TABLAS_FIJAS" && (
          <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] overflow-hidden shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <div className="bg-[#00ff66]/10 border-b border-[#00ff66]/30 px-4 py-3 font-bold text-sm text-[#00ff66] flex justify-between items-center">
              <span className="text-white text-base">
                DETALLE TICKETS TABLAS FIJAS — <span className="text-[#00ff66]">{fecha}</span>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedHip("")}
                className="h-8 text-xs font-bold border-[#00ff66]/50 bg-black text-[#00ff66]"
              >
                Volver al Resumen
              </Button>
            </div>

            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                  <TableRow>
                    <TableHead className="text-[#00ff66] font-bold">Código Ticket</TableHead>
                    <TableHead className="text-[#00ff66] font-bold">Tablas</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Monto</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Premio</TableHead>
                    <TableHead className="text-center text-[#00ff66] font-bold">Estatus</TableHead>
                    <TableHead className="text-center text-[#00ff66] font-bold">Acción</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#00ff66]/15">
                  {ticketsTablaFijaDetalle.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-slate-400">
                        No hay tickets de tablas fijas para esta fecha.
                      </TableCell>
                    </TableRow>
                  ) : (
                    ticketsTablaFijaDetalle.map((t) => (
                      <TableRow key={t.id} className="hover:bg-[#00ff66]/5">
                        <TableCell className="font-bold text-white">#{t.code}</TableCell>
                        <TableCell className="text-cyan-400">{t.multiplier || 1}</TableCell>
                        <TableCell className="text-right">{formatBs(t.amount)}</TableCell>
                        <TableCell className="text-right">{formatBs(t.payout || 0)}</TableCell>
                        <TableCell className="text-center uppercase font-bold text-xs">
                          <span className={t.status === "won" || t.status === "ganador" ? "text-[#00ff66]" : "text-amber-400"}>
                            {t.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const foundPlayer = allPlayers.find((p) => p.id === t.player_id);
                              setAuditingPlayer(foundPlayer || { id: t.player_id, display_name: "Cliente Taquilla", email: "", balance: 0, created_at: "" });
                            }}
                            className="h-7 px-2.5 text-xs font-bold border-[#00ff66]/50 bg-black text-[#00ff66]"
                          >
                            Ver Auditoría
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {/* VISTA 2: RESUMEN DE CARRERAS CON CONTROL DE BLOQUEO (WIN) */}
        {selectedHip && selectedHip !== "TABLAS_FIJAS" && !selectedCarrera && (
          <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] overflow-hidden shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <div className="bg-[#00ff66]/10 border-b border-[#00ff66]/30 px-4 py-3 font-bold text-sm text-[#00ff66] flex flex-wrap justify-between items-center gap-2">
              <span className="text-white text-base">
                RESUMEN DE CARRERAS — <span className="text-[#00ff66]">{nomHipodromo}</span> ({fecha})
              </span>

              <div className="flex items-center gap-2 print:hidden">
                <Button
                  size="sm"
                  onClick={handleShareWhatsApp}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold gap-1.5 h-8 px-3"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  WhatsApp
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setSelectedHip("")}
                  className="border-[#00ff66]/50 text-[#00ff66] hover:bg-[#00ff66]/20 text-xs font-bold h-8 px-3 bg-black"
                >
                  Volver al General
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                  <TableRow>
                    <TableHead className="text-[#00ff66] font-bold">Carrera</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Jugado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Pagado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Saldo</TableHead>
                    <TableHead className="text-center text-[#00ff66] font-bold w-44">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#00ff66]/15">
                  {loadingResumen && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-[#00ff66] animate-pulse">
                        Cargando resumen de carreras...
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingResumen && resumenCarreras.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center py-8 text-slate-400">
                        No hay carreras programadas para este hipódromo.
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingResumen &&
                    resumenCarreras.map((r) => (
                      <TableRow key={r.carrera} className="hover:bg-[#00ff66]/5">
                        <TableCell className="font-bold text-white">
                          {r.carrera}ª Carrera {r.hora ? `(${r.hora})` : ""} {r.bloqueada ? "🔒" : "🟢"}
                        </TableCell>
                        <TableCell className="text-right">{formatBs(r.jugado)}</TableCell>
                        <TableCell className="text-right">{formatBs(r.pagado)}</TableCell>
                        <TableCell className={`text-right font-bold ${r.saldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                          {formatBs(r.saldo)}
                        </TableCell>
                        <TableCell className="text-center flex justify-center gap-1.5 py-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => toggleBloqueoCarrera.mutate({ carrera: r.carrera, estadoActual: r.bloqueada })}
                            className={`h-8 px-2 text-xs font-bold border ${r.bloqueada ? "border-emerald-500/50 text-emerald-400" : "border-amber-500/50 text-amber-400"} bg-black`}
                            title={r.bloqueada ? "Desbloquear Carrera" : "Bloquear Carrera"}
                          >
                            {r.bloqueada ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSelectedCarrera(String(r.carrera))}
                            className="h-8 px-3 text-xs font-bold border-[#00ff66]/50 bg-black text-[#00ff66]"
                          >
                            Ver Ejemplares
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                </TableBody>
                {!loadingResumen && resumenCarreras.length > 0 && (
                  <tfoot className="bg-black border-t-2 border-[#00ff66]/50">
                    <TableRow>
                      <TableCell className="font-mono font-black text-white uppercase text-base">
                        TOTAL HIPÓDROMO
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-white text-base">
                        {formatBs(totalJugado)}
                      </TableCell>
                      <TableCell className="text-right font-mono font-black text-white text-base">
                        {formatBs(totalPagado)}
                      </TableCell>
                      <TableCell className={`text-right font-mono font-black text-base ${totalSaldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {formatBs(totalSaldo)}
                      </TableCell>
                      <TableCell></TableCell>
                    </TableRow>
                  </tfoot>
                )}
              </Table>
            </div>
          </div>
        )}

        {/* VISTA 3: EJEMPLARES Y DIVIDENDOS (CARRERA SELECCIONADA) */}
        {selectedHip && selectedHip !== "TABLAS_FIJAS" && selectedCarrera && (
          <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] overflow-hidden shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <div className="bg-[#00ff66]/10 border-b border-[#00ff66]/30 px-4 py-3 font-bold text-sm text-[#00ff66] flex justify-between items-center">
              <span className="text-white text-base">
                EJEMPLARES — {selectedCarrera}ª CARRERA ({nomHipodromo})
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedCarrera("")}
                className="h-8 text-xs font-bold border-[#00ff66]/50 bg-black text-[#00ff66]"
              >
                Volver a Carreras
              </Button>
            </div>

            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                  <TableRow>
                    <TableHead className="text-[#00ff66] font-bold w-16">Nº</TableHead>
                    <TableHead className="text-[#00ff66] font-bold">Ejemplar</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Div. Fijo</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Jugado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Pagado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Saldo</TableHead>
                    <TableHead className="text-center font-bold">Tickets</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#00ff66]/15">
                  {caballos.map((cab) => (
                    <TableRow key={cab.nro} className="hover:bg-[#00ff66]/5">
                      <TableCell className="font-bold text-white">#{cab.nro}</TableCell>
                      <TableCell className="font-medium text-slate-200">
                        {cab.ejemplar} {cab.retirado && <span className="text-rose-500 text-xs font-bold">[RETIRADO]</span>}
                      </TableCell>
                      <TableCell className="text-right font-mono text-cyan-400">
                        <DivFijoEditor key={`${cab.id}-${cab.divFijo}`} caballo={cab} />
                      </TableCell>
                      <TableCell className="text-right">{formatBs(cab.jugado)}</TableCell>
                      <TableCell className="text-right">{formatBs(cab.pagado)}</TableCell>
                      <TableCell className={`text-right font-bold ${cab.saldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {formatBs(cab.saldo)}
                      </TableCell>
                      <TableCell className="text-center">
                        <Button size="icon" variant="outline" title="Ver tickets de este caballo"
                          aria-label={`Ver tickets del caballo ${cab.nro}`}
                          onClick={() => setCaballoTickets({ ...cab, hip: selectedHip.trim(), fecha, carrera: Number(selectedCarrera), hipNombre: nomHipodromo })}>
                          <TicketIcon className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {caballoTickets && (
          <HorseTicketsModal caballo={caballoTickets} players={allPlayers} onClose={() => setCaballoTickets(null)} />
        )}

        {auditingPlayer && (
          <AuditPlayerModal
            player={auditingPlayer}
            onClose={() => {
              setAuditingPlayer(null);
              setSelectedPlayerId("");
            }}
          />
        )}

        {editingPlayer && (
          <EditLimitsModal
            player={editingPlayer}
            onClose={() => setEditingPlayer(null)}
            onSave={(payload) => updateLimitsMutation.mutate(payload)}
            isSaving={updateLimitsMutation.isPending}
          />
        )}
      </div>
    </main>
  );
}

async function guardarDivFijo(client: any, id: number, valor: string) {
  if (!valor.trim()) throw new Error("Ingrese el Div. Fijo");
  const divFijo = Number(valor);
  if (!Number.isFinite(divFijo)) throw new Error("Div. Fijo inválido");
  const { data, error } = await client.from("detprog").update({ div_fijo: divFijo }).eq("id", id).select("id, div_fijo").single();
  if (error) throw error;
  if (!data || Number(data.div_fijo) !== divFijo) throw new Error("No se pudo confirmar el cambio de Div. Fijo");
  return data;
}

async function obtenerTicketsCaballo(client: any, caballo: any) {
  const registros: any[] = [];
  const pageSize = 500;
  for (let desde = 0; ; desde += pageSize) {
    const { data, error } = await client.from("apuestas_win")
      .select("id, nroticket, user_id, monto, monto_pagar, status, created_at")
      .eq("idhip", caballo.hip).eq("fecha", caballo.fecha)
      .eq("carrera", caballo.carrera).eq("nroejem", caballo.nro)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(desde, desde + pageSize - 1);
    if (error) throw error;
    registros.push(...(data ?? []));
    if (!data || data.length < pageSize) return registros;
  }
}

function DivFijoEditor({ caballo }: { caballo: any }) {
  const qc = useQueryClient();
  const [valor, setValor] = useState(String(caballo.divFijo));
  const guardar = useMutation({
    mutationFn: () => guardarDivFijo(supabase, caballo.id, valor),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin-caballos-panel"] });
      toast.success("Div. Fijo guardado");
    },
    onError: (err: any) => toast.error(`Error: ${err.message}`),
  });
  return (
    <form className="flex items-center justify-end gap-2 min-w-36" onSubmit={(e) => { e.preventDefault(); guardar.mutate(); }}>
      <Input type="number" step="any" required aria-label={`Div. Fijo del caballo ${caballo.nro}`}
        className="w-24 h-8 text-right" value={valor} disabled={guardar.isPending}
        onChange={(e) => setValor(e.target.value)} />
      <Button type="submit" size="icon" variant="outline" className="h-8 w-8 shrink-0"
        disabled={guardar.isPending || valor === String(caballo.divFijo)} title="Guardar Div. Fijo" aria-label={`Guardar Div. Fijo del caballo ${caballo.nro}`}>
        <Save className="h-4 w-4" />
      </Button>
    </form>
  );
}

function HorseTicketsModal({ caballo, players, onClose }: { caballo: any; players: PlayerRow[]; onClose: () => void }) {
  const ticketsQ = useQuery({
    queryKey: ["panel-tickets-caballo", caballo.hip, caballo.fecha, caballo.carrera, caballo.nro],
    queryFn: () => obtenerTicketsCaballo(supabase, caballo),
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tickets WIN — #{caballo.nro} {caballo.ejemplar}</DialogTitle>
          <p className="text-sm text-muted-foreground">{caballo.hipNombre} · {caballo.fecha} · {caballo.carrera}ª carrera</p>
        </DialogHeader>
        {ticketsQ.isLoading ? <p role="status">Cargando tickets…</p> : ticketsQ.isError ? (
          <div role="alert" className="space-y-2">
            <p>No se pudieron cargar los tickets: {ticketsQ.error.message}</p>
            <Button variant="outline" onClick={() => { void ticketsQ.refetch(); }}>Reintentar</Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Ticket</TableHead><TableHead>Jugador</TableHead>
                <TableHead className="text-right">Jugado</TableHead><TableHead className="text-right">Premio</TableHead>
                <TableHead>Estado</TableHead><TableHead>Fecha / Hora</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {(ticketsQ.data ?? []).length === 0 ? <TableRow><TableCell colSpan={6}>No hay tickets para este caballo.</TableCell></TableRow> :
                  (ticketsQ.data ?? []).map((ticket) => {
                    const player = players.find((p) => p.id === ticket.user_id);
                    return <TableRow key={ticket.id}>
                      <TableCell>#{ticket.nroticket}</TableCell>
                      <TableCell>{player?.display_name || player?.email || "Jugador"}</TableCell>
                      <TableCell className="text-right">{formatBs(Number(ticket.monto || 0))}</TableCell>
                      <TableCell className="text-right">{formatBs(Number(ticket.monto_pagar || 0))}</TableCell>
                      <TableCell>{ticket.status || "pendiente"}</TableCell>
                      <TableCell>{new Date(ticket.created_at).toLocaleString("es-VE", { timeZone: "America/Caracas" })}</TableCell>
                    </TableRow>;
                  })}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
