/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { RefreshCw, Users, Eye, ShieldAlert, ShieldCheck, Wallet, Search, ArrowDownCircle, ArrowUpCircle, Ticket, Flame, Tv, Filter, Trophy, TrendingDown } from "lucide-react";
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
// MODALES AUXILIARES DE DESGLOSE POR JUGADOR
// ---------------------------------------------------------------------------
function PlayerDepositosModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-depositos", playerId, fecha],
    queryFn: async () => {
      const { data } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      return (data ?? []).filter((m: any) => {
        const esDep = String(m.tipo || "").toLowerCase().includes("deposito") || String(m.tipo || "").toLowerCase().includes("reembolso");
        return esDep && m.created_at && m.created_at.startsWith(fecha);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Number(m.monto || 0), 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-emerald-500 text-white font-mono shadow-[0_0_30px_rgba(16,185,129,0.3)]">
        <DialogHeader className="border-b border-emerald-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-emerald-400 flex items-center gap-2">
            <ArrowDownCircle className="h-5 w-5" /> Depósitos — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-emerald-400 animate-pulse">Cargando depósitos...</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay depósitos registrados en esta fecha.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{m.created_at?.split("T")[0]}</span>
                </div>
                <span className="text-emerald-400 font-bold text-sm">+ Bs. {bs(m.monto)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="border-t border-emerald-500/30 pt-4 mt-4 flex items-center justify-between bg-black/60 p-3 rounded-xl text-xs">
          <div>Total Depósitos: <strong className="text-emerald-400 text-sm">Bs. {bs(total)}</strong></div>
          <Button onClick={onClose} className="bg-emerald-500 text-black font-black h-9 px-5 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerRetirosModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-retiros", playerId, fecha],
    queryFn: async () => {
      const { data } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      return (data ?? []).filter((m: any) => {
        const esRetiro = String(m.tipo || "").toLowerCase().includes("retiro");
        return esRetiro && m.created_at && m.created_at.startsWith(fecha);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Number(m.monto || 0), 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-rose-500 text-white font-mono shadow-[0_0_30px_rgba(244,63,94,0.3)]">
        <DialogHeader className="border-b border-rose-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-rose-400 flex items-center gap-2">
            <ArrowUpCircle className="h-5 w-5" /> Retiros — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-rose-400 animate-pulse">Cargando retiros...</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay retiros registrados en esta fecha.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{m.created_at?.split("T")[0]}</span>
                </div>
                <span className="text-rose-400 font-bold text-sm">- Bs. {bs(m.monto)}</span>
              </div>
            ))}
          </div>
        )}
        <div className="border-t border-rose-500/30 pt-4 mt-4 flex items-center justify-between bg-black/60 p-3 rounded-xl text-xs">
          <div>Total Retiros: <strong className="text-rose-400 text-sm">Bs. {bs(total)}</strong></div>
          <Button onClick={onClose} className="bg-rose-500 text-black font-black h-9 px-5 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerRematesModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-remates-movimientos", playerId, fecha],
    queryFn: async () => {
      const { data } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      return (data ?? []).filter((m: any) => {
        const tipoLower = String(m.tipo || "").toLowerCase();
        const descLower = String(m.descripcion || "").toLowerCase();
        const esRemate = tipoLower.includes("remate") || descLower.includes("remate");
        return esRemate && m.created_at && m.created_at.startsWith(fecha);
      });
    },
  });

  const lista = q.data ?? [];
  let totalRemates = 0;
  let totalPremios = 0;

  lista.forEach((m: any) => {
    const desc = String(m.descripcion || "").toLowerCase();
    const monto = Math.abs(Number(m.monto || 0));
    if (desc.includes("pago de remate") || desc.includes("ganador") || desc.includes("premio")) {
      totalPremios += monto;
    } else {
      totalRemates += monto;
    }
  });

  const resultado = totalPremios - totalRemates;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-orange-500 text-white font-mono shadow-[0_0_30px_rgba(249,115,22,0.3)]">
        <DialogHeader className="border-b border-orange-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-orange-400 flex items-center gap-2">
            <Flame className="h-5 w-5" /> Remates — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>

        {q.isLoading ? (
          <p className="py-12 text-center text-orange-400 animate-pulse">Consultando remates...</p>
        ) : lista.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay remates registrados en esta fecha.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const desc = String(m.descripcion || "").toLowerCase();
              const esPremio = desc.includes("pago de remate") || desc.includes("ganador") || desc.includes("premio");
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                    <span className={`block font-bold ${esPremio ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {esPremio ? "🏆 PREMIO / GANADOR" : "Adjudicado / Cierre"}
                    </span>
                  </div>
                  <span className={`font-bold text-sm ${esPremio ? "text-[#00ff66]" : "text-amber-400"}`}>
                    {esPremio ? "+" : "-"} Bs. {bs(Math.abs(Number(m.monto)))}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="border-t border-orange-500/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Remates: <strong className="text-amber-400">Bs. {bs(totalRemates)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremios)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-orange-500 hover:bg-orange-600 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerTablaFijaModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const reportQ = useQuery({
    queryKey: ["player-tabla-fija-modal", playerId, fecha],
    queryFn: async () => {
      const { data: racesData, error: racesErr } = await supabase.from("races").select("id, race_number, track, premio_tabla").eq("race_date", fecha);
      if (racesErr) throw racesErr;
      if (!racesData || racesData.length === 0) return [];
      const raceIds = racesData.map((r) => r.id);

      const { data: ticketsData, error: tErr } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, amount, multiplier, status, payout, code, created_at")
        .eq("player_id", playerId)
        .in("race_id", raceIds);

      if (tErr) throw tErr;
      if (!ticketsData || ticketsData.length === 0) return [];

      const { data: horsesData, error: hErr } = await supabase
        .from("horses")
        .select("id, number, name")
        .in("race_id", raceIds);

      if (hErr) throw hErr;
      const horsesMap = new Map((horsesData ?? []).map((h) => [h.id, h]));

      const carrerasMap = new Map();
      racesData.forEach((r) => {
        carrerasMap.set(r.id, {
          raceNumber: r.race_number,
          track: r.track,
          premioTabla: Number(r.premio_tabla ?? 1000),
          tickets: [],
        });
      });

      ticketsData.forEach((t: any) => {
        if (t.status === "cancelled" || t.status === "anulado") return;
        const carreraInfo = carrerasMap.get(t.race_id);
        if (carreraInfo) {
          const horse = horsesMap.get(t.horse_id);
          carreraInfo.tickets.push({
            ...t,
            horseNumber: horse?.number ?? "?",
            horseName: horse?.name ?? "Ejemplar",
          });
        }
      });

      return Array.from(carrerasMap.values()).filter((c: any) => c.tickets.length > 0);
    },
  });

  const carrerasReporte = reportQ.data ?? [];
  let totalJugado = 0;
  let totalPremios = 0;
  carrerasReporte.forEach((c: any) => {
    c.tickets.forEach((t: any) => {
      const cantTablas = Number(t.multiplier ?? 1);
      const pagoReal = Number(t.payout ?? 0);
      const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
      const estUpper = String(t.status || "").toUpperCase();
      const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

      totalJugado += Number(t.amount || 0);
      if (esGanador) totalPremios += pagoMostrar;
    });
  });
  const resultado = totalPremios - totalJugado;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Ticket className="h-5 w-5" /> Jugadas Tabla Fija — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Consultando tickets de tabla fija...</p>
        ) : carrerasReporte.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay jugadas de tabla fija en esta fecha.</p>
        ) : (
          <div className="space-y-3 mt-3">
            {carrerasReporte.map((c: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 space-y-2 text-xs">
                <span className="font-bold text-amber-400 uppercase">🏁 {c.raceNumber}ª Carrera ({c.track})</span>
                {c.tickets.map((t: any, tIdx: number) => {
                  const cantTablas = Number(t.multiplier ?? 1);
                  const pagoReal = Number(t.payout ?? 0);
                  const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
                  const estUpper = String(t.status || "").toUpperCase();
                  const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

                  return (
                    <div key={tIdx} className="flex justify-between items-center bg-zinc-950 p-2 rounded border border-zinc-900">
                      <div>
                        <span className="font-bold text-white">Caballo #${t.horseNumber} {t.horseName} ({cantTablas} Tabla/s)</span>
                        <span className={`block font-bold ${esGanador ? "text-[#00ff66]" : "text-amber-300"}`}>
                          {esGanador ? "🏆 GANADOR" : "Pendiente"}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-amber-400 block">Apostado: Bs. {bs(t.amount)}</span>
                        <span className="text-[#00ff66] font-bold">Premio: Bs. {bs(pagoMostrar)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-[#00ff66]/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Apostado: <strong className="text-amber-400">Bs. {bs(totalJugado)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremios)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerWinModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const reportQ = useQuery({
    queryKey: ["player-win-modal", playerId, fecha],
    queryFn: async () => {
      const { data, error } = await supabase.from("apuestas_win").select("*").eq("user_id", playerId).eq("fecha", fecha);
      if (error) throw error;
      return (data ?? []).filter((t) => t.status !== "cancelled");
    },
  });

  const apuestasList = reportQ.data ?? [];
  let totalJugado = 0;
  let totalPremios = 0;
  apuestasList.forEach((t: any) => {
    totalJugado += Number(t.monto || 0);
    if (t.status === "ganador" || t.status === "won") {
      totalPremios += Number(t.monto_pagar || 0);
    }
  });
  const resultado = totalPremios - totalJugado;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-cyan-400 text-white font-mono shadow-[0_0_30px_rgba(34,211,238,0.3)]">
        <DialogHeader className="border-b border-cyan-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-cyan-300 flex items-center gap-2">
            <Tv className="h-5 w-5" /> Jugadas Win — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-cyan-300 animate-pulse">Consultando apuestas Win...</p>
        ) : apuestasList.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay apuestas Win en esta fecha.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {apuestasList.map((t: any, idx: number) => {
              const esGanador = t.status === "ganador" || t.status === "won";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">Ticket #{t.nroticket || "N/D"} · {t.carrera}ª Carrera (Ejemplar #${t.nroejem})</span>
                    <span className={`block font-bold uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {esGanador ? "🏆 GANADOR" : t.status || "Pendiente"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-amber-400 block">Monto: Bs. {bs(t.monto)}</span>
                    <span className="text-[#00ff66] font-bold">Premio: Bs. {bs(t.monto_pagar)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="border-t border-cyan-500/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Jugado: <strong className="text-amber-400">Bs. {bs(totalJugado)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremios)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-cyan-400 hover:bg-cyan-500 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// MODAL DE AUDITORÍA GENERAL (EL DEL OJO) CON LAS 6 TARJETAS IGUALES A LA IMAGEN
// ---------------------------------------------------------------------------
function ResumenAuditoriaModal({ fecha, datos, onClose, onOpenCategoryModal }: { fecha: string; datos: any; onClose: () => void; onOpenCategoryModal: (tipo: string) => void }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Wallet className="h-5 w-5" /> Resumen de Cuenta — {datos.nombre} ({fecha})
          </DialogTitle>
        </DialogHeader>

        {/* 6 TARJETAS EXACTAS IGUALES A LA IMAGEN DE REFERENCIA */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 py-2">
          
          {/* 1. DEPÓSITOS */}
          <div 
            onClick={() => onOpenCategoryModal("depositos")}
            className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-emerald-400 transition-all"
          >
            <div className="flex items-center justify-between text-emerald-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Depósitos</span>
              <ArrowDownCircle className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-emerald-300 truncate">
              Bs. {bs(datos.depositos)}
            </span>
          </div>

          {/* 2. RETIROS */}
          <div 
            onClick={() => onOpenCategoryModal("retiros")}
            className="rounded-2xl border-2 border-rose-500/60 bg-rose-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-rose-400 transition-all"
          >
            <div className="flex items-center justify-between text-rose-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Retiros</span>
              <ArrowUpCircle className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-rose-300 truncate">
              Bs. {bs(datos.retiros)}
            </span>
          </div>

          {/* 3. JUGADAS */}
          <div 
            onClick={() => onOpenCategoryModal("tabla_fija")}
            className="rounded-2xl border-2 border-amber-500/60 bg-amber-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-amber-400 transition-all"
          >
            <div className="flex items-center justify-between text-amber-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Jugadas</span>
              <Ticket className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-amber-300 truncate">
              Bs. {bs(datos.totalJugadas)}
            </span>
          </div>

          {/* 4. GANADAS */}
          <div 
            onClick={() => onOpenCategoryModal("tabla_fija")}
            className="rounded-2xl border-2 border-[#00ff66]/80 bg-[#00ff66]/10 p-3.5 flex flex-col justify-between cursor-pointer hover:border-[#00ff66] transition-all"
          >
            <div className="flex items-center justify-between text-[#00ff66] mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Ganadas</span>
              <Trophy className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-[#00ff66] truncate">
              Bs. {bs(datos.totalGanadas)}
            </span>
          </div>

          {/* 5. PÉRDIDAS */}
          <div className="rounded-2xl border-2 border-orange-500/60 bg-orange-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-orange-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Pérdidas</span>
              <TrendingDown className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-orange-300 truncate">
              Bs. {bs(datos.totalJugadas > datos.totalGanadas ? datos.totalJugadas - datos.totalGanadas : 0)}
            </span>
          </div>

          {/* 6. MOVIMIENTO NETO */}
          <div className="rounded-2xl border-2 border-cyan-400 bg-cyan-950/30 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-cyan-300 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Movimiento Neto</span>
              <Wallet className="h-5 w-5" />
            </div>
            <span className="text-base font-black font-mono text-cyan-200 truncate">
              Bs. {bs(datos.netoGlobal)}
            </span>
          </div>

        </div>

        {/* DESGLOSE ADICIONAL */}
        <div className="space-y-3 pt-2 text-xs">
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-2">
            <span className="font-bold text-slate-300 uppercase block mb-1">📊 Desglose por Modalidad:</span>
            
            <div 
              onClick={() => onOpenCategoryModal("remates")} 
              className="flex justify-between items-center border-b border-zinc-900 pb-1.5 cursor-pointer hover:bg-orange-950/20 p-1 rounded transition-colors"
            >
              <span className="text-orange-400 font-bold">🟠 Remates:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.rematesJugados)} | Ganados: Bs. {bs(datos.rematesGanados)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.rematesGanados - datos.rematesJugados)})</span></span>
            </div>

            <div 
              onClick={() => onOpenCategoryModal("tabla_fija")}
              className="flex justify-between items-center border-b border-zinc-900 pb-1.5 cursor-pointer hover:bg-emerald-950/20 p-1 rounded transition-colors"
            >
              <span className="text-[#00ff66] font-bold">🟢 Tabla Fija:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.tfJugado)} | Ganados: Bs. {bs(datos.tfGanado)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.tfGanado - datos.tfJugado)})</span></span>
            </div>

            <div 
              onClick={() => onOpenCategoryModal("win")}
              className="flex justify-between items-center cursor-pointer hover:bg-cyan-950/20 p-1 rounded transition-colors"
            >
              <span className="text-cyan-400 font-bold">📺 Win / Place / Show:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.winJugado)} | Ganados: Bs. {bs(datos.winGanado)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.winGanado - datos.winJugado)})</span></span>
            </div>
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
  const [categoriaActiva, setCategoriaActiva] = useState<string>("todos");
  const [jugadorSeleccionadoOjo, setJugadorSeleccionadoOjo] = useState<any | null>(null);
  const [modalCategoriaActiva, setModalCategoriaActiva] = useState<{ tipo: string; jugador: any } | null>(null);

  const profilesQ = useQuery({
    queryKey: ["banquero-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email, balance");
      if (error) throw error;
      return data ?? [];
    },
  });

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

      let valorMostrado = netoGlobal;
      if (categoriaActiva === "depositos") valorMostrado = depositos;
      else if (categoriaActiva === "retiros") valorMostrado = retiros;
      else if (categoriaActiva === "remates") valorMostrado = rematesGanados - rematesJugados;
      else if (categoriaActiva === "tabla_fija") valorMostrado = tfGanado - tfJugado;
      else if (categoriaActiva === "win") valorMostrado = winGanado - winJugado;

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
        neto: valorMostrado,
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

        {/* SELECTOR DE FECHA */}
        <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-3 flex items-center justify-between gap-3">
          <Label className="text-xs font-bold text-[#00ff66] uppercase">Fecha de Consulta:</Label>
          <Input
            type="date"
            value={fechaConsulta}
            onChange={(e) => setFechaConsulta(e.target.value)}
            className="h-10 max-w-xs bg-black border-[#00ff66]/60 text-white font-bold text-xs"
          />
        </div>

        {/* BOTONES DE FILTRO POR MODALIDAD */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-black text-slate-400 flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-[#00ff66]" /> Filtrar Listado y Resumen por Categoría:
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

        {/* LISTADO DE TARJETAS DE JUGADORES */}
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
                <div className="text-right cursor-pointer" onClick={() => {
                  if (categoriaActiva === "remates") setModalCategoriaActiva({ tipo: "remates", jugador: j });
                  else if (categoriaActiva === "tabla_fija") setModalCategoriaActiva({ tipo: "tabla_fija", jugador: j });
                  else if (categoriaActiva === "win") setModalCategoriaActiva({ tipo: "win", jugador: j });
                  else if (categoriaActiva === "depositos") setModalCategoriaActiva({ tipo: "depositos", jugador: j });
                  else if (categoriaActiva === "retiros") setModalCategoriaActiva({ tipo: "retiros", jugador: j });
                  else setJugadorSeleccionadoOjo(j);
                }}>
                  <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">
                    {categoriaActiva === "todos" ? "Movimiento Neto:" : `${categoriaActiva.toUpperCase()}:`}
                  </span>
                  <span className={`text-sm sm:text-base font-black font-mono hover:underline ${j.neto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                    {j.neto >= 0 ? "+" : ""}Bs. {bs(j.neto)}
                  </span>
                </div>

                {/* Botón de Ojo para auditoría completa */}
                <Button
                  onClick={() => setJugadorSeleccionadoOjo(j)}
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

      {/* MODAL DEL OJO (AUDITORÍA GENERAL CON 6 TARJETAS EXACTAS) */}
      {jugadorSeleccionadoOjo && (
        <ResumenAuditoriaModal
          fecha={fechaConsulta}
          datos={jugadorSeleccionadoOjo}
          onClose={() => setJugadorSeleccionadoOjo(null)}
          onOpenCategoryModal={(tipo) => {
            setJugadorSeleccionadoOjo(null);
            setModalCategoriaActiva({ tipo, jugador: jugadorSeleccionadoOjo });
          }}
        />
      )}

      {/* MODALES DE CATEGORÍA AL CLICKEAR EN LOS FILTROS O EN LAS TARJETAS */}
      {modalCategoriaActiva?.tipo === "depositos" && (
        <PlayerDepositosModal playerId={modalCategoriaActiva.jugador.id} playerName={modalCategoriaActiva.jugador.nombre} fecha={fechaConsulta} onClose={() => setModalCategoriaActiva(null)} />
      )}
      {modalCategoriaActiva?.tipo === "retiros" && (
        <PlayerRetirosModal playerId={modalCategoriaActiva.jugador.id} playerName={modalCategoriaActiva.jugador.nombre} fecha={fechaConsulta} onClose={() => setModalCategoriaActiva(null)} />
      )}
      {modalCategoriaActiva?.tipo === "remates" && (
        <PlayerRematesModal playerId={modalCategoriaActiva.jugador.id} playerName={modalCategoriaActiva.jugador.nombre} fecha={fechaConsulta} onClose={() => setModalCategoriaActiva(null)} />
      )}
      {modalCategoriaActiva?.tipo === "tabla_fija" && (
        <PlayerTablaFijaModal playerId={modalCategoriaActiva.jugador.id} playerName={modalCategoriaActiva.jugador.nombre} fecha={fechaConsulta} onClose={() => setModalCategoriaActiva(null)} />
      )}
      {modalCategoriaActiva?.tipo === "win" && (
        <PlayerWinModal playerId={modalCategoriaActiva.jugador.id} playerName={modalCategoriaActiva.jugador.nombre} fecha={fechaConsulta} onClose={() => setModalCategoriaActiva(null)} />
      )}
    </main>
  );
}
