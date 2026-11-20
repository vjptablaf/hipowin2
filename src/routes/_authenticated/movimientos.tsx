/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Send, ArrowDownCircle, ArrowUpCircle, Ticket, FileSpreadsheet, Wallet, Trophy, TrendingDown, Flame, Tv, Layers, MessageCircle, Filter, X, ShieldAlert, ShieldCheck, Eye, SlidersHorizontal, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type MovimientoRow = {
  id: string;
  player_id: string;
  banquero_id?: string;
  tipo: string;
  sub_tipo?: string;
  monto: number;
  descripcion: string;
  estado: string;
  referencia_id?: string;
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/movimientos")({
  head: () => ({
    meta: [
      { title: "Movimientos — Tabla Fija" },
      { name: "description", content: "Historial financiero de jugadas, premios y reembolsos de Softhípico." },
      { property: "og:title", content: "Movimientos — Tabla Fija" },
      { property: "og:description", content: "Detalle de movimientos y saldo de Softhípico." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MovimientosPage,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function isoDateFromCaracas(rawDate: string | null | undefined): string {
  if (!rawDate) return "";
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Caracas",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(parsed);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }
  return str.includes("T") ? str.split("T")[0] : str.slice(0, 10);
}

function fechaEnRango(fechaStr: string | null | undefined, desde: string, hasta: string): boolean {
  if (!fechaStr) return false;
  const f = isoDateFromCaracas(fechaStr);
  if (desde && f < desde) return false;
  if (hasta && f > hasta) return false;
  return true;
}

function etiquetaRango(desde: string, hasta: string): string {
  if (desde === hasta) return desde;
  return `${desde} al ${hasta}`;
}

function esAjusteMovimiento(m: any): boolean {
  const subTipo = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  return subTipo === "ajuste" || desc.startsWith("ajuste ");
}

function esEstadoAprobado(m: any): boolean {
  return String(m?.estado || "").toLowerCase().trim() === "approved";
}

function esDepositoMovimiento(m: any): boolean {
  const tipo = String(m?.tipo || "").toLowerCase();
  const subTipo = String(m?.sub_tipo || "").toLowerCase();
  return subTipo === "deposito" || tipo.includes("deposito");
}

function esRetiroMovimiento(m: any): boolean {
  const tipo = String(m?.tipo || "").toLowerCase();
  const subTipo = String(m?.sub_tipo || "").toLowerCase();
  return subTipo === "retiro" || tipo.includes("retiro");
}

function esDupletaMovimiento(m: any): boolean {
  const tipoLower = String(m?.tipo || "").toLowerCase();
  const subTipoLower = String(m?.sub_tipo || "").toLowerCase();
  const descLower = String(m?.descripcion || "").toLowerCase();
  return tipoLower.includes("dupleta") || subTipoLower.includes("dupleta") || descLower.includes("dupleta");
}

function claseMovimiento(m: any): string {
  const tipo = String(m.tipo || "").toLowerCase();
  const sub = String(m.sub_tipo || "").toLowerCase();
  const desc = String(m.descripcion || "").toLowerCase();
  if (esAjusteMovimiento(m)) return "ajuste";
  // Reembolso tiene prioridad: no es depósito, jugada ni premio.
  if ([tipo, sub, desc].some(v => v.includes("reembolso"))) return "reembolso";
  if (esDepositoMovimiento(m)) return "deposito";
  if (esRetiroMovimiento(m)) return "retiro";
  const estado = String(m.estado || "").toLowerCase().trim();
  if (Number(m.monto) < 0 || ((tipo === "remate" || tipo === "jugada" || sub === "dupleta") && !["won", "ganador", "ganado"].includes(estado) && !tipo.includes("premio") && !sub.includes("premio") && !/premio|pago de remate/.test(desc))) return "jugada";
  if (tipo.includes("premio") || sub.includes("premio") || desc.includes("premio") || desc.includes("pago de remate") || desc.includes("ganador") || (["won", "ganador", "ganado"].includes(estado) && Number(m.monto) > 0)) return "premio";
  return "jugada";
}
function movimientosUnicos(rows: any[]) {
  const ids = new Set<string>();
  return rows.filter(m => { if (!m.id) return true; if (ids.has(m.id)) return false; ids.add(m.id); return true; });
}
function claveJugada(m: any) {
  const desc = String(m.descripcion || "").toLowerCase();
  const dupleta = desc.match(/c\d+\s*\(#\d+\)\s*x\s*c\d+\s*\(#\d+\)\s*\[[^\]]+\]/);
  return dupleta ? `${m.player_id}|${dupleta[0].replace(/\s+/g, "")}` : "";
}
function resumirModalidad(rows: any[]) {
  const lista = movimientosUnicos(rows).filter(m => !esAjusteMovimiento(m));
  const totals = { jugadas: 0, ganadas: 0, reembolsos: 0, perdidas: 0 };
  const valido = (m: any) => !["rejected", "rechazado", "cancelled", "cancelado"].includes(String(m.estado || "").toLowerCase());
  const reembolsos = lista.filter(m => claseMovimiento(m) === "reembolso" && valido(m));
  for (const m of lista) {
    if (!valido(m)) continue;
    const clase = claseMovimiento(m);
    const monto = Math.abs(Number(m.monto || 0));
    if (clase === "reembolso") totals.reembolsos += monto;
    else if (clase === "premio") totals.ganadas += monto;
    else if (clase === "jugada") {
      totals.jugadas += monto;
      // Solo estados de pérdida explícitos; la ausencia de premios no es una pérdida.
      if (["lost", "perdedor", "perdido", "perdida"].includes(String(m.estado || "").toLowerCase())) {
        const refund = reembolsos.filter(r => (r.referencia_id && (r.referencia_id === m.id || (m.referencia_id && r.referencia_id === m.referencia_id))) || (claveJugada(m) && claveJugada(r) === claveJugada(m))).reduce((n, r) => n + Math.abs(Number(r.monto || 0)), 0);
        totals.perdidas += Math.max(0, monto - refund);
      }
    }
  }
  return totals;
}
function resumenCuenta(rows: any[], tf: any, w: any) {
  const lista = movimientosUnicos(rows);
  const rem = resumirModalidad(lista.filter(m => !esDupletaMovimiento(m) && /remate/i.test(`${m.tipo} ${m.descripcion}`)));
  const dup = resumirModalidad(lista.filter(esDupletaMovimiento));
  const depositos = lista.filter(m => !esAjusteMovimiento(m) && esEstadoAprobado(m) && claseMovimiento(m) === "deposito").reduce((n,m) => n + Math.abs(Number(m.monto || 0)),0);
  const retiros = lista.filter(m => !esAjusteMovimiento(m) && esEstadoAprobado(m) && claseMovimiento(m) === "retiro").reduce((n,m) => n + Math.abs(Number(m.monto || 0)),0);
  const ajustes = lista.filter(esAjusteMovimiento).reduce((n,m) => { const val=Number(m.monto || 0); return n + (val < 0 || /retiro|debito/i.test(m.tipo) ? -Math.abs(val) : Math.abs(val)); },0);
  const jugadas = rem.jugadas + dup.jugadas + Number(tf.totalApostado || 0) + Number(w.totalJugado || 0);
  const ganadas = rem.ganadas + dup.ganadas + Number(tf.totalPremios || 0) + Number(w.totalPremios || 0);
  const reembolsos = resumirModalidad(lista).reembolsos;
  const perdidas = rem.perdidas + dup.perdidas + Number(tf.totalPerdidas || 0) + Number(w.totalPerdidas || 0);
  return { rem, dup, depositos, retiros, ajustes, jugadas, ganadas, reembolsos, perdidas, neto: depositos + ganadas + reembolsos - retiros - jugadas + ajustes };
}

// ---------------------------------------------------------------------------
// MODALES AUXILIARES
// ---------------------------------------------------------------------------
function PlayerDepositosModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-depositos", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      const { data } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      return (data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        if (!esEstadoAprobado(m)) return false;
        return esDepositoMovimiento(m) && fechaEnRango(m.created_at, fechaDesde, fechaHasta);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-emerald-500 text-white font-mono shadow-[0_0_30px_rgba(16,185,129,0.3)]">
        <DialogHeader className="border-b border-emerald-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-emerald-400 flex items-center gap-2">
            <ArrowDownCircle className="h-5 w-5" /> Depósitos — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-emerald-400 animate-pulse">Cargando depósitos...</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay depósitos registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <span className="font-bold text-white break-words">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{m.created_at?.split("T")[0]}</span>
                </div>
                <span className="text-emerald-400 font-bold text-sm">+ Bs. {bs(Math.abs(Number(m.monto || 0)))}</span>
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

function PlayerRetirosModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-retiros", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      const { data } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      return (data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        if (!esEstadoAprobado(m)) return false;
        return esRetiroMovimiento(m) && fechaEnRango(m.created_at, fechaDesde, fechaHasta);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-rose-500 text-white font-mono shadow-[0_0_30px_rgba(244,63,94,0.3)]">
        <DialogHeader className="border-b border-rose-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-rose-400 flex items-center gap-2">
            <ArrowUpCircle className="h-5 w-5" /> Retiros — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-rose-400 animate-pulse">Cargando retiros...</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay retiros registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <span className="font-bold text-white break-words">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{m.created_at?.split("T")[0]}</span>
                </div>
                <span className="text-rose-400 font-bold text-sm">- Bs. {bs(Math.abs(Number(m.monto || 0)))}</span>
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

function PlayerRematesModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-remates-movimientos", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      const { data, error } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      
      if (error) {
        throw error;
      }

      const filtrados = (data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        const tipoLower = String(m.tipo || "").toLowerCase();
        const descLower = String(m.descripcion || "").toLowerCase();
        const esRemate = tipoLower.includes("remate") || descLower.includes("remate");
        return esRemate && fechaEnRango(m.created_at, fechaDesde, fechaHasta);
      });

      return movimientosUnicos(filtrados);
    },
  });

  const lista = q.data ?? [];
  const calculo = resumirModalidad(lista);
  const totalRemates = calculo.jugadas;
  const totalPremios = calculo.ganadas;
  const totalReembolsos = calculo.reembolsos;
  const resultado = totalPremios + totalReembolsos - totalRemates;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-orange-500 text-white font-mono shadow-[0_0_30px_rgba(249,115,22,0.3)]">
        <DialogHeader className="border-b border-orange-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-orange-400 flex items-center gap-2">
            <Flame className="h-5 w-5" /> Mis Remates — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {q.isLoading ? (
          <p className="py-12 text-center text-orange-400 animate-pulse">Consultando remates...</p>
        ) : lista.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No tienes remates registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const clase = claseMovimiento(m);
              const esPremio = clase === "premio";
              const esReembolso = clase === "reembolso";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white break-words">{m.descripcion || m.tipo}</span>
                    <span className={`block font-bold ${esPremio ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {esReembolso ? "REEMBOLSO" : esPremio ? "🏆 PREMIO / GANADOR" : "Adjudicado / Cierre"} · {m.created_at?.split("T")[0]}
                    </span>
                  </div>
                  <span className={`font-bold text-sm ${esPremio ? "text-[#00ff66]" : "text-amber-400"}`}>
                    {esPremio || esReembolso ? "+" : "-"} Bs. {bs(Math.abs(Number(m.monto)))}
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
            <div>Total Reembolsos: <strong>Bs. {bs(totalReembolsos)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-orange-500 hover:bg-orange-600 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerDupletaModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-dupleta-movimientos", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      const { data, error } = await supabase.from("movimientos").select("*").eq("player_id", playerId).order("created_at", { ascending: false });
      if (error) throw error;
      return movimientosUnicos(data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        return esDupletaMovimiento(m) && fechaEnRango(m.created_at, fechaDesde, fechaHasta);
      });
    },
  });

  const lista = q.data ?? [];
  const calculo = resumirModalidad(lista);
  const totalJugado = calculo.jugadas;
  const totalPremios = calculo.ganadas;
  const totalReembolsos = calculo.reembolsos;
  const resultado = totalPremios + totalReembolsos - totalJugado;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-purple-400 text-white font-mono shadow-[0_0_30px_rgba(192,132,252,0.3)]">
        <DialogHeader className="border-b border-purple-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-purple-300 flex items-center gap-2">
            <Layers className="h-5 w-5" /> Mis Dupletas — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {q.isLoading ? (
          <p className="py-12 text-center text-purple-300 animate-pulse">Consultando dupletas...</p>
        ) : lista.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No tienes movimientos de dupleta registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const clase = claseMovimiento(m);
              const esPremio = clase === "premio";
              const esReembolso = clase === "reembolso";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white break-words">{m.descripcion || m.tipo}</span>
                    <span className={`block font-bold ${esPremio ? "text-[#00ff66]" : "text-purple-300"}`}>
                      {esReembolso ? "REEMBOLSO" : esPremio ? "🏆 PREMIO / GANADOR" : "Jugada Dupleta"} · {m.created_at?.split("T")[0]}
                    </span>
                  </div>
                  <span className={`font-bold text-sm ${esPremio ? "text-[#00ff66]" : "text-purple-300"}`}>
                    {esPremio || esReembolso ? "+" : "-"} Bs. {bs(Math.abs(Number(m.monto)))}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="border-t border-purple-500/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Dupletas: <strong className="text-purple-300">Bs. {bs(totalJugado)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremios)}</strong></div>
            <div>Total Reembolsos: <strong>Bs. {bs(totalReembolsos)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-purple-400 hover:bg-purple-500 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerTablaFijaModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const reportQ = useQuery({
    queryKey: ["player-tabla-fija-modal", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      let racesQuery = supabase.from("races").select("id, race_number, track, premio_tabla, race_date");
      if (fechaDesde) racesQuery = racesQuery.gte("race_date", fechaDesde);
      if (fechaHasta) racesQuery = racesQuery.lte("race_date", fechaHasta);

      const { data: racesData, error: racesErr } = await racesQuery;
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
          raceDate: r.race_date,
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
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Ticket className="h-5 w-5" /> Mis Jugadas Tabla Fija — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Consultando tickets de tabla fija...</p>
        ) : carrerasReporte.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No tienes jugadas de tabla fija registradas en este rango de fechas.</p>
        ) : (
          <div className="space-y-3 mt-3">
            {carrerasReporte.map((c: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 space-y-2 text-xs">
                <span className="font-bold text-amber-400 uppercase">🏁 {c.raceNumber}ª Carrera ({c.track}) · {c.raceDate}</span>
                {c.tickets.map((t: any, tIdx: number) => {
                  const cantTablas = Number(t.multiplier ?? 1);
                  const pagoReal = Number(t.payout ?? 0);
                  const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
                  const estUpper = String(t.status || "").toUpperCase();
                  const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

                  return (
                    <div key={tIdx} className="flex justify-between items-center bg-zinc-950 p-2 rounded border border-zinc-900">
                      <div>
                        <span className="font-bold text-white">Caballo #{t.horseNumber} {t.horseName} ({cantTablas} Tabla/s)</span>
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

function PlayerWinModal({ playerId, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const reportQ = useQuery({
    queryKey: ["player-win-modal", playerId, fechaDesde, fechaHasta],
    queryFn: async () => {
      let q = supabase.from("apuestas_win").select("*").eq("user_id", playerId);
      if (fechaDesde) q = q.gte("fecha", fechaDesde);
      if (fechaHasta) q = q.lte("fecha", fechaHasta);
      const { data, error } = await q;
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
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-cyan-400 text-white font-mono shadow-[0_0_30px_rgba(34,211,238,0.3)]">
        <DialogHeader className="border-b border-cyan-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-cyan-300 flex items-center gap-2">
            <Tv className="h-5 w-5" /> Mis Jugadas Win — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-cyan-300 animate-pulse">Consultando apuestas Win...</p>
        ) : apuestasList.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No tienes apuestas Win registradas en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {apuestasList.map((t: any, idx: number) => {
              const esGanador = t.status === "ganador" || t.status === "won";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <span className="font-bold text-white">Ticket #{t.nroticket || "N/D"} · {t.carrera}ª Carrera (Ejemplar #{t.nroejem})</span>
                    <span className={`block font-bold uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {esGanador ? "🏆 GANADOR" : t.status || "Pendiente"} · {t.fecha}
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
// MODAL DE DETALLE / AUDITORÍA FINANCIERA (EL RESUMEN DEL RANGO)
// ---------------------------------------------------------------------------
function ResumenAuditoriaModal({ fechaDesde, fechaHasta, datos, onClose }: { fechaDesde: string; fechaHasta: string; datos: any; onClose: () => void }) {
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Wallet className="h-5 w-5" /> Resumen Financiero ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          {/* Saldo Disponible en Cartera (Real-Time) */}
          <div className="bg-amber-500/15 p-3.5 rounded-xl border-2 border-amber-400 flex justify-between items-center shadow-[0_0_15px_rgba(245,158,11,0.2)]">
            <span className="font-black text-amber-300 uppercase flex items-center gap-1.5">
              <Wallet className="h-4 w-4 text-amber-400" /> Saldo Actual Disponible:
            </span>
            <strong className="text-base sm:text-lg font-black text-amber-400">
              Bs. {bs(datos.saldoActual)}
            </strong>
          </div>

          {/* Depósitos y Retiros */}
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-1">
            <span className="font-bold text-slate-300 uppercase block mb-1">📥 Depósitos y Retiros del Período:</span>
            <div className="flex justify-between"><span>Depósitos:</span> <strong className="text-emerald-400">Bs. {bs(datos.depositos)}</strong></div>
            <div className="flex justify-between"><span>Retiros:</span> <strong className="text-rose-400">Bs. {bs(datos.retiros)}</strong></div>
          </div>

          {/* Desglose por Modalidad */}
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-2">
            <span className="font-bold text-slate-300 uppercase block mb-1">📊 Desglose por Modalidad:</span>
            
            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-orange-400 font-bold">🟠 Remates:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.rematesJugados)} | Ganados: Bs. {bs(datos.rematesGanados)} | Reembolsos: Bs. {bs(datos.rematesReembolsos)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.rematesGanados + datos.rematesReembolsos - datos.rematesJugados)})</span></span>
            </div>

            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-purple-300 font-bold">🟣 Dupleta:</span>
              <span className="text-right">Jugados: Bs. {bs(datos.dupletaJugada)} | Ganados: Bs. {bs(datos.dupletaGanada)} | Reembolsos: Bs. {bs(datos.dupletaReembolsos)} <span className="block font-bold text-[#00ff66]">(Neta: +Bs. {bs(datos.dupletaGanada + datos.dupletaReembolsos - datos.dupletaJugada)})</span></span>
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
            <span className="font-bold text-slate-300 uppercase block mb-1">💼 Totales Consolidados del Período:</span>
            <div className="flex justify-between"><span>Total Jugado (Inversión):</span> <strong className="text-amber-400">Bs. {bs(datos.totalJugadas)}</strong></div>
            <div className="flex justify-between"><span>Total Ganado (Premios):</span> <strong className="text-[#00ff66]">Bs. {bs(datos.totalGanadas)}</strong></div>
            <div className="flex justify-between"><span>Total Reembolsos:</span> <strong>Bs. {bs(datos.totalReembolsos)}</strong></div>
          </div>

          {/* Movimiento Neto */}
          <div className="bg-[#00ff66]/10 p-3 rounded-xl border border-[#00ff66]/40 flex justify-between items-center">
            <span className="font-bold text-white uppercase">Movimiento Neto del Período:</span>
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
function MovimientosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  const [filtroTipo, setFiltroTipo] = useState<string>("todos");
  const [filtroDesde, setFiltroDesde] = useState("");
  const [filtroHasta, setFiltroHasta] = useState("");

  const [categoriaActiva, setCategoriaActiva] = useState<string>("remates");

  const [showRemateModal, setShowRemateModal] = useState(false);
  const [showDupletaModal, setShowDupletaModal] = useState(false);
  const [showTablaFijaModal, setShowTablaFijaModal] = useState(false);
  const [showWinModal, setShowWinModal] = useState(false);
  const [showDepositosModal, setShowDepositosModal] = useState(false);
  const [showRetirosModal, setShowRetirosModal] = useState(false);
  const [showAuditoriaModal, setShowAuditoriaModal] = useState(false);

  const initialCreatedIso = isoDateFromCaracas(session?.profile?.created_at);
  const [fechaDesde, setFechaDesde] = useState(() => initialCreatedIso || todayISO());
  const [fechaHasta, setFechaHasta] = useState(todayISO);
  const [desdeInicializado, setDesdeInicializado] = useState(() => Boolean(initialCreatedIso));

  const userId = session?.userId || session?.profile?.id;
  const nombreJugador = session?.profile?.display_name || session?.profile?.email || session?.email || "JUGADOR";

  // 🌟 CONSULTA EN TIEMPO REAL DEL SALDO ACTUAL Y created_at DEL JUGADOR DESDE 'profiles'
  const perfilSaldoQ = useQuery({
    queryKey: ["movimientos-saldo-real-jugador", userId],
    enabled: !!userId,
    refetchInterval: 8000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("balance, created_at")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        console.error("Error consultando saldo real del jugador:", error);
        return {
          balance: Number(session?.profile?.balance || 0),
          createdAt: (session?.profile?.created_at as string | null) ?? null,
        };
      }
      return {
        balance: Number(data?.balance ?? session?.profile?.balance ?? 0),
        createdAt: (data?.created_at as string | null) ?? (session?.profile?.created_at as string | null) ?? null,
      };
    },
  });

  useEffect(() => {
    const rawCreated = perfilSaldoQ.data?.createdAt || session?.profile?.created_at;
    if (!desdeInicializado && rawCreated) {
      const isoDia = isoDateFromCaracas(rawCreated);
      if (/^\d{4}-\d{2}-\d{2}$/.test(isoDia)) {
        setFechaDesde(isoDia);
        if (fechaHasta && isoDia > fechaHasta) {
          setFechaHasta(todayISO());
        }
      }
      setDesdeInicializado(true);
    }
  }, [perfilSaldoQ.data?.createdAt, session?.profile?.created_at, desdeInicializado, fechaHasta]);

  const saldoCartera =
    perfilSaldoQ.data?.balance !== undefined
      ? perfilSaldoQ.data.balance
      : Number(session?.profile?.balance || 0);

  const movimientosQ = useQuery({
    queryKey: ["movimientos-tabla", userId, fechaDesde, fechaHasta],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Error al cargar movimientos:", error);
        return [];
      }
      return (data ?? []).filter((m: any) => fechaEnRango(m.created_at, fechaDesde, fechaHasta)) as MovimientoRow[];
    },
  });

  const tablaFijaQ = useQuery({
    queryKey: ["resumen-tablafija-card", userId, fechaDesde, fechaHasta],
    enabled: !!userId,
    queryFn: async () => {
      let racesQuery = supabase.from("races").select("id, premio_tabla, race_date");
      if (fechaDesde) racesQuery = racesQuery.gte("race_date", fechaDesde);
      if (fechaHasta) racesQuery = racesQuery.lte("race_date", fechaHasta);

      const { data: racesData } = await racesQuery;
      if (!racesData || racesData.length === 0) return { totalApostado: 0, totalPremios: 0 };
      const raceIds = racesData.map((r) => r.id);
      const premioTablaMap = new Map(racesData.map((r) => [r.id, Number(r.premio_tabla ?? 1000)]));

      const { data: ticketsData } = await supabase
        .from("tickets")
        .select("id, race_id, amount, multiplier, status, payout")
        .eq("player_id", userId)
        .in("race_id", raceIds);

      if (!ticketsData || ticketsData.length === 0) return { totalApostado: 0, totalPremios: 0 };

      let totalApostado = 0;
      let totalPremios = 0;
      let totalPerdidas = 0;
      ticketsData.forEach((t: any) => {
        if (t.status === "cancelled" || t.status === "anulado") return;
        const cantTablas = Number(t.multiplier ?? 1);
        const premioBase = premioTablaMap.get(t.race_id) ?? 1000;
        const pagoReal = Number(t.payout ?? 0);
        const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * premioBase;
        const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(String(t.status || "").toUpperCase());

        totalApostado += Number(t.amount || 0);
        if (["lost", "perdedor", "perdido"].includes(String(t.status || "").toLowerCase())) totalPerdidas += Number(t.amount || 0);
        if (esGanador) totalPremios += pagoMostrar;
      });
      return { totalApostado, totalPremios, totalPerdidas };
    },
  });

  const winQ = useQuery({
    queryKey: ["resumen-win-card", userId, fechaDesde, fechaHasta],
    enabled: !!userId,
    queryFn: async () => {
      let q = supabase.from("apuestas_win").select("*").eq("user_id", userId);
      if (fechaDesde) q = q.gte("fecha", fechaDesde);
      if (fechaHasta) q = q.lte("fecha", fechaHasta);

      const { data } = await q;
      if (!data || data.length === 0) return { totalJugado: 0, totalPremios: 0 };

      let totalJugado = 0;
      let totalPremios = 0;
      let totalPerdidas = 0;
      data.forEach((t: any) => {
        if (t.status === "cancelled") return;
        totalJugado += Number(t.monto || 0);
        if (["lost", "perdedor", "perdido"].includes(String(t.status || "").toLowerCase())) totalPerdidas += Number(t.monto || 0);
        if (t.status === "ganador" || t.status === "won") {
          totalPremios += Number(t.monto_pagar || 0);
        }
      });
      return { totalJugado, totalPremios, totalPerdidas };
    },
  });

  const movimientos = useMemo(() => movimientosUnicos(movimientosQ.data ?? []), [movimientosQ.data]);
  const isLoading = movimientosQ.isFetching || perfilSaldoQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      perfilSaldoQ.refetch(),
      movimientosQ.refetch(),
      tablaFijaQ.refetch(),
      winQ.refetch(),
    ]);
    toast.success("Saldo y movimientos actualizados");
  }

  const movimientosFiltrados = useMemo(() => {
    return movimientos.filter((m) => {
      if (esAjusteMovimiento(m)) return true;
      const tipoLower = String(m.tipo || "").toLowerCase();
      const descLower = String(m.descripcion || "").toLowerCase();

      if (categoriaActiva === "depositos") return esDepositoMovimiento(m) && esEstadoAprobado(m);
      if (categoriaActiva === "retiros") return esRetiroMovimiento(m) && esEstadoAprobado(m);
      if (categoriaActiva === "remates" && !tipoLower.includes("remate") && !descLower.includes("remate")) return false;
      if (categoriaActiva === "dupleta" && !esDupletaMovimiento(m)) return false;
      if (categoriaActiva === "tabla_fija" && !tipoLower.includes("ticket") && !tipoLower.includes("tabla") && !descLower.includes("tabla")) return false;
      if (categoriaActiva === "win" && !tipoLower.includes("win") && !descLower.includes("win")) return false;

      return true;
    });
  }, [movimientos, categoriaActiva]);

  const consolidado = useMemo(() => resumenCuenta(movimientos, tablaFijaQ.data || {}, winQ.data || {}), [movimientos, tablaFijaQ.data, winQ.data]);
  const resumenTotales = useMemo(() => {
    const base = { depositos: consolidado.depositos, retiros: consolidado.retiros };
    const modalidad = categoriaActiva === "remates" ? consolidado.rem : categoriaActiva === "dupleta" ? consolidado.dup : categoriaActiva === "tabla_fija" ? { jugadas: tablaFijaQ.data?.totalApostado || 0, ganadas: tablaFijaQ.data?.totalPremios || 0, perdidas: tablaFijaQ.data?.totalPerdidas || 0, reembolsos: 0 } : categoriaActiva === "win" ? { jugadas: winQ.data?.totalJugado || 0, ganadas: winQ.data?.totalPremios || 0, perdidas: winQ.data?.totalPerdidas || 0, reembolsos: 0 } : null;
    if (modalidad) return { ...base, ...modalidad, saldoNeto: modalidad.ganadas + modalidad.reembolsos - modalidad.jugadas };
    if (categoriaActiva === "depositos") return { ...base, retiros: 0, jugadas: 0, ganadas: 0, perdidas: 0, reembolsos: 0, saldoNeto: base.depositos };
    if (categoriaActiva === "retiros") return { ...base, depositos: 0, jugadas: 0, ganadas: 0, perdidas: 0, reembolsos: 0, saldoNeto: -base.retiros };
    return { ...base, jugadas: consolidado.jugadas, ganadas: consolidado.ganadas, perdidas: consolidado.perdidas, reembolsos: consolidado.reembolsos, saldoNeto: consolidado.neto };
  }, [categoriaActiva, consolidado, tablaFijaQ.data, winQ.data]);
  const estatusDeudaBanquero = useMemo(() => ({
    saldoActual: saldoCartera, depositos: consolidado.depositos, retiros: consolidado.retiros,
    rematesJugados: consolidado.rem.jugadas, rematesGanados: consolidado.rem.ganadas, rematesReembolsos: consolidado.rem.reembolsos,
    dupletaJugada: consolidado.dup.jugadas, dupletaGanada: consolidado.dup.ganadas, dupletaReembolsos: consolidado.dup.reembolsos,
    tfJugado: tablaFijaQ.data?.totalApostado || 0, tfGanado: tablaFijaQ.data?.totalPremios || 0,
    winJugado: winQ.data?.totalJugado || 0, winGanado: winQ.data?.totalPremios || 0,
    totalJugadas: consolidado.jugadas, totalGanadas: consolidado.ganadas, totalReembolsos: consolidado.reembolsos,
    neto: consolidado.neto, leDebe: saldoCartera < 0 || consolidado.neto < 0,
  }), [consolidado, tablaFijaQ.data, winQ.data, saldoCartera]);

  const rangoTexto = etiquetaRango(fechaDesde, fechaHasta);

  function exportarAExcel() {
    if (movimientosFiltrados.length === 0) {
      toast.error("No hay datos para exportar con los filtros seleccionados.");
      return;
    }

    try {
      let csvContent = "ESTADO DE CUENTA - TABLA FIJA SOLUTORRES\n";
      csvContent += `JUGADOR: ${nombreJugador.toUpperCase()}\n`;
      csvContent += `PERIODO: ${rangoTexto}\n`;
      csvContent += `SALDO ACTUAL DISPONIBLE: Bs. ${bs(saldoCartera)}\n\n`;
      csvContent += "FECHA;HORA;CONCEPTO;DEPOSITO;RETIRO;JUGADAS;TICKETS;COBRAR;REEMBOLSO;SALDO\n";

      const startRow = 7;

      movimientosFiltrados.forEach((m, index) => {
        const rowNum = startRow + index;
        const dt = m.created_at ? new Date(m.created_at) : null;
        const fecha = dt ? dt.toISOString().split("T")[0] : "";
        const hora = dt ? dt.toLocaleTimeString("es-VE") : "";
        const monto = Number(m.monto || 0);

        let deposito = 0;
        let retiro = 0;
        let jugada = 0;
        let ticketVal = 0;
        let cobrar = 0;
        let reembolso = 0;

        const tipo = String(m.tipo || "").toLowerCase();

        if (esAjusteMovimiento(m)) {
          if (monto < 0 || tipo.includes("retiro") || tipo.includes("debito")) {
            retiro = Math.abs(monto);
          } else {
            deposito = Math.abs(monto);
          }
        } else if (claseMovimiento(m) === "reembolso") {
          reembolso = Math.abs(monto);
        } else if (esDepositoMovimiento(m)) {
          if (esEstadoAprobado(m)) deposito = Math.abs(monto);
        } else if (esRetiroMovimiento(m)) {
          if (esEstadoAprobado(m)) retiro = Math.abs(monto);
        } else if (claseMovimiento(m) === "premio") {
          cobrar = Math.abs(monto);
        } else {
          jugada = Math.abs(monto);
        }

        const formulaSaldo = rowNum === startRow
          ? `=D${rowNum}-E${rowNum}-F${rowNum}-G${rowNum}+H${rowNum}+I${rowNum}`
          : `=J${rowNum - 1}+D${rowNum}-E${rowNum}-F${rowNum}-G${rowNum}+H${rowNum}+I${rowNum}`;

        const conceptoLimpio = (m.descripcion || m.tipo).replace(/;/g, " ");

        csvContent += `${fecha};${hora};"${conceptoLimpio}";${deposito};${retiro};${jugada};${ticketVal};${cobrar};${reembolso};"${formulaSaldo}"\n`;
      });

      const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const nombreArchivo = `Movimientos_${nombreJugador.replace(/\s+/g, "_")}_${fechaDesde}_a_${fechaHasta}.csv`;

      link.setAttribute("href", url);
      link.setAttribute("download", nombreArchivo);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success("Archivo Excel/CSV descargado con éxito");
    } catch (err: any) {
      console.error("Error al exportar:", err);
      toast.error("Ocurrió un error al generar el archivo.");
    }
  }

  function enviarMovimientosWhatsApp() {
    if (movimientosFiltrados.length === 0) {
      toast.error("No hay movimientos en los filtros seleccionados para enviar.");
      return;
    }

    let mensaje = `*RESUMEN DE CUENTA - ${rangoTexto}*%0A`;
    mensaje += `Jugador: ${nombreJugador}%0A`;
    mensaje += `💰 *Saldo Actual:* Bs ${bs(saldoCartera)}%0A`;
    mensaje += `📥 Depósitos: Bs ${bs(resumenTotales.depositos)}%0A`;
    mensaje += `📤 Retiros: Bs ${bs(resumenTotales.retiros)}%0A`;
    mensaje += `🎟️ Jugadas: Bs ${bs(resumenTotales.jugadas)}%0A`;
    mensaje += `↩️ Reembolsos: Bs ${bs(resumenTotales.reembolsos)}%0A`;
    mensaje += `🏆 Ganadas: Bs ${bs(resumenTotales.ganadas)}%0A`;
    mensaje += `Estatus: ${estatusDeudaBanquero.leDebe ? "LE DEBE AL BANQUERO" : "SALDO A FAVOR / AL DÍA"}%0A`;
    mensaje += `----------------------------------%0A`;

    window.open(`https://api.whatsapp.com/send?text=${mensaje}`, "_blank");
  }

  const movimientosVisuales = useMemo(() => {
    return [...movimientosFiltrados].reverse();
  }, [movimientosFiltrados]);

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-2xl space-y-5 pt-4">
        
        <AppNav title="Movimientos" subtitle="Historial Financiero" />

        <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="mov-fecha-desde" className="text-xs font-bold text-[#00ff66] uppercase block">
              Fecha Desde:
            </Label>
            <Input
              id="mov-fecha-desde"
              type="date"
              value={fechaDesde}
              onChange={(e) => {
                const val = e.target.value;
                setFechaDesde(val);
                if (fechaHasta && val && val > fechaHasta) setFechaHasta(val);
              }}
              className="h-10 w-full bg-black border-[#00ff66]/60 text-white font-bold text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="mov-fecha-hasta" className="text-xs font-bold text-[#00ff66] uppercase block">
              Fecha Hasta:
            </Label>
            <Input
              id="mov-fecha-hasta"
              type="date"
              value={fechaHasta}
              onChange={(e) => {
                const val = e.target.value;
                setFechaHasta(val);
                if (fechaDesde && val && val < fechaDesde) setFechaDesde(val);
              }}
              className="h-10 w-full bg-black border-[#00ff66]/60 text-white font-bold text-xs"
            />
          </div>
        </div>

        {/* TARJETA DE ESTATUS FRENTE AL BANQUERO Y SALDO ACTUAL REAL DEL JUGADOR */}
        <div className={`rounded-2xl border-2 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          estatusDeudaBanquero.leDebe 
            ? "border-rose-500 bg-rose-950/30 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.3)]" 
            : "border-[#00ff66] bg-[#00ff66]/10 text-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.2)]"
        }`}>
          <div className="flex items-center gap-3">
            {estatusDeudaBanquero.leDebe ? (
              <ShieldAlert className="h-8 w-8 text-rose-400 shrink-0 animate-pulse" />
            ) : (
              <ShieldCheck className="h-8 w-8 text-[#00ff66] shrink-0" />
            )}
            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">Estatus frente al Banquero ({rangoTexto}):</span>
              <strong className={`text-sm sm:text-base font-black uppercase ${estatusDeudaBanquero.leDebe ? "text-rose-400" : "text-[#00ff66]"}`}>
                {estatusDeudaBanquero.leDebe ? "⚠️ LE DEBE AL BANQUERO" : "✅ SALDO A FAVOR / AL DÍA"}
              </strong>
            </div>
          </div>
          
          <div className="flex items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 border-zinc-800/80 pt-2 sm:pt-0">
            <div className="text-left sm:text-right">
              <span className="text-[10px] uppercase tracking-wider font-bold block text-amber-300">💰 Saldo Actual en Cartera:</span>
              <span className={`text-base sm:text-lg font-black font-mono ${saldoCartera >= 0 ? "text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]" : "text-rose-400"}`}>
                Bs. {perfilSaldoQ.isLoading ? "..." : bs(saldoCartera)}
              </span>
            </div>

            <Button
              onClick={() => setShowAuditoriaModal(true)}
              variant="outline"
              size="icon"
              className="h-10 w-10 rounded-xl border-[#00ff66]/60 bg-black/60 text-[#00ff66] hover:bg-[#00ff66]/20 hover:text-white shrink-0 shadow-[0_0_10px_rgba(0,255,102,0.3)]"
              title="Ver Resumen Financiero Detallado"
            >
              <Eye className="h-5 w-5" />
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase font-black text-slate-400 flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-[#00ff66]" /> Filtrar Tarjetas y Resumen por Categoría:
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <Button
              onClick={() => {
                setCategoriaActiva("depositos");
                setShowDepositosModal(true);
              }}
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
              onClick={() => {
                setCategoriaActiva("retiros");
                setShowRetirosModal(true);
              }}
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
              onClick={() => {
                setCategoriaActiva("remates");
                setShowRemateModal(true);
              }}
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
              onClick={() => {
                setCategoriaActiva("dupleta");
                setShowDupletaModal(true);
              }}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
                categoriaActiva === "dupleta"
                  ? "bg-purple-400 text-black border-purple-200 shadow-[0_0_20px_rgba(192,132,252,0.5)] scale-[1.02]"
                  : "border-purple-400 bg-purple-950/30 text-purple-300 hover:bg-purple-900/40 shadow-[0_0_15px_rgba(192,132,252,0.3)]"
              }`}
            >
              <Layers className="h-4 w-4 text-purple-300" />
              <span>Dupleta</span>
            </Button>

            <Button
              onClick={() => {
                setCategoriaActiva("tabla_fija");
                setShowTablaFijaModal(true);
              }}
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
              onClick={() => {
                setCategoriaActiva("win");
                setShowWinModal(true);
              }}
              className={`h-11 px-2 rounded-xl border-2 font-black text-xs flex items-center justify-center gap-1.5 uppercase font-mono transition-all ${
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

        <div className="flex flex-wrap items-center justify-between border-b border-[#00ff66]/30 pb-3 gap-2">
          <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight flex items-center gap-2">
            <span className="text-[#00ff66] drop-shadow-[0_0_8px_rgba(0,255,102,0.6)]">●</span>
            Resumen de Cuenta — {rangoTexto} ({categoriaActiva.toUpperCase()})
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              onClick={exportarAExcel}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#00ff66]" />
              <span>Excel</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              onClick={enviarMovimientosWhatsApp}
            >
              <Send className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              disabled={isLoading}
              onClick={handleRefresh}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>Actualizar</span>
            </Button>
          </div>
        </div>

        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-emerald-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Depósitos</span>
              <ArrowDownCircle className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-emerald-300 truncate">
              Bs. {bs(resumenTotales.depositos)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-rose-500/60 bg-rose-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-rose-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Retiros</span>
              <ArrowUpCircle className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-rose-300 truncate">
              Bs. {bs(resumenTotales.retiros)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-amber-500/60 bg-amber-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-amber-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Jugadas</span>
              <Ticket className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-amber-300 truncate">
              Bs. {bs(Math.max(0, resumenTotales.jugadas - resumenTotales.reembolsos))}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-sky-500/60 bg-sky-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-sky-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Reembolsos</span>
              <RotateCcw className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-sky-300 truncate">
              Bs. {bs(resumenTotales.reembolsos)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-[#00ff66]/80 bg-[#00ff66]/10 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#00ff66] mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Ganadas</span>
              <Trophy className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-[#00ff66] truncate">
              Bs. {bs(resumenTotales.ganadas)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-orange-500/60 bg-orange-950/20 p-3.5 flex flex-col justify-between">
            <div className="flex items-center justify-between text-orange-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Pérdidas</span>
              <TrendingDown className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-orange-300 truncate">
              Bs. {bs(resumenTotales.perdidas)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-cyan-400 bg-cyan-950/30 p-3.5 flex flex-col justify-between col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-cyan-300 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Saldo Cartera</span>
              <Wallet className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-cyan-200 truncate">
              Bs. {bs(saldoCartera)}
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-4 sm:p-5">
          <ul className="divide-y divide-[#00ff66]/20 overflow-hidden rounded-xl border border-[#00ff66]/30 bg-black/60">
            {movimientosVisuales.map((m) => {
              const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
              const horaCorta = m.created_at ? new Date(m.created_at).toLocaleTimeString() : "";
              const tipoLower = String(m.tipo || "").toLowerCase();
              const esAjuste = esAjusteMovimiento(m);
              const montoNum = Number(m.monto || 0);
              const esDebitoAjuste =
                esAjuste && (montoNum < 0 || tipoLower.includes("retiro") || tipoLower.includes("debito"));
              const isReembolso = !esAjuste && claseMovimiento(m) === "reembolso";
              const isPremio = !esAjuste && claseMovimiento(m) === "premio";
              const isDeposito = !esAjuste && esDepositoMovimiento(m);
              const isRetiro = !esAjuste && esRetiroMovimiento(m);
              const isDupleta = !esAjuste && esDupletaMovimiento(m);

              return (
                <li key={m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#00ff66]/5 transition-colors">
                  <div className="min-w-0 flex items-start gap-3">
                    <div className="mt-0.5">
                      {esAjuste ? (
                        <SlidersHorizontal className="h-6 w-6 text-amber-300" />
                      ) : isDeposito || isReembolso ? (
                        <ArrowDownCircle className="h-6 w-6 text-[#00ff66]" />
                      ) : isRetiro ? (
                        <ArrowUpCircle className="h-6 w-6 text-red-400" />
                      ) : isDupleta ? (
                        <Layers className="h-6 w-6 text-purple-300" />
                      ) : (
                        <Ticket className="h-6 w-6 text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-bold text-slate-100 text-sm">{m.descripcion}</p>
                        {esAjuste && (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${
                              esDebitoAjuste
                                ? "bg-rose-950 text-rose-300 border-rose-500/50"
                                : "bg-emerald-950 text-[#00ff66] border-[#00ff66]/50"
                            }`}
                          >
                            {esDebitoAjuste ? "AJUSTE DÉBITO (-)" : "AJUSTE CRÉDITO (+)"}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {fechaCorta} {horaCorta && `· ${horaCorta}`} ·{" "}
                        <span className="font-bold uppercase text-[#00ff66]">{m.estado}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-9 sm:pl-0">
                    <span
                      className={`font-mono text-base font-black ${
                        esAjuste
                          ? esDebitoAjuste
                            ? "text-rose-400"
                            : "text-[#00ff66]"
                          : isDeposito
                          ? "text-[#00ff66]"
                          : isRetiro
                          ? "text-red-400"
                          : isDupleta
                          ? "text-purple-300"
                          : "text-amber-400"
                      }`}
                    >
                      {esAjuste
                        ? `${esDebitoAjuste ? "-" : "+"} Bs. ${bs(Math.abs(montoNum))}`
                        : `${isDeposito || isReembolso || isPremio ? "+" : "-"} Bs. ${bs(Math.abs(montoNum))}`}
                    </span>
                  </div>
                </li>
              );
            })}

            {movimientosVisuales.length === 0 && (
              <li className="px-4 py-10 text-center text-xs text-slate-400 font-mono">
                No hay movimientos registrados para el rango {rangoTexto}. Todo en cero.
              </li>
            )}
          </ul>
        </section>

      </div>

      {showDepositosModal && <PlayerDepositosModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowDepositosModal(false)} />}
      {showRetirosModal && <PlayerRetirosModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowRetirosModal(false)} />}
      {showRemateModal && <PlayerRematesModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowRemateModal(false)} />}
      {showDupletaModal && <PlayerDupletaModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowDupletaModal(false)} />}
      {showTablaFijaModal && <PlayerTablaFijaModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowTablaFijaModal(false)} />}
      {showWinModal && <PlayerWinModal playerId={userId} playerName={nombreJugador} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowWinModal(false)} />}
      {showAuditoriaModal && <ResumenAuditoriaModal fechaDesde={fechaDesde} fechaHasta={fechaHasta} datos={estatusDeudaBanquero} onClose={() => setShowAuditoriaModal(false)} />}
    </main>
  );
}
