/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import { toast } from "sonner";
import { RefreshCw, ShieldAlert, ShieldCheck, Wallet, ArrowDownCircle, ArrowUpCircle, Ticket, Flame, Tv, Trophy, TrendingDown, Eye, Database, Users, RotateCcw, Layers } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const TODOS_JUGADORES_ID = "__TODOS__";

export const Route = createFileRoute("/_authenticated/banquero-jugadores")({
  head: () => ({
    meta: [
      { title: "Control de Jugadores — Tabla Fija" },
      { name: "description", content: "Control financiero de jugadores para el banquero." },
      { property: "og:title", content: "Control de Jugadores — Tabla Fija" },
      { property: "og:description", content: "Control financiero de jugadores para el banquero." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BanqueroJugadoresPage,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function fechaRemateCaracas(iso: string) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  return ["year", "month", "day"].map((t) => parts.find((p) => p.type === t)?.value ?? "").join("-");
}

function fechaEnRangoCaracas(iso: string | null | undefined, desde: string, hasta: string): boolean {
  if (!iso) return false;
  const f = fechaRemateCaracas(iso) || (String(iso).includes("T") ? String(iso).split("T")[0] : String(iso).slice(0, 10));
  if (desde && f < desde) return false;
  if (hasta && f > hasta) return false;
  return true;
}

function etiquetaRango(desde: string, hasta: string): string {
  if (desde && hasta && desde === hasta) return desde;
  if (desde && hasta) return `${desde} al ${hasta}`;
  if (desde) return `Desde ${desde}`;
  if (hasta) return `Hasta ${hasta}`;
  return "Todas las fechas";
}

function esAjusteMovimiento(m: any): boolean {
  const subTipo = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  return subTipo === "ajuste" || desc.startsWith("ajuste ");
}

function esEstadoAprobado(m: any): boolean {
  return String(m?.estado || "").toLowerCase().trim() === "approved";
}

function esEstadoAnulado(m: any): boolean {
  return ["rejected", "rechazado", "cancelled", "cancelado", "anulado"].includes(
    String(m?.estado || "").toLowerCase().trim()
  );
}

// Reembolso tiene prioridad: devuelve dinero al jugador, no es depósito, jugada ni premio.
// Nota: puede venir con estado "pending" o "approved" (se excluyen solo los anulados).
function esReembolsoMovimiento(m: any): boolean {
  const tipo = String(m?.tipo || "").toLowerCase().trim();
  const sub = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  return [tipo, sub, desc].some((v) => v.includes("reembolso"));
}

function esDepositoMovimiento(m: any): boolean {
  if (esAjusteMovimiento(m) || esReembolsoMovimiento(m)) return false;
  const sub = String(m?.sub_tipo || "").toLowerCase().trim();
  const tipo = String(m?.tipo || "").toLowerCase().trim();
  return sub === "deposito" || tipo.includes("deposito");
}

function esRetiroMovimiento(m: any): boolean {
  if (esAjusteMovimiento(m) || esReembolsoMovimiento(m)) return false;
  const sub = String(m?.sub_tipo || "").toLowerCase().trim();
  const tipo = String(m?.tipo || "").toLowerCase().trim();
  return sub === "retiro" || tipo.includes("retiro");
}

function esDupletaMovimiento(m: any): boolean {
  const tipo = String(m?.tipo || "").toLowerCase().trim();
  const sub = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  return tipo.includes("dupleta") || sub.includes("dupleta") || desc.includes("dupleta");
}

function esPremioMovimiento(m: any): boolean {
  const tipo = String(m?.tipo || "").toLowerCase().trim();
  const sub = String(m?.sub_tipo || "").toLowerCase().trim();
  const desc = String(m?.descripcion || "").toLowerCase().trim();
  const est = String(m?.estado || "").toLowerCase().trim();
  return (
    tipo.includes("premio") ||
    sub.includes("premio") ||
    desc.includes("premio") ||
    desc.includes("pago de remate") ||
    desc.includes("ganador") ||
    (["won", "ganador", "ganado"].includes(est) && Number(m?.monto || 0) > 0)
  );
}

function movimientosUnicos(rows: any[]): any[] {
  const ids = new Set<string>();
  return (rows ?? []).filter((m: any) => {
    if (!m?.id) return true;
    if (ids.has(m.id)) return false;
    ids.add(m.id);
    return true;
  });
}

function totalReembolsosValidos(rows: any[]): number {
  return movimientosUnicos(rows)
    .filter((m: any) => !esAjusteMovimiento(m) && esReembolsoMovimiento(m) && !esEstadoAnulado(m))
    .reduce((acc: number, m: any) => acc + Math.abs(Number(m?.monto || 0)), 0);
}

function claseMovimiento(m: any): string {
  if (esAjusteMovimiento(m)) return "ajuste";
  if (esReembolsoMovimiento(m)) return "reembolso";
  if (esDepositoMovimiento(m)) return "deposito";
  if (esRetiroMovimiento(m)) return "retiro";
  if (esPremioMovimiento(m)) return "premio";
  return "jugada";
}

function claveJugada(m: any) {
  const desc = String(m?.descripcion || "").toLowerCase();
  const dupleta = desc.match(/c\d+\s*\(#\d+\)\s*x\s*c\d+\s*\(#\d+\)\s*\[[^\]]+\]/);
  return dupleta ? `${m?.player_id || ""}|${dupleta[0].replace(/\s+/g, "")}` : "";
}

function resumirModalidad(rows: any[]) {
  const lista = movimientosUnicos(rows).filter((m) => !esAjusteMovimiento(m) && !esEstadoAnulado(m));
  const totals = { jugadasBrutas: 0, ganadas: 0, reembolsos: 0, perdidas: 0 };
  const reembolsos = lista.filter((m) => claseMovimiento(m) === "reembolso");

  for (const m of lista) {
    const clase = claseMovimiento(m);
    const monto = Math.abs(Number(m?.monto || 0));
    if (clase === "reembolso") {
      totals.reembolsos += monto;
    } else if (clase === "premio") {
      totals.ganadas += monto;
    } else if (clase === "jugada") {
      totals.jugadasBrutas += monto;
      const estado = String(m?.estado || "").toLowerCase().trim();
      if (["lost", "perdedor", "perdido", "perdida"].includes(estado)) {
        const refund = reembolsos
          .filter(
            (r) =>
              (r.referencia_id &&
                (r.referencia_id === m.id || (m.referencia_id && r.referencia_id === m.referencia_id))) ||
              (claveJugada(m) && claveJugada(r) === claveJugada(m))
          )
          .reduce((n, r) => n + Math.abs(Number(r?.monto || 0)), 0);
        totals.perdidas += Math.max(0, monto - refund);
      }
    }
  }

  const jugadasNetas = Math.max(0, totals.jugadasBrutas - totals.reembolsos);
  const neta = totals.ganadas + totals.reembolsos - totals.jugadasBrutas;

  return {
    jugadasBrutas: totals.jugadasBrutas,
    jugadasNetas,
    ganadas: totals.ganadas,
    reembolsos: totals.reembolsos,
    perdidas: totals.perdidas,
    neta,
  };
}

function totalesDupleta(rows: any[], playerIdLog = "") {
  const unicos = movimientosUnicos(rows).filter(
    (m: any) => !esAjusteMovimiento(m) && !esEstadoAnulado(m)
  );
  const jugadasYPremiosDup = unicos.filter((m: any) => esDupletaMovimiento(m) && !esReembolsoMovimiento(m));
  const idsDup = new Set(jugadasYPremiosDup.map((m: any) => m.id).filter(Boolean));
  const clavesDup = new Set(jugadasYPremiosDup.map((m: any) => claveJugada(m)).filter(Boolean));

  const reembolsosDup = unicos.filter((m: any) => {
    if (!esReembolsoMovimiento(m)) return false;
    if (esDupletaMovimiento(m)) return true;
    if (m.referencia_id && idsDup.has(m.referencia_id)) return true;
    const c = claveJugada(m);
    if (c && clavesDup.has(c)) return true;
    return false;
  });

  const listaDupletas = movimientosUnicos([...jugadasYPremiosDup, ...reembolsosDup]);
  const res = resumirModalidad(listaDupletas);
  const jugadasNetas = Math.max(0, res.jugadasBrutas - res.reembolsos);
  const neta = res.ganadas + res.reembolsos - res.jugadasBrutas;

  console.groupCollapsed(`[DEBUG DUPLETA - player_id: ${playerIdLog || "N/A"}]`);
  console.log("Jugadas/Premios Dupleta:", jugadasYPremiosDup.length, jugadasYPremiosDup);
  console.log("Reembolsos Dupleta:", reembolsosDup.length, reembolsosDup);
  console.log("Totales:", { jugadas: res.jugadasBrutas, jugadasNetas, ganadas: res.ganadas, reembolsos: res.reembolsos, neta });
  console.groupEnd();

  return {
    ...res,
    jugadas: res.jugadasBrutas,
    jugadasBrutas: res.jugadasBrutas,
    jugadasNetas,
    neta,
  };
}

function fmtSignoMonto(val: number): string {
  const num = Number(val || 0);
  if (Math.abs(num) < 0.005) return "Bs. 0,00";
  return `${num > 0 ? "+" : "-"}Bs. ${bs(Math.abs(num))}`;
}

// ---------------------------------------------------------------------------
// MODALES AUXILIARES DE DESGLOSE
// ---------------------------------------------------------------------------
function PlayerDepositosModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const q = useQuery({
    queryKey: ["player-depositos", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let query = supabase.from("movimientos").select("*").order("created_at", { ascending: false });
      query = esTodos ? query.in("player_id", playerIds) : query.eq("player_id", playerId);
      const { data } = await query;

      return movimientosUnicos(data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        if (!esEstadoAprobado(m)) return false;
        return esDepositoMovimiento(m) && fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);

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
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{fechaRemateCaracas(m.created_at) || m.created_at?.split("T")[0]}</span>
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

function PlayerRetirosModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const q = useQuery({
    queryKey: ["player-retiros", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let query = supabase.from("movimientos").select("*").order("created_at", { ascending: false });
      query = esTodos ? query.in("player_id", playerIds) : query.eq("player_id", playerId);
      const { data } = await query;

      return movimientosUnicos(data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        if (!esEstadoAprobado(m)) return false;
        return esRetiroMovimiento(m) && fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta);
      });
    },
  });
  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);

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
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{fechaRemateCaracas(m.created_at) || m.created_at?.split("T")[0]}</span>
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

function PlayerReembolsosModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const q = useQuery({
    queryKey: ["player-reembolsos-banquero", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let query = supabase.from("movimientos").select("*").order("created_at", { ascending: false });
      query = esTodos ? query.in("player_id", playerIds) : query.eq("player_id", playerId);
      const { data } = await query;

      return movimientosUnicos(data ?? []).filter((m: any) => {
        if (esAjusteMovimiento(m)) return false;
        if (esEstadoAnulado(m)) return false;
        return esReembolsoMovimiento(m) && fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta);
      });
    },
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });

  const lista = q.data ?? [];
  const total = lista.reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-sky-500 text-white font-mono shadow-[0_0_30px_rgba(14,165,233,0.3)]">
        <DialogHeader className="border-b border-sky-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-sky-300 flex items-center gap-2">
            <RotateCcw className="h-5 w-5" /> Reembolsos — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-sky-300 animate-pulse">Cargando reembolsos...</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay reembolsos registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => (
              <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                <div>
                  <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                  <span className="block text-[10px] text-slate-400">{fechaRemateCaracas(m.created_at) || m.created_at?.split("T")[0]} · {String(m.estado || "").toUpperCase()}</span>
                </div>
                <span className="text-sky-300 font-bold text-sm">+ Bs. {bs(Math.abs(Number(m.monto || 0)))}</span>
              </div>
            ))}
          </div>
        )}
        <div className="border-t border-sky-500/30 pt-4 mt-4 flex items-center justify-between bg-black/60 p-3 rounded-xl text-xs">
          <div>Total Reembolsos: <strong className="text-sky-300 text-sm">Bs. {bs(total)}</strong></div>
          <Button onClick={onClose} className="bg-sky-500 text-black font-black h-9 px-5 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerDupletaModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const q = useQuery({
    queryKey: ["player-dupleta-banquero", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let query = supabase.from("movimientos").select("*").order("created_at", { ascending: false });
      query = esTodos ? query.in("player_id", playerIds) : query.eq("player_id", playerId);
      const { data, error } = await query;
      if (error) throw error;

      const enRango = movimientosUnicos(data ?? []).filter(
        (m: any) => !esAjusteMovimiento(m) && !esEstadoAnulado(m) && fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta)
      );
      const jugadasDup = enRango.filter((m: any) => esDupletaMovimiento(m) && !esReembolsoMovimiento(m));
      const idsDup = new Set(jugadasDup.map((m: any) => m.id).filter(Boolean));
      const clavesDup = new Set(jugadasDup.map((m: any) => claveJugada(m)).filter(Boolean));

      return movimientosUnicos([
        ...jugadasDup,
        ...enRango.filter((m: any) => {
          if (!esReembolsoMovimiento(m)) return false;
          if (esDupletaMovimiento(m)) return true;
          if (m.referencia_id && idsDup.has(m.referencia_id)) return true;
          const c = claveJugada(m);
          return !!(c && clavesDup.has(c));
        }),
      ]);
    },
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });

  const lista = q.data ?? [];
  const tot = totalesDupleta(lista, playerId);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-purple-500 text-white font-mono shadow-[0_0_30px_rgba(168,85,247,0.3)]">
        <DialogHeader className="border-b border-purple-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-purple-300 flex items-center gap-2">
            <Layers className="h-5 w-5" /> Dupletas — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>
        {q.isLoading ? (
          <p className="py-8 text-center text-purple-300 animate-pulse">Consultando dupletas...</p>
        ) : q.error ? (
          <p className="py-8 text-center text-destructive">No se pudieron cargar las dupletas: {q.error.message}</p>
        ) : lista.length === 0 ? (
          <p className="py-8 text-center text-slate-400">No hay movimientos de dupleta registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const clase = claseMovimiento(m);
              const esReembolso = clase === "reembolso";
              const esPremio = clase === "premio";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                    <span className={`block font-bold uppercase ${esReembolso ? "text-sky-300" : esPremio ? "text-[#00ff66]" : "text-purple-300"}`}>
                      {esReembolso ? "↩️ REEMBOLSO" : esPremio ? "🏆 PREMIO / GANADOR" : "Jugada Dupleta"} · {fechaRemateCaracas(m.created_at) || m.created_at?.split("T")[0]} · {String(m.estado || "").toUpperCase()}
                    </span>
                  </div>
                  <span className={`font-bold text-sm ${esReembolso ? "text-sky-300" : esPremio ? "text-[#00ff66]" : "text-purple-300"}`}>
                    {esPremio || esReembolso ? "+" : "-"} Bs. {bs(Math.abs(Number(m.monto || 0)))}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <div className="border-t border-purple-500/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/60 p-3 rounded-xl text-xs">
          <div className="space-y-0.5 text-slate-300">
            <div>Jugados: <strong className="text-purple-300">Bs. {bs(tot.jugadas)}</strong></div>
            <div>Ganados: <strong className="text-[#00ff66]">Bs. {bs(tot.ganadas)}</strong></div>
            <div>Reembolsos: <strong className="text-sky-300">Bs. {bs(tot.reembolsos)}</strong></div>
            <div>Neta: <strong className={`font-black ${tot.neta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>{fmtSignoMonto(tot.neta)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-purple-500 hover:bg-purple-600 text-black font-black h-9 px-5 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function armarRematesRango(movimientos: any[], fechaDesde: string, fechaHasta: string) {
  const lista: any[] = [];
  let totalRematesJugados = 0;
  let totalRematesGanados = 0;
  let totalRematesReembolsos = 0;

  for (const m of movimientosUnicos(movimientos)) {
    if (esDupletaMovimiento(m)) continue;
    if (!fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta)) continue;
    if (esEstadoAnulado(m)) continue;

    const subTipo = String(m.sub_tipo || "").toLowerCase().trim();
    const tipo = String(m.tipo || "").toLowerCase().trim();
    const desc = String(m.descripcion || "").toLowerCase().trim();
    const valor = Number(m.monto || 0);
    const absVal = Math.abs(valor);

    const esPremio =
      subTipo === "remate_premio" ||
      subTipo.includes("premio") ||
      tipo.includes("premio") ||
      desc.includes("premio") ||
      desc.includes("ganador") ||
      desc.includes("pago de remate");

    const esRemateGeneral =
      esPremio ||
      subTipo.includes("remate") ||
      tipo.includes("remate") ||
      desc.includes("remate") ||
      desc.includes("cierre");

    if (!esRemateGeneral) continue;

    if (esReembolsoMovimiento(m)) {
      totalRematesReembolsos += absVal;
      lista.push({ ...m, esPremio: false, esCredito: true, esReembolso: true, etiqueta: "↩️ REEMBOLSO" });
      continue;
    }

    if (esPremio) {
      totalRematesGanados += absVal;
      lista.push({ ...m, esPremio: true, esCredito: true, etiqueta: "🏆 PREMIO / GANADOR" });
    } else {
      totalRematesJugados += absVal;
      lista.push({ ...m, esPremio: false, esCredito: false, etiqueta: "Adjudicado / Cierre" });
    }
  }

  const totalRematesNetos = Math.max(0, totalRematesJugados - totalRematesReembolsos);
  return {
    lista,
    totalRemates: totalRematesJugados,
    totalRematesNetos,
    totalPremios: totalRematesGanados,
    totalReembolsos: totalRematesReembolsos,
  };
}

async function cargarRematesRango(playerId: string, playerIds: string[] | undefined, fechaDesde: string, fechaHasta: string) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  if (esTodos && (!playerIds || playerIds.length === 0)) {
    return { lista: [], totalRemates: 0, totalRematesNetos: 0, totalPremios: 0, totalReembolsos: 0 };
  }

  let query = supabase.from("movimientos").select("*").order("created_at", { ascending: false });
  query = esTodos ? query.in("player_id", playerIds) : query.eq("player_id", playerId);
  const { data: movimientos, error: movError } = await query;

  if (movError) throw movError;

  return armarRematesRango(movimientos ?? [], fechaDesde, fechaHasta);
}

function PlayerRematesModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const q = useQuery({
    queryKey: ["player-remates-unificados-banquero", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: () => cargarRematesRango(playerId, playerIds, fechaDesde, fechaHasta),
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });

  const { lista, totalRemates, totalPremios, totalReembolsos } = q.data ?? { lista: [], totalRemates: 0, totalPremios: 0, totalReembolsos: 0 };
  const resultado = totalPremios + totalReembolsos - totalRemates;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-orange-500 text-white font-mono shadow-[0_0_30px_rgba(249,115,22,0.3)]">
        <DialogHeader className="border-b border-orange-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-orange-400 flex items-center gap-2">
            <Flame className="h-5 w-5" /> Remates — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {q.isLoading ? (
          <p className="py-12 text-center text-orange-400 animate-pulse">Consultando remates...</p>
        ) : q.error ? (
          <p className="py-12 text-center text-destructive">No se pudieron cargar los remates: {q.error.message}</p>
        ) : lista.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay remates registrados en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const esReembolso = !!m.esReembolso;
              const esPremio = m.esCredito && !esReembolso;
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                    <span className="block text-xs text-muted-foreground">{m.estado} · {m.created_at ? new Date(m.created_at).toLocaleString("es-VE", { timeZone: "America/Caracas" }) : rangoTxt}</span>
                    <span className={`block font-bold ${esReembolso ? "text-sky-300" : esPremio ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {m.etiqueta}
                    </span>
                  </div>
                  <span className={`font-bold text-sm ${esReembolso ? "text-sky-300" : esPremio ? "text-[#00ff66]" : "text-amber-400"}`}>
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
            <div>Total Reembolsos: <strong className="text-sky-300">Bs. {bs(totalReembolsos)}</strong></div>
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>{fmtSignoMonto(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-orange-500 hover:bg-orange-600 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerTablaFijaModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const reportQ = useQuery({
    queryKey: ["player-tabla-fija-modal", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let racesQuery = supabase.from("races").select("id, race_number, track, premio_tabla, race_date");
      if (fechaDesde) racesQuery = racesQuery.gte("race_date", fechaDesde);
      if (fechaHasta) racesQuery = racesQuery.lte("race_date", fechaHasta);

      const { data: racesData, error: racesErr } = await racesQuery;
      if (racesErr) throw racesErr;
      if (!racesData || racesData.length === 0) return [];
      const raceIds = racesData.map((r) => r.id);

      let ticketsQuery = supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, amount, multiplier, status, payout, code, created_at")
        .in("race_id", raceIds);
      ticketsQuery = esTodos ? ticketsQuery.in("player_id", playerIds) : ticketsQuery.eq("player_id", playerId);

      const { data: ticketsData, error: tErr } = await ticketsQuery;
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

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Ticket className="h-5 w-5" /> Jugadas Tabla Fija — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Consultando tickets de tabla fija...</p>
        ) : carrerasReporte.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay jugadas de tabla fija en este rango de fechas.</p>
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
                        <span className={`block font-bold uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-300"}`}>
                          {esGanador ? "🏆 GANADOR" : "PERDEDOR"}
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
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>{fmtSignoMonto(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PlayerWinModal({ playerId, playerIds, playerName, fechaDesde, fechaHasta, onClose }: { playerId: string; playerIds?: string[]; playerName: string; fechaDesde: string; fechaHasta: string; onClose: () => void }) {
  const esTodos = playerId === TODOS_JUGADORES_ID;
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);

  const reportQ = useQuery({
    queryKey: ["player-win-modal", playerId, playerIds, fechaDesde, fechaHasta],
    queryFn: async () => {
      if (esTodos && (!playerIds || playerIds.length === 0)) return [];
      let q = supabase.from("apuestas_win").select("*");
      q = esTodos ? q.in("user_id", playerIds) : q.eq("user_id", playerId);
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

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-cyan-400 text-white font-mono shadow-[0_0_30px_rgba(34,211,238,0.3)]">
        <DialogHeader className="border-b border-cyan-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-cyan-300 flex items-center gap-2">
            <Tv className="h-5 w-5" /> Jugadas Win — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-cyan-300 animate-pulse">Consultando apuestas Win...</p>
        ) : apuestasList.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay apuestas Win en este rango de fechas.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {apuestasList.map((t: any, idx: number) => {
              const esGanador = t.status === "ganador" || t.status === "won";
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">Ticket #{t.nroticket || "N/D"} · {t.carrera}ª Carrera (Ejemplar #{t.nroejem})</span>
                    <span className={`block font-bold uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {esGanador ? "🏆 GANADOR" : "PERDEDOR"} · {t.fecha}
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
            <div>Resultado: <strong className={`font-black ${resultado >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>{fmtSignoMonto(resultado)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-cyan-400 hover:bg-cyan-500 text-black font-black h-10 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ResumenAuditoriaModal({ fechaDesde, fechaHasta, datos, playerName, onClose }: { fechaDesde: string; fechaHasta: string; datos: any; playerName: string; onClose: () => void }) {
  const rangoTxt = etiquetaRango(fechaDesde, fechaHasta);
  const remNeta = datos.rematesGanados + datos.rematesReembolsos - datos.rematesJugados;
  const tfNeta = datos.tfGanado - datos.tfJugado;
  const winNeta = datos.winGanado - datos.winJugado;
  const dupNeta = datos.dupletaGanada + datos.dupletaReembolsos - datos.dupletaJugada;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66] text-white font-mono shadow-[0_0_30px_rgba(0,255,102,0.3)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
            <Wallet className="h-5 w-5" /> Resumen Financiero — {playerName} ({rangoTxt})
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-1">
            <span className="font-bold text-slate-300 uppercase block mb-1">📥 Depósitos, Retiros y Ajustes:</span>
            <div className="flex justify-between"><span>Depósitos:</span> <strong className="text-emerald-400">Bs. {bs(datos.depositos)}</strong></div>
            <div className="flex justify-between"><span>Retiros:</span> <strong className="text-rose-400">Bs. {bs(datos.retiros)}</strong></div>
            <div className="flex justify-between">
              <span>Ajustes Aplicados:</span>
              <strong className={Number(datos.ajustes || 0) >= 0 ? "text-amber-300" : "text-rose-400"}>
                {fmtSignoMonto(datos.ajustes || 0)}
              </strong>
            </div>
          </div>

          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-2">
            <span className="font-bold text-slate-300 uppercase block mb-1">📊 Desglose por Modalidad:</span>

            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-orange-400 font-bold">🟠 Remates:</span>
              <span className="text-right">
                Jugados: Bs. {bs(datos.rematesJugados)} | Ganados: Bs. {bs(datos.rematesGanados)} | Reembolsos: Bs. {bs(datos.rematesReembolsos)}
                <span className={`block font-bold ${remNeta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>(Neta: {fmtSignoMonto(remNeta)})</span>
              </span>
            </div>

            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-purple-300 font-bold">🟣 Dupleta:</span>
              <span className="text-right">
                Jugados: Bs. {bs(datos.dupletaJugada)} | Ganados: Bs. {bs(datos.dupletaGanada)} | Reembolsos: Bs. {bs(datos.dupletaReembolsos)}
                <span className={`block font-bold ${dupNeta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>(Neta: {fmtSignoMonto(dupNeta)})</span>
              </span>
            </div>

            <div className="flex justify-between items-center border-b border-zinc-900 pb-1.5">
              <span className="text-[#00ff66] font-bold">🟢 Tabla Fija:</span>
              <span className="text-right">
                Jugados: Bs. {bs(datos.tfJugado)} | Ganados: Bs. {bs(datos.tfGanado)}
                <span className={`block font-bold ${tfNeta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>(Neta: {fmtSignoMonto(tfNeta)})</span>
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-cyan-400 font-bold">📺 Win / Place / Show:</span>
              <span className="text-right">
                Jugados: Bs. {bs(datos.winJugado)} | Ganados: Bs. {bs(datos.winGanado)}
                <span className={`block font-bold ${winNeta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>(Neta: {fmtSignoMonto(winNeta)})</span>
              </span>
            </div>
          </div>

          <div className="bg-black/60 p-3 rounded-xl border border-zinc-800 space-y-1">
            <span className="font-bold text-slate-300 uppercase block mb-1">💼 Totales Consolidados del Período:</span>
            <div className="flex justify-between"><span>Total Jugado (Inversión):</span> <strong className="text-amber-400">Bs. {bs(datos.jugadasBrutas)}</strong></div>
            <div className="flex justify-between"><span>Total Ganado (Premios):</span> <strong className="text-[#00ff66]">Bs. {bs(datos.totalGanadas)}</strong></div>
            <div className="flex justify-between"><span>Total Reembolsos:</span> <strong className="text-sky-300">Bs. {bs(datos.reembolsos)}</strong></div>
          </div>

          <div className="bg-[#00ff66]/10 p-3 rounded-xl border border-[#00ff66]/40 flex justify-between items-center">
            <span className="font-bold text-white uppercase">Movimiento Neto:</span>
            <strong className={`text-sm sm:text-base font-black ${datos.neto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
              {fmtSignoMonto(datos.neto)}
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
// COMPONENTE PRINCIPAL (BANQUERO - SELECCIÓN DE JUGADOR)
// ---------------------------------------------------------------------------
function BanqueroJugadoresPage() {
  const [fechaDesde, setFechaDesde] = useState(todayISO);
  const [fechaHasta, setFechaHasta] = useState(todayISO);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");

  const [showDepositosModal, setShowDepositosModal] = useState(false);
  const [showRetirosModal, setShowRetirosModal] = useState(false);
  const [showReembolsosModal, setShowReembolsosModal] = useState(false);
  const [showRematesModal, setShowRematesModal] = useState(false);
  const [showDupletaModal, setShowDupletaModal] = useState(false);
  const [showTablaFijaModal, setShowTablaFijaModal] = useState(false);
  const [showWinModal, setShowWinModal] = useState(false);
  const [showAuditoriaModal, setShowAuditoriaModal] = useState(false);

  const playersQ = useQuery({
    queryKey: ["banquero-players-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance")
        .order("id");
      if (error) throw error;
      return data ?? [];
    },
  });

  const players = playersQ.data ?? [];
  const allPlayerIds = useMemo(() => players.map((p) => p.id), [players]);
  const esTodos = selectedPlayerId === TODOS_JUGADORES_ID;

  useEffect(() => {
    if (players.length > 0 && !selectedPlayerId) {
      setSelectedPlayerId(TODOS_JUGADORES_ID);
    }
  }, [players, selectedPlayerId]);

  const jugadorActivo = esTodos ? null : players.find((p) => p.id === selectedPlayerId) || null;
  const nombreJugadorActivo = esTodos
    ? `TODOS LOS JUGADORES (${players.length})`
    : jugadorActivo?.display_name || jugadorActivo?.id || "JUGADOR";
  const saldoCartera = esTodos
    ? players.reduce((acc, p) => acc + Number(p.balance || 0), 0)
    : Number(jugadorActivo?.balance || 0);

  const movimientosQ = useQuery({
    queryKey: ["banquero-player-movimientos", selectedPlayerId, allPlayerIds, fechaDesde, fechaHasta],
    enabled: !!selectedPlayerId && (!esTodos || allPlayerIds.length > 0),
    queryFn: async () => {
      let query = supabase.from("movimientos").select("*").order("created_at", { ascending: true });
      query = esTodos ? query.in("player_id", allPlayerIds) : query.eq("player_id", selectedPlayerId);
      const { data, error } = await query;

      if (error) return [];
      const filtrados = movimientosUnicos(data ?? []).filter((m: any) => fechaEnRangoCaracas(m.created_at, fechaDesde, fechaHasta));
      return filtrados;
    },
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });

  const tablaFijaQ = useQuery({
    queryKey: ["banquero-player-tablafija", selectedPlayerId, allPlayerIds, fechaDesde, fechaHasta],
    enabled: !!selectedPlayerId && (!esTodos || allPlayerIds.length > 0),
    queryFn: async () => {
      let racesQuery = supabase.from("races").select("id, premio_tabla, race_date");
      if (fechaDesde) racesQuery = racesQuery.gte("race_date", fechaDesde);
      if (fechaHasta) racesQuery = racesQuery.lte("race_date", fechaHasta);

      const { data: racesData } = await racesQuery;
      if (!racesData || racesData.length === 0) return { totalApostado: 0, totalPremios: 0 };
      const raceIds = racesData.map((r) => r.id);
      const premioTablaMap = new Map(racesData.map((r) => [r.id, Number(r.premio_tabla ?? 1000)]));

      let ticketsQuery = supabase
        .from("tickets")
        .select("id, race_id, amount, multiplier, status, payout")
        .in("race_id", raceIds);
      ticketsQuery = esTodos ? ticketsQuery.in("player_id", allPlayerIds) : ticketsQuery.eq("player_id", selectedPlayerId);

      const { data: ticketsData } = await ticketsQuery;
      if (!ticketsData || ticketsData.length === 0) return { totalApostado: 0, totalPremios: 0 };

      let totalApostado = 0;
      let totalPremios = 0;
      ticketsData.forEach((t: any) => {
        if (t.status === "cancelled" || t.status === "anulado") return;
        const cantTablas = Number(t.multiplier ?? 1);
        const premioBase = premioTablaMap.get(t.race_id) ?? 1000;
        const pagoReal = Number(t.payout ?? 0);
        const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * premioBase;
        const estUpper = String(t.status || "").toUpperCase();
        const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

        totalApostado += Number(t.amount || 0);
        if (esGanador) totalPremios += pagoMostrar;
      });
      return { totalApostado, totalPremios };
    },
  });

  const winQ = useQuery({
    queryKey: ["banquero-player-win", selectedPlayerId, allPlayerIds, fechaDesde, fechaHasta],
    enabled: !!selectedPlayerId && (!esTodos || allPlayerIds.length > 0),
    queryFn: async () => {
      let q = supabase.from("apuestas_win").select("*");
      q = esTodos ? q.in("user_id", allPlayerIds) : q.eq("user_id", selectedPlayerId);
      if (fechaDesde) q = q.gte("fecha", fechaDesde);
      if (fechaHasta) q = q.lte("fecha", fechaHasta);

      const { data } = await q;
      if (!data || data.length === 0) return { totalJugado: 0, totalPremios: 0 };

      let totalJugado = 0;
      let totalPremios = 0;
      data.forEach((t: any) => {
        if (t.status === "cancelled") return;
        totalJugado += Number(t.monto || 0);
        if (t.status === "ganador" || t.status === "won") {
          totalPremios += Number(t.monto_pagar || 0);
        }
      });
      return { totalJugado, totalPremios };
    },
  });

  const rematesQ = useQuery({
    queryKey: ["player-remates-unificados", selectedPlayerId, allPlayerIds, fechaDesde, fechaHasta],
    enabled: !!selectedPlayerId && (!esTodos || allPlayerIds.length > 0),
    queryFn: () => cargarRematesRango(selectedPlayerId, allPlayerIds, fechaDesde, fechaHasta),
    refetchInterval: 15000,
    refetchIntervalInBackground: true,
  });

  const movimientos = movimientosQ.data ?? [];
  const tfData = tablaFijaQ.data ?? { totalApostado: 0, totalPremios: 0 };
  const winData = winQ.data ?? { totalJugado: 0, totalPremios: 0 };

  const isRefreshing =
    playersQ.isFetching ||
    movimientosQ.isFetching ||
    tablaFijaQ.isFetching ||
    winQ.isFetching ||
    rematesQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      playersQ.refetch(),
      movimientosQ.refetch(),
      tablaFijaQ.refetch(),
      winQ.refetch(),
      rematesQ.refetch(),
    ]);
    toast.success("Datos actualizados");
  }

  const resumenJugador = useMemo(() => {
    const totalRematesJugados = rematesQ.data?.totalRemates ?? 0;
    const totalRematesGanados = rematesQ.data?.totalPremios ?? 0;
    const rematesReembolsos = rematesQ.data?.totalReembolsos ?? 0;

    const totalDepositos = movimientos
      .filter((m: any) => !esAjusteMovimiento(m) && esEstadoAprobado(m) && esDepositoMovimiento(m))
      .reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);

    const totalRetiros = movimientos
      .filter((m: any) => !esAjusteMovimiento(m) && esEstadoAprobado(m) && esRetiroMovimiento(m))
      .reduce((acc, m) => acc + Math.abs(Number(m.monto || 0)), 0);

    const totalAjustesNetos = movimientos
      .filter((m: any) => esAjusteMovimiento(m) && !esEstadoAnulado(m))
      .reduce((acc, m) => {
        const val = Number(m.monto || 0);
        const t = String(m.tipo || "").toLowerCase();
        if (val < 0 || t.includes("retiro") || t.includes("debito")) {
          return acc - Math.abs(val);
        }
        return acc + Math.abs(val);
      }, 0);

    const dupData = totalesDupleta(movimientos, selectedPlayerId);
    const totalReembolsos = totalReembolsosValidos(movimientos);

    const jugadasBrutas = totalRematesJugados + tfData.totalApostado + winData.totalJugado + dupData.jugadasBrutas;
    const ganadasTotal = totalRematesGanados + tfData.totalPremios + winData.totalPremios + dupData.ganadas;
    const jugadasNetas = Math.max(0, jugadasBrutas - totalReembolsos);

    const otrasJugadasNetas = Math.max(0, totalRematesJugados + tfData.totalApostado + winData.totalJugado - rematesReembolsos);
    const otrasGanadas = totalRematesGanados + tfData.totalPremios + winData.totalPremios;
    const perdidasTotal = Math.max(0, otrasJugadasNetas - otrasGanadas) + dupData.perdidas;

    const saldoNeto =
      totalDepositos +
      ganadasTotal +
      totalReembolsos -
      totalRetiros -
      jugadasBrutas +
      totalAjustesNetos;

    const leDebe = saldoCartera < 0 || saldoNeto < 0;
    const estatusTexto = saldoNeto < 0 ? "LE DEBE AL BANQUERO" : "SALDO A FAVOR / AL DÍA";

    return {
      depositos: totalDepositos,
      retiros: totalRetiros,
      ajustes: totalAjustesNetos,
      rematesJugados: totalRematesJugados,
      rematesGanados: totalRematesGanados,
      tfJugado: tfData.totalApostado,
      tfGanado: tfData.totalPremios,
      winJugado: winData.totalJugado,
      winGanado: winData.totalPremios,
      dupletaJugada: dupData.jugadas,
      dupletaJugadaBruta: dupData.jugadasBrutas,
      dupletaJugadaNeta: dupData.jugadasNetas,
      dupletaGanada: dupData.ganadas,
      dupletaReembolsos: dupData.reembolsos,
      dupletaNeta: dupData.neta,
      totalJugadas: jugadasNetas,
      totalGanadas: ganadasTotal,
      jugadas: jugadasNetas,
      jugadasBrutas,
      reembolsos: totalReembolsos,
      rematesReembolsos,
      ganadas: ganadasTotal,
      perdidas: perdidasTotal,
      saldoNeto,
      neto: saldoNeto,
      leDebe,
      estatusTexto,
    };
  }, [movimientos, tfData, winData, saldoCartera, rematesQ.data, selectedPlayerId]);

  const rangoTexto = etiquetaRango(fechaDesde, fechaHasta);

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-5xl space-y-5 pt-4">

        <AppNav title="Control de Jugadores" subtitle="Panel del Banquero" />

        <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="bq-fecha-desde" className="text-xs font-bold text-[#00ff66] uppercase">Fecha Desde:</Label>
              <Input
                id="bq-fecha-desde"
                type="date"
                value={fechaDesde}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaDesde(val);
                  if (fechaHasta && val && val > fechaHasta) setFechaHasta(val);
                }}
                className="h-10 bg-black border-[#00ff66]/60 text-white font-bold text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="bq-fecha-hasta" className="text-xs font-bold text-[#00ff66] uppercase">Fecha Hasta:</Label>
              <Input
                id="bq-fecha-hasta"
                type="date"
                value={fechaHasta}
                onChange={(e) => {
                  const val = e.target.value;
                  setFechaHasta(val);
                  if (fechaDesde && val && val < fechaDesde) setFechaDesde(val);
                }}
                className="h-10 bg-black border-[#00ff66]/60 text-white font-bold text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="bq-select-jugador" className="text-xs font-bold text-[#00ff66] uppercase">Seleccionar Jugador (Player ID):</Label>
              <select
                id="bq-select-jugador"
                value={selectedPlayerId}
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#00ff66]/60 bg-black px-3 text-xs font-bold text-white focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
              >
                <option value={TODOS_JUGADORES_ID}>
                  ★ TODOS LOS JUGADORES ({players.length})
                </option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name || p.id} — ID: {String(p.id).slice(0, 8)} (Saldo: Bs. {bs(Number(p.balance))})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isRefreshing}
              onClick={handleRefresh}
              className="h-8 px-3 text-xs font-bold uppercase border-[#00ff66]/50 bg-black text-[#00ff66] hover:bg-[#00ff66]/15"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isRefreshing ? "animate-spin" : ""}`} />
              Actualizar
            </Button>
          </div>
        </div>

        {selectedPlayerId ? (
          <>
            <div className={`rounded-2xl border-2 p-4 flex items-center justify-between gap-3 ${
              resumenJugador.leDebe
                ? "border-rose-500 bg-rose-950/30 text-rose-300 shadow-[0_0_20px_rgba(244,63,94,0.3)]"
                : "border-[#00ff66] bg-[#00ff66]/10 text-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.2)]"
            }`}>
              <div className="flex items-center gap-3">
                {resumenJugador.leDebe ? (
                  <ShieldAlert className="h-8 w-8 text-rose-400 shrink-0 animate-pulse" />
                ) : (
                  <ShieldCheck className="h-8 w-8 text-[#00ff66] shrink-0" />
                )}
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">
                    Jugador: {nombreJugadorActivo} {!esTodos && `· Player ID: ${selectedPlayerId}`}
                  </span>
                  <strong className={`text-sm sm:text-base font-black uppercase ${resumenJugador.leDebe ? "text-rose-400" : "text-[#00ff66]"}`}>
                    {resumenJugador.leDebe ? "⚠️ LE DEBE AL BANQUERO" : "✅ SALDO A FAVOR / AL DÍA"}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">Movimiento Neto:</span>
                  <span className={`text-sm sm:text-base font-black font-mono ${resumenJugador.saldoNeto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                    {fmtSignoMonto(resumenJugador.saldoNeto)}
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

            {rematesQ.error && <p className="text-sm text-destructive">No se pudieron cargar los remates: {rematesQ.error.message}</p>}

            {/* TARJETAS SUPERIORES DE ACCESO RÁPIDO */}
            <div className="w-full max-h-[420px] overflow-x-auto overflow-y-auto rounded-2xl border-2 border-[#00ff66]/40 bg-[#060a08] p-4 shadow-[0_0_20px_rgba(0,255,102,0.1)]">
              <div className="min-w-[650px] grid grid-cols-3 gap-3.5">
                <div
                  onClick={() => setShowDepositosModal(true)}
                  className="rounded-xl border-2 border-emerald-500/60 bg-emerald-950/20 p-4 flex flex-col justify-between cursor-pointer hover:border-emerald-400 transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-emerald-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Depósitos</span>
                    <ArrowDownCircle className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-emerald-300 truncate">
                    Bs. {bs(resumenJugador.depositos)}
                  </span>
                </div>

                <div
                  onClick={() => setShowRetirosModal(true)}
                  className="rounded-xl border-2 border-rose-500/60 bg-rose-950/20 p-4 flex flex-col justify-between cursor-pointer hover:border-rose-400 transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-rose-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Retiros</span>
                    <ArrowUpCircle className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-rose-300 truncate">
                    Bs. {bs(resumenJugador.retiros)}
                  </span>
                </div>

                <div
                  onClick={() => setShowReembolsosModal(true)}
                  className="rounded-xl border-2 border-sky-500/60 bg-sky-950/20 p-4 flex flex-col justify-between cursor-pointer hover:border-sky-400 transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-sky-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Reembolsos</span>
                    <RotateCcw className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-sky-300 truncate">
                    Bs. {bs(resumenJugador.reembolsos)}
                  </span>
                </div>

                <div
                  onClick={() => setShowTablaFijaModal(true)}
                  className="rounded-xl border-2 border-amber-500/60 bg-amber-950/20 p-4 flex flex-col justify-between cursor-pointer hover:border-amber-400 transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-amber-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Jugadas (Inversión)</span>
                    <Ticket className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-amber-300 truncate">
                    Bs. {bs(resumenJugador.jugadasBrutas)}
                  </span>
                </div>

                <div
                  onClick={() => setShowTablaFijaModal(true)}
                  className="rounded-xl border-2 border-[#00ff66]/80 bg-[#00ff66]/10 p-4 flex flex-col justify-between cursor-pointer hover:border-[#00ff66] transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-[#00ff66] mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Ganadas (Premios)</span>
                    <Trophy className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-[#00ff66] truncate">
                    Bs. {bs(resumenJugador.ganadas)}
                  </span>
                </div>

                <div className="rounded-xl border-2 border-orange-500/60 bg-orange-950/20 p-4 flex flex-col justify-between min-h-[95px]">
                  <div className="flex items-center justify-between text-orange-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Pérdidas</span>
                    <TrendingDown className="h-5 w-5" />
                  </div>
                  <span className="text-lg font-black font-mono text-orange-300 truncate">
                    Bs. {bs(resumenJugador.perdidas)}
                  </span>
                </div>

                <div className="rounded-xl border-2 border-cyan-400 bg-cyan-950/30 p-4 flex flex-col justify-between min-h-[95px]">
                  <div className="flex items-center justify-between text-cyan-300 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Movimiento Neto</span>
                    <Wallet className="h-5 w-5" />
                  </div>
                  <span className={`text-lg font-black font-mono truncate ${resumenJugador.saldoNeto >= 0 ? "text-cyan-200" : "text-rose-400"}`}>
                    {fmtSignoMonto(resumenJugador.saldoNeto)}
                  </span>
                </div>

                <div
                  onClick={() => setShowDupletaModal(true)}
                  className="rounded-xl border-2 border-purple-500/60 bg-purple-950/20 p-4 flex flex-col justify-between cursor-pointer hover:border-purple-400 transition-all min-h-[95px]"
                >
                  <div className="flex items-center justify-between text-purple-400 mb-1">
                    <span className="text-xs font-black uppercase tracking-wider">Dupleta (Neta)</span>
                    <Layers className="h-5 w-5" />
                  </div>
                  <span className={`text-lg font-black font-mono truncate ${resumenJugador.dupletaNeta >= 0 ? "text-purple-300" : "text-rose-400"}`}>
                    {fmtSignoMonto(resumenJugador.dupletaNeta)}
                  </span>
                </div>
              </div>
            </div>

            {/* GRID DE LA CONSULTA SQL EN LA PARTE DE ABAJO CON DOBLE BARRA DESPLAZADORA */}
            <div className="rounded-2xl border-2 border-[#00ff66]/60 bg-[#040705] p-4 space-y-3 shadow-[0_0_25px_rgba(0,255,102,0.15)]">
              <div className="flex items-center justify-between border-b border-[#00ff66]/30 pb-2">
                <h3 className="text-xs sm:text-sm font-black text-[#00ff66] uppercase flex items-center gap-2">
                  <Database className="h-4 w-4" /> Resultado de Consulta SQL (Fila del Jugador)
                </h3>
                <span className="text-[10px] text-slate-400">Período: {rangoTexto}</span>
              </div>

              <div className="w-full max-h-[280px] overflow-x-auto overflow-y-auto rounded-xl border border-zinc-800 bg-black">
                <table className="w-full text-left text-xs text-white border-collapse min-w-[1540px]">
                  <thead>
                    <tr className="bg-zinc-900 text-[#00ff66] font-black border-b border-zinc-800 text-[11px]">
                      <th className="p-3">Player ID</th>
                      <th className="p-3">Jugador</th>
                      <th className="p-3 text-center">Período</th>
                      <th className="p-3 text-right">Depósitos</th>
                      <th className="p-3 text-right">Retiros</th>
                      <th className="p-3 text-right text-sky-300">Reembolsos</th>
                      <th className="p-3 text-right">Rem. Jugados</th>
                      <th className="p-3 text-right">Rem. Ganados</th>
                      <th className="p-3 text-right text-purple-300">Dup. Jugados</th>
                      <th className="p-3 text-right text-purple-300">Dup. Ganados</th>
                      <th className="p-3 text-right text-sky-300">Dup. Reemb.</th>
                      <th className="p-3 text-right text-purple-300">Dup. Neta</th>
                      <th className="p-3 text-right">TF Jugado</th>
                      <th className="p-3 text-right">TF Ganado</th>
                      <th className="p-3 text-right">Win Jugado</th>
                      <th className="p-3 text-right">Win Ganado</th>
                      <th className="p-3 text-right font-black text-amber-400">Total Jugadas</th>
                      <th className="p-3 text-right font-black text-[#00ff66]">Total Ganadas</th>
                      <th className="p-3 text-right font-black text-cyan-300">Movimiento Neto</th>
                      <th className="p-3 text-center">Estatus Cuenta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900 font-mono text-xs">
                    <tr className="hover:bg-zinc-950/80 transition-colors">
                      <td className="p-3 text-[10px] text-slate-400 font-mono">{esTodos ? "TODOS" : selectedPlayerId}</td>
                      <td className="p-3 font-bold text-white">{nombreJugadorActivo}</td>
                      <td className="p-3 text-center text-slate-300">{rangoTexto}</td>
                      <td className="p-3 text-right text-emerald-400 font-bold">Bs. {bs(resumenJugador.depositos)}</td>
                      <td className="p-3 text-right text-rose-400 font-bold">Bs. {bs(resumenJugador.retiros)}</td>
                      <td className="p-3 text-right text-sky-300 font-bold">Bs. {bs(resumenJugador.reembolsos)}</td>
                      <td className="p-3 text-right text-orange-400">Bs. {bs(resumenJugador.rematesJugados)}</td>
                      <td className="p-3 text-right text-[#00ff66]">Bs. {bs(resumenJugador.rematesGanados)}</td>
                      <td className="p-3 text-right text-purple-300">Bs. {bs(resumenJugador.dupletaJugada)}</td>
                      <td className="p-3 text-right text-[#00ff66]">Bs. {bs(resumenJugador.dupletaGanada)}</td>
                      <td className="p-3 text-right text-sky-300 font-bold">Bs. {bs(resumenJugador.dupletaReembolsos)}</td>
                      <td className={`p-3 text-right font-bold ${resumenJugador.dupletaNeta >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                        {fmtSignoMonto(resumenJugador.dupletaNeta)}
                      </td>
                      <td className="p-3 text-right text-amber-400">Bs. {bs(resumenJugador.tfJugado)}</td>
                      <td className="p-3 text-right text-[#00ff66]">Bs. {bs(resumenJugador.tfGanado)}</td>
                      <td className="p-3 text-right text-cyan-400">Bs. {bs(resumenJugador.winJugado)}</td>
                      <td className="p-3 text-right text-[#00ff66]">Bs. {bs(resumenJugador.winGanado)}</td>
                      <td className="p-3 text-right text-amber-400 font-bold">Bs. {bs(resumenJugador.jugadasBrutas)}</td>
                      <td className="p-3 text-right text-[#00ff66] font-bold">Bs. {bs(resumenJugador.totalGanadas)}</td>
                      <td className={`p-3 text-right font-black ${resumenJugador.saldoNeto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                        {fmtSignoMonto(resumenJugador.saldoNeto)}
                      </td>
                      <td className="p-3 text-center">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                          resumenJugador.leDebe
                            ? "bg-rose-950 text-rose-400 border border-rose-500/50 animate-pulse"
                            : "bg-emerald-950 text-emerald-400 border border-emerald-500/50"
                        }`}>
                          {resumenJugador.estatusTexto}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff66]/30 pb-3 pt-2">
              <h3 className="text-sm font-black text-white uppercase tracking-tight">Desglose y Accesos Rápidos:</h3>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setShowRematesModal(true)} size="sm" className="bg-orange-500 text-black font-black text-xs uppercase h-8">
                  <Flame className="h-3.5 w-3.5 mr-1" /> Remates
                </Button>
                <Button onClick={() => setShowDupletaModal(true)} size="sm" className="bg-purple-500 text-black font-black text-xs uppercase h-8">
                  <Layers className="h-3.5 w-3.5 mr-1" /> Dupleta
                </Button>
                <Button onClick={() => setShowTablaFijaModal(true)} size="sm" className="bg-[#00ff66] text-black font-black text-xs uppercase h-8">
                  <Ticket className="h-3.5 w-3.5 mr-1" /> Tabla Fija
                </Button>
                <Button onClick={() => setShowWinModal(true)} size="sm" className="bg-cyan-400 text-black font-black text-xs uppercase h-8">
                  <Tv className="h-3.5 w-3.5 mr-1" /> Win
                </Button>
              </div>
            </div>

            {/* RESUMEN GENERAL ABAJO DE LOS BOTONES */}
            <div className="rounded-2xl border-2 border-[#00ff66]/50 bg-[#060a08] p-4 space-y-3 shadow-[0_0_20px_rgba(0,255,102,0.12)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff66]/30 pb-2">
                <h3 className="text-xs sm:text-sm font-black text-[#00ff66] uppercase flex items-center gap-2">
                  <Users className="h-4 w-4" /> Resumen General — {nombreJugadorActivo} ({rangoTexto})
                </h3>
                <span className="text-[11px] font-bold text-amber-300">
                  Saldo Cartera: Bs. {bs(saldoCartera)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="rounded-xl border border-emerald-500/40 bg-black/70 p-3">
                  <span className="text-[10px] uppercase text-emerald-400 font-bold block">Depósitos</span>
                  <strong className="text-sm font-black text-emerald-300">Bs. {bs(resumenJugador.depositos)}</strong>
                </div>
                <div className="rounded-xl border border-rose-500/40 bg-black/70 p-3">
                  <span className="text-[10px] uppercase text-rose-400 font-bold block">Retiros</span>
                  <strong className="text-sm font-black text-rose-300">Bs. {bs(resumenJugador.retiros)}</strong>
                </div>
                <div className="rounded-xl border border-sky-500/40 bg-black/70 p-3">
                  <span className="text-[10px] uppercase text-sky-300 font-bold block">Reembolsos</span>
                  <strong className="text-sm font-black text-sky-200">Bs. {bs(resumenJugador.reembolsos)}</strong>
                </div>
                <div className="rounded-xl border border-amber-500/40 bg-black/70 p-3">
                  <span className="text-[10px] uppercase text-amber-400 font-bold block">Total Jugadas</span>
                  <strong className="text-sm font-black text-amber-300">Bs. {bs(resumenJugador.jugadasBrutas)}</strong>
                </div>
                <div className="rounded-xl border border-[#00ff66]/40 bg-black/70 p-3">
                  <span className="text-[10px] uppercase text-[#00ff66] font-bold block">Total Ganadas</span>
                  <strong className="text-sm font-black text-[#00ff66]">Bs. {bs(resumenJugador.totalGanadas)}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl border border-orange-500/40 bg-black/70 p-3 flex justify-between items-center">
                  <span className="text-orange-400 font-bold">Remates (J/G/R):</span>
                  <span className="text-white font-bold">Bs. {bs(resumenJugador.rematesJugados)} / <span className="text-[#00ff66]">Bs. {bs(resumenJugador.rematesGanados)}</span> / <span className="text-sky-300">Bs. {bs(resumenJugador.rematesReembolsos)}</span></span>
                </div>
                <div className="rounded-xl border border-purple-500/40 bg-black/70 p-3 flex justify-between items-center">
                  <span className="text-purple-300 font-bold">Dupleta (J/G/R):</span>
                  <span className="text-white font-bold">Bs. {bs(resumenJugador.dupletaJugada)} / <span className="text-[#00ff66]">Bs. {bs(resumenJugador.dupletaGanada)}</span> / <span className="text-sky-300">Bs. {bs(resumenJugador.dupletaReembolsos)}</span></span>
                </div>
                <div className="rounded-xl border border-[#00ff66]/40 bg-black/70 p-3 flex justify-between items-center">
                  <span className="text-[#00ff66] font-bold">Tabla Fija (J/G):</span>
                  <span className="text-white font-bold">Bs. {bs(resumenJugador.tfJugado)} / <span className="text-[#00ff66]">Bs. {bs(resumenJugador.tfGanado)}</span></span>
                </div>
                <div className="rounded-xl border border-cyan-400/40 bg-black/70 p-3 flex justify-between items-center">
                  <span className="text-cyan-300 font-bold">Win (J/G):</span>
                  <span className="text-white font-bold">Bs. {bs(resumenJugador.winJugado)} / <span className="text-[#00ff66]">Bs. {bs(resumenJugador.winGanado)}</span></span>
                </div>
              </div>

              <div className="rounded-xl border border-[#00ff66]/40 bg-black/80 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <div>
                    <span className="text-amber-300 uppercase font-bold mr-1.5">Ajustes:</span>
                    <strong className={`text-sm font-black ${resumenJugador.ajustes >= 0 ? "text-amber-300" : "text-rose-400"}`}>
                      {fmtSignoMonto(resumenJugador.ajustes)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-300 uppercase font-bold mr-1.5">Movimiento Neto:</span>
                    <strong className={`text-sm font-black ${resumenJugador.saldoNeto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                      {fmtSignoMonto(resumenJugador.saldoNeto)}
                    </strong>
                  </div>
                </div>
                <span className={`font-black uppercase ${resumenJugador.leDebe ? "text-rose-400" : "text-[#00ff66]"}`}>
                  {resumenJugador.estatusTexto}
                </span>
              </div>
            </div>
          </>
        ) : (
          <p className="text-center text-slate-400 py-10">No hay jugadores disponibles.</p>
        )}

      </div>

      {showDepositosModal && selectedPlayerId && (
        <PlayerDepositosModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowDepositosModal(false)} />
      )}
      {showRetirosModal && selectedPlayerId && (
        <PlayerRetirosModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowRetirosModal(false)} />
      )}
      {showReembolsosModal && selectedPlayerId && (
        <PlayerReembolsosModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowReembolsosModal(false)} />
      )}
      {showRematesModal && selectedPlayerId && (
        <PlayerRematesModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowRematesModal(false)} />
      )}
      {showDupletaModal && selectedPlayerId && (
        <PlayerDupletaModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowDupletaModal(false)} />
      )}
      {showTablaFijaModal && selectedPlayerId && (
        <PlayerTablaFijaModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowTablaFijaModal(false)} />
      )}
      {showWinModal && selectedPlayerId && (
        <PlayerWinModal playerId={selectedPlayerId} playerIds={allPlayerIds} playerName={nombreJugadorActivo} fechaDesde={fechaDesde} fechaHasta={fechaHasta} onClose={() => setShowWinModal(false)} />
      )}
      {showAuditoriaModal && selectedPlayerId && (
        <ResumenAuditoriaModal fechaDesde={fechaDesde} fechaHasta={fechaHasta} datos={resumenJugador} playerName={nombreJugadorActivo} onClose={() => setShowAuditoriaModal(false)} />
      )}
    </main>
  );
}
