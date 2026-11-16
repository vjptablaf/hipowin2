/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { RefreshCw, Users, Eye, ShieldAlert, ShieldCheck, Wallet, Search, ArrowDownCircle, ArrowUpCircle, Ticket, Flame, Tv, Filter } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/banquero-jugadores")({
  head: () => ({
    meta: [
      { title: "Control de Jugadores — Tabla Fija" },
      { name: "description", content: "Listado general de jugadores y balance neto para el banquero." },
    ],
  }),
  component: BanqueroJugadoresPage,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// ---------------------------------------------------------------------------
// MODAL DE RESUMEN FINANCIERO DETALLADO
// ---------------------------------------------------------------------------
function ResumenAuditoriaModal({ fecha, datos, onClose }: { fecha: string; datos: any; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Wallet className="h-5 w-5" /> Resumen Financiero — {datos.nombre} ({fecha})
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Depósitos y Retiros */}
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-1">
            <span className="font-bold text-slate-300 uppercase block mb-1">📥 Depósitos y Retiros:</span>
            <div className="flex justify-between"><span>Depósitos:</span> <strong className="text-emerald-400">Bs. {bs(datos.depositos)}</strong></div>
            <div className="flex justify-between"><span>Retiros:</span> <strong className="text-rose-400">Bs. {bs(datos.retiros)}</strong></div>
          </div>

          {/* Desglose por Modalidad */}
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-2">
            <span className="font-bold text-slate-300 uppercase block mb-1">📊 Desglose por Modalidad:</span>
            
            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-orange-400 font-bold">🟠 Remates:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.rematesJugados)} | Ganados: Bs. {bs(datos.rematesGanados)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.rematesGanados - datos.rematesJugados)})</span></span>
            </div>

            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-[#00ff66] font-bold">🟢 Tabla Fija:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.tfJugado)} | Ganados: Bs. {bs(datos.tfGanado)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.tfGanado - datos.tfJugado)})</span></span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-cyan-400 font-bold">📺 Win / Place / Show:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.winJugado)} | Ganados: Bs. {bs(datos.winGanado)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.winGanado - datos.winJugado)})</span></span>
            </div>
          </div>

          {/* Totales Consolidados */}
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-1">
            <span className="font-bold text-slate-300 uppercase block mb-1">💼 Totales Consolidados de la Jornada:</span>
            <div className="flex justify-between"><span>Total Jugado (Inversión):</span> <strong className="text-amber-400">Bs. {bs(datos.totalJugadas)}</strong></div>
            <div className="flex justify-between"><span>Total Ganado (Premios):</span> <strong className="text-[#00ff66]">Bs. {bs(datos.totalGanadas)}</strong></div>
          </div>

          {/* Movimiento Neto */}
          <div className="bg-[#00ff66]/10 p-3 rounded-xl border border-[#00ff66]/40 flex justify-between items-center">
            <span className="font-bold text-white uppercase">Movimiento Neto:</span>
            <strong className={`text-sm sm:text-base font-black ${datos.neto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
              {datos.neto >= 0 ? "+" : ""}Bs. {bs(datos.neto)}
            </strong>
          </div>
        </div>

        <div className="border-t border-[#00ff66]/30 pt-3 flex justify-end">
          <Button onClick={onClose} className="bg-[#00ff66] text-black font-black h-9 px-6 uppercase text-xs hover:bg-[#00ff66]/80">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// COMPONENTE PRINCIPAL
// ---------------------------------------------------------------------------
function BanqueroJugadoresPage() {
  const [fechaConsulta, setFechaConsulta] = useState(todayISO);
  const [busqueda, setBusqueda] = useState("");
  const [categoriaActiva, setCategoriaActiva] = useState<string>("todos"); // 🌟 Filtro por modalidad/categoría
  const [jugadorSeleccionado, setJugadorSeleccionado] = useState<any | null>(null);

  // 1. Cargar perfiles de todos los jugadores
  const profilesQ = useQuery({
    queryKey: ["banquero-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email, balance");
      if (error) throw error;
      return data ?? [];
    },
  });

  // 2. Cargar datos globales de la fecha seleccionada
  const datosGlobalesQ = useQuery({
    queryKey: ["banquero-datos-fecha", fechaConsulta],
    queryFn: async () => {
      const { data: movs } = await supabase.from("movimientos").select("*");
      const { data: races } = await supabase.from("races").select("id, premio_tabla").eq("race_date", fechaConsulta);
      const raceIds = (races ?? []).map((r) => r.id);
      const premioTablaMap = new Map((races ?? []).map((r) => [r.id, Number(r.premio_tabla ?? 1000)]));

      let tickets = [];
      if (raceIds.length > 0) {
        const { data: tData } = await supabase.from("tickets").select("*").in("race_id", raceIds);
        tickets = tData ?? [];
      }

      const { data: winData } = await supabase.from("apuestas_win").select("*").eq("fecha", fechaConsulta);

      return {
        movimientos: movs ?? [],
        premioTablaMap,
        tickets: tickets ?? [],
        win: winData ?? [],
      };
    },
  });

  const profiles = profilesQ.data ?? [];
  const infoFecha = datosGlobalesQ.data || { movimientos: [], premioTablaMap: new Map(), tickets: [], win: [] };

  // Consolidar el balance y auditoría de cada jugador adaptado a la categoría activa
  const jugadoresConBalance = useMemo(() => {
    return profiles.map((p) => {
      const pId = p.id;
      const nombre = p.display_name || p.email || "JUGADOR";
      const saldoCartera = Number(p.balance || 0);

      const movsJugador = infoFecha.movimientos.filter((m) => m.player_id === pId && m.created_at && m.created_at.startsWith(fechaConsulta));
      
      let depositos = 0;
      let retiros = 0;
      let rematesJugados = 0;
      let rematesGanados = 0;

      movsJugador.forEach((m) => {
        const tipo = String(m.tipo || "").toLowerCase();
        const desc = String(m.descripcion || "").toLowerCase();
        const monto = Math.abs(Number(m.monto || 0));

        if (tipo.includes("deposito") || tipo.includes("reembolso")) {
          depositos += monto;
        } else if (tipo.includes("retiro")) {
          retiros += monto;
        } else if (tipo.includes("remate") || desc.includes("remate")) {
          if (desc.includes("pago de remate") || desc.includes("ganador") || desc.includes("premio")) {
            rematesGanados += monto;
          } else {
            rematesJugados += monto;
          }
        }
      });

      const ticketsJugador = infoFecha.tickets.filter((t) => t.player_id === pId && t.status !== "cancelled" && t.status !== "anulado");
      let tfJugado = 0;
      let tfGanado = 0;
      ticketsJugador.forEach((t) => {
        tfJugado += Number(t.amount || 0);
        const estUpper = String(t.status || "").toUpperCase();
        if (["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper)) {
          const cantTablas = Number(t.multiplier ?? 1);
          const premioBase = infoFecha.premioTablaMap.get(t.race_id) ?? 1000;
          const pagoReal = Number(t.payout ?? 0);
          tfGanado += pagoReal > 0 ? pagoReal : cantTablas * premioBase;
        }
      });

      const winJugador = infoFecha.win.filter((w) => w.user_id === pId && w.status !== "cancelled");
      let winJugado = 0;
      let winGanado = 0;
      winJugador.forEach((w) => {
        winJugado += Number(w.monto || 0);
        if (w.status === "ganador" || w.status === "won") {
          winGanado += Number(w.monto_pagar || 0);
        }
      });

      const totalJugadas = rematesJugados + tfJugado + winJugado;
      const totalGanadas = rematesGanados + tfGanado + winGanado;
      const netoGlobal = (depositos + totalGanadas) - (retiros + totalJugadas);

      // Calcular neto según la categoría seleccionada en los botones
      let netoFiltrado = netoGlobal;
      if (categoriaActiva === "depositos") netoFiltrado = depositos;
      else if (categoriaActiva === "retiros") netoFiltrado = -retiros;
      else if (categoriaActiva === "remates") netoFiltrado = rematesGanados - rematesJugados;
      else if (categoriaActiva === "tabla_fija") netoFiltrado = tfGanado - tfJugado;
      else if (categoriaActiva === "win") netoFiltrado = winGanado - winJugado;

      const leDebe = saldoCartera < 0 || netoGlobal < 0;

      return {
        id: pId,
        nombre,
        email: p.email,
        depositos,
        retiros,
        rematesJugados,
        rematesGanados,
        tfJugado,
        tfGanado,
        winJugado,
        winGanado,
        totalJugadas,
        totalGanadas,
        neto: netoFiltrado,
        netoGlobal,
        leDebe,
      };
    });
  }, [profiles, infoFecha, fechaConsulta, categoriaActiva]);

  const jugadoresFiltrados = useMemo(() => {
    return jugadoresConBalance.filter((j) => j.nombre.toLowerCase().includes(busqueda.toLowerCase()) || j.email?.toLowerCase().includes(busqueda.toLowerCase()));
  }, [jugadoresConBalance, busqueda]);

  async function handleRefresh() {
    await profilesQ.refetch();
    await datosGlobalesQ.refetch();
    toast.success("Listado actualizado");
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-2xl space-y-5 pt-4">
        
        <AppNav title="Control de Jugadores" subtitle="Panel del Banquero" />

        {/* SELECTOR DE FECHA RÁPIDO */}
        <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-3 flex items-center justify-between gap-3">
          <Label className="text-xs font-bold text-[#00ff66] uppercase">Fecha de Consulta:</Label>
          <Input
            type="date"
            value={fechaConsulta}
            onChange={(e) => setFechaConsulta(e.target.value)}
            className="h-10 max-w-xs bg-black border-[#00ff66]/60 text-white font-bold text-xs"
          />
        </div>

        {/* 🌟 BOTONES DE FILTRO POR MODALIDAD (IGUALES A LA VISTA DE MOVIMIENTOS) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-black text-slate-400 flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-[#00ff66]" /> Filtrar Listado por Categoría:
            </span>
            {categoriaActiva !== "todos" && (
              <button onClick={() => setCategoriaActiva("todos")} className="text-[10px] text-rose-400 hover:underline uppercase font-bold">
                Ver Todo (Global)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <Button
              onClick={() => setCategoriaActiva(categoriaActiva === "depositos" ? "todos" : "depositos")}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
                categoriaActiva === "depositos"
                  ? "bg-emerald-500 text-black border-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.5)] scale-[1.02]"
                  : "border-emerald-500 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40 shadow-[0_0_15px_rgba(16,185,129,0.3)]"
              }`}
            >
              <ArrowDownCircle className="h-4 w-4 text-emerald-400" />
              <span>Depósitos</span>
            </Button>

            <Button
              onClick={() => setCategoriaActiva(categoriaActiva === "retiros" ? "todos" : "retiros")}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
                categoriaActiva === "retiros"
                  ? "bg-rose-500 text-black border-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.5)] scale-[1.02]"
                  : "border-rose-500 bg-rose-950/30 text-rose-300 hover:bg-rose-900/40 shadow-[0_0_15px_rgba(244,63,94,0.3)]"
              }`}
            >
              <ArrowUpCircle className="h-4 w-4 text-rose-400" />
              <span>Retiros</span>
            </Button>

            <Button
              onClick={() => setCategoriaActiva(categoriaActiva === "remates" ? "todos" : "remates")}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
                categoriaActiva === "remates"
                  ? "bg-orange-500 text-black border-orange-300 shadow-[0_0_20px_rgba(249,115,22,0.5)] scale-[1.02]"
                  : "border-orange-500 bg-orange-950/30 text-orange-300 hover:bg-orange-900/40 shadow-[0_0_15px_rgba(249,115,22,0.3)]"
              }`}
            >
              <Flame className="h-4 w-4 text-orange-400" />
              <span>Remates</span>
            </Button>

            <Button
              onClick={() => setCategoriaActiva(categoriaActiva === "tabla_fija" ? "todos" : "tabla_fija")}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
                categoriaActiva === "tabla_fija"
                  ? "bg-[#00ff66] text-black border-emerald-300 shadow-[0_0_20px_rgba(0,255,102,0.5)] scale-[1.02]"
                  : "border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] hover:bg-[#00ff66]/30 shadow-[0_0_15px_rgba(0,255,102,0.3)]"
              }`}
            >
              <Ticket className="h-4 w-4 text-[#00ff66]" />
              <span>Tabla Fija</span>
            </Button>

            <Button
              onClick={() => setCategoriaActiva(categoriaActiva === "win" ? "todos" : "win")}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all col-span-2 sm:col-span-2 ${
                categoriaActiva === "win"
                  ? "bg-cyan-400 text-black border-cyan-200 shadow-[0_0_20px_rgba(34,211,238,0.5)] scale-[1.02]"
                  : "border-cyan-400 bg-cyan-950/30 text-cyan-300 hover:bg-cyan-900/40 shadow-[0_0_15px_rgba(34,211,238,0.3)]"
              }`}
            >
              <Tv className="h-4 w-4 text-cyan-300" />
              <span>Win / Place / Show</span>
            </Button>
          </div>
        </div>

        {/* BUSCADOR Y TÍTULO */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-[#00ff66]/30 pb-3">
          <h2 className="text-lg font-black text-white uppercase tracking-tight flex items-center gap-2">
            <Users className="h-5 w-5 text-[#00ff66]" /> Lista de Jugadores ({fechaConsulta}) {categoriaActiva !== "todos" && `[${categoriaActiva.toUpperCase()}]`}
          </h2>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="text"
                placeholder="Buscar jugador..."
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="h-9 pl-9 bg-black border border-[#00ff66]/40 text-white font-bold text-xs"
              />
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              disabled={profilesQ.isLoading || datosGlobalesQ.isLoading}
              onClick={handleRefresh}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${profilesQ.isLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {/* LISTADO DE TARJETAS DE JUGADORES CON SUS OJOS */}
        <section className="space-y-3">
          {jugadoresFiltrados.map((j) => (
            <div
              key={j.id}
              className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-3 transition-all ${
                j.leDebe
                  ? "border-rose-500 bg-rose-950/30 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.3)]"
                  : "border-[#00ff66] bg-[#00ff66]/10 text-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.2)]"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {j.leDebe ? (
                  <ShieldAlert className="h-8 w-8 text-rose-400 shrink-0 animate-pulse" />
                ) : (
                  <ShieldCheck className="h-8 w-8 text-[#00ff66] shrink-0" />
                )}
                <div className="min-w-0">
                  <h3 className="font-black text-white text-sm sm:text-base truncate">{j.nombre}</h3>
                  <strong className={`text-[11px] font-black uppercase block ${j.leDebe ? "text-rose-400" : "text-[#00ff66]"}`}>
                    {j.leDebe ? "⚠️ LE DEBE AL BANQUERO" : "✅ SALDO A FAVOR / AL DÍA"}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">
                    {categoriaActiva === "todos" ? "Movimiento Neto:" : `${categoriaActiva.toUpperCase()}:`}
                  </span>
                  <span className={`text-sm sm:text-base font-black font-mono ${j.neto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                    {j.neto >= 0 ? "+" : ""}Bs. {bs(j.neto)}
                  </span>
                </div>
                {/* Botón de Ojo para abrir el Modal de Resumen Financiero */}
                <Button
                  onClick={() => setJugadorSeleccionado(j)}
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 rounded-xl border-[#00ff66]/60 bg-black/60 text-[#00ff66] hover:bg-[#00ff66]/20 hover:text-white shrink-0 shadow-[0_0_10px_rgba(0,255,102,0.3)]"
                  title="Ver Resumen Financiero Detallado"
                >
                  <Eye className="h-5 w-5" />
                </Button>
              </div>
            </div>
          ))}

          {jugadoresFiltrados.length === 0 && (
            <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-10 text-center text-xs text-slate-400 font-mono">
              No se encontraron jugadores registrados o que coincidan con la búsqueda.
            </div>
          )}
        </section>

      </div>

      {/* MODAL DE RESUMEN FINANCIERO */}
      {jugadorSeleccionado && (
        <ResumenAuditoriaModal
          fecha={fechaConsulta}
          datos={jugadorSeleccionado}
          onClose={() => setJugadorSeleccionado(null)}
        />
      )}
    </main>
  );
}
