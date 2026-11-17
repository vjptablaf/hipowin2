/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import { RefreshCw, ShieldAlert, ShieldCheck, Wallet, ArrowDownCircle, ArrowUpCircle, Ticket, Flame, Tv, Trophy, TrendingDown, Database } from "lucide-react";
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

// ---------------------------------------------------------------------------
// MODALES AUXILIARES DE DESGLOSE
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

function fechaRemateCaracas(iso: string) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  return ["year", "month", "day"].map((t) => parts.find((p) => p.type === t)?.value ?? "").join("-");
}

async function paginasRemates(crearConsulta: () => any) {
  const filas: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await crearConsulta().range(offset, offset + 999);
    if (error) throw error;
    filas.push(...(data ?? []));
    if ((data ?? []).length < 1000) return filas;
  }
}

function armarRematesJugador(movimientos: any[], remates: any[], programas: any[], playerId: string, playerName: string, fecha: string) {
  const lista: any[] = [];
  let totalRemates = 0;
  let totalPremios = 0;
  for (const m of movimientos) {
    const tipo = String(m.tipo || "").toLowerCase();
    const desc = String(m.descripcion || "").toLowerCase();
    if (fechaRemateCaracas(m.created_at) !== fecha || !(tipo.includes("remate") || desc.includes("remate"))) continue;
    const valor = Number(m.monto || 0);
    const reembolso = tipo.includes("reembolso") || desc.includes("reembolso");
    
    const esPremio = !reembolso && (valor > 0 || desc.includes("pago de remate") || desc.includes("ganador") || desc.includes("premio"));
    
    if (esPremio) totalPremios += Math.abs(valor);
    else if (!reembolso) totalRemates += Math.abs(valor);
    
    lista.push({ 
      ...m, 
      esPremio, 
      esCredito: esPremio, 
      etiqueta: reembolso ? "Reembolso" : esPremio ? "PREMIO / GANADOR" : "Adjudicado / Cierre" 
    });
  }
  const normalizar = (v: any) => String(v ?? "").trim().toUpperCase();
  for (const r of remates) {
    const carrera = programas.find((p) => String(p.idprog) === String(r.carrera_id));
    if (!carrera || carrera.fecha !== fecha || r.retirado) continue;
    for (let tabla = 1; tabla <= Number(carrera.remate_tablas ?? 4); tabla++) {
      const apostador = normalizar(r[`apostador${tabla}`]);
      if (!apostador || apostador === "CASA" || ![normalizar(playerId), normalizar(playerName)].includes(apostador)) continue;
      const monto = Number(r[`precio${tabla}`] || 0);
      if (monto <= 0) continue;
      if (!carrera.remate_cerrado) totalRemates += monto;
      lista.push({ id: `puja-${r.id}-${tabla}`, monto: -monto, esPremio: false, esCredito: false,
        descripcion: `${carrera.idhip} · Carrera #${carrera.carrera} · Caballo #${r.numero} ${r.nombre} · Tabla ${tabla}`,
        etiqueta: carrera.remate_cerrado ? "Adjudicación cerrada (detalle; no suma otra vez)" : "Puja actual / Remate abierto",
        estado: carrera.remate_cerrado ? "cerrado" : "abierto", created_at: r.created_at });
    }
  }
  return { lista, totalRemates, totalPremios };
}

async function cargarRematesJugador(playerId: string, playerName: string, fecha: string) {
  const desde = new Date(`${fecha}T00:00:00-04:00`).toISOString();
  const hasta = new Date(Date.parse(desde) + 86400000).toISOString();
  const [movimientos, programas] = await Promise.all([
    paginasRemates(() => supabase.from("movimientos").select("*").eq("player_id", playerId).gte("created_at", desde).lt("created_at", hasta).order("created_at").order("id")),
    paginasRemates(() => supabase.from("programa").select("idprog,fecha,idhip,carrera,remate_cerrado,remate_tablas").eq("fecha", fecha).order("idprog")),
  ]);
  const remates: any[] = [];
  for (let i = 0; i < programas.length; i += 100) {
    const ids = programas.slice(i, i + 100).map((p) => p.idprog);
    remates.push(...await paginasRemates(() => supabase.from("remates").select("*").in("carrera_id", ids).order("id")));
  }
  return armarRematesJugador(movimientos, remates, programas, playerId, playerName, fecha);
}

function PlayerRematesModal({ playerId, playerName, fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["player-remates-unificados", playerId, playerName, fecha],
    queryFn: () => cargarRematesJugador(playerId, playerName, fecha),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });
  const { lista, totalRemates, totalPremios } = q.data ?? { lista: [], totalRemates: 0, totalPremios: 0 };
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
        ) : q.error ? (
          <p className="py-12 text-center text-destructive">No se pudieron cargar los remates: {q.error.message}</p>
        ) : lista.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No hay remates registrados en esta fecha.</p>
        ) : (
          <div className="space-y-2 mt-3">
            {lista.map((m: any, idx: number) => {
              const esPremio = m.esCredito;
              return (
                <div key={idx} className="bg-black p-3 rounded-xl border border-zinc-800 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-white">{m.descripcion || m.tipo}</span>
                    <span className="block text-xs text-muted-foreground">{m.estado} · {m.created_at ? new Date(m.created_at).toLocaleString("es-VE", { timeZone: "America/Caracas" }) : fecha}</span>
                    <span className={`block font-bold ${esPremio ? "text-[#00ff66]" : "text-amber-300"}`}>
                      {m.etiqueta}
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
// MODAL DE AUDITORÍA SQL EXACTA (CON LA LÓGICA DUAL DE MOVIMIENTOS)
// ---------------------------------------------------------------------------
function PlayerAuditoriaSqlModal({ playerId: _playerId, playerName: _playerName, fecha: _fecha, onClose }: { playerId: string; playerName: string; fecha: string; onClose: () => void }) {
  const playerId = '58eef476-1d06-42bd-a160-f0c2204de6c9';
  const fecha = '2026-11-15';
  const playerName = 'MANUELL02@GMAIL.COM';

  const auditQ = useQuery({
    queryKey: ["player-auditoria-sql-exact", playerId, fecha],
    queryFn: async () => {
      // 1. Movimientos del día (Depósitos, Retiros y Remates con la lógica exacta de movimientos.tsx)
      const desde = `${fecha}T00:00:00-04:00`;
      const hasta = new Date(new Date(desde).getTime() + 86400000).toISOString();
      const { data: movs } = await supabase
        .from("movimientos")
        .select("*")
        .eq("player_id", playerId)
        .gte("created_at", desde)
        .lt("created_at", hasta);

      let depositos = 0;
      let retiros = 0;
      let remates_jugados = 0;
      let remates_ganados = 0;

      (movs ?? []).forEach((m: any) => {
        const tipo = String(m.tipo || "").toLowerCase();
        const desc = String(m.descripcion || "").toLowerCase();
        const monto = Math.abs(Number(m.monto || 0));

        if (tipo.includes("deposito") || tipo.includes("reembolso")) {
          depositos += monto;
        } else if (tipo.includes("retiro")) {
          retiros += monto;
        } else if (tipo.includes("remate") || desc.includes("remate")) {
          // Lógica exacta de separación de remates / premios igual que en movimientos.tsx
          if (desc.includes("pago de remate") || desc.includes("ganador") || desc.includes("premio")) {
            remates_ganados += monto;
          } else {
            remates_jugados += monto;
          }
        }
      });

      // 2. Tabla Fija (tickets y races con premio_tabla)
      const { data: racesData } = await supabase.from("races").select("id, premio_tabla").eq("race_date", fecha);
      let tabla_fija_jugado = 0;
      let tabla_fija_ganado = 0;

      if (racesData && racesData.length > 0) {
        const raceIds = racesData.map((r) => r.id);
        const premioMap = new Map(racesData.map((r) => [r.id, Number(r.premio_tabla ?? 1000)]));

        const { data: ticketsData } = await supabase
          .from("tickets")
          .select("id, race_id, amount, multiplier, status, payout")
          .eq("player_id", playerId)
          .in("race_id", raceIds);

        (ticketsData ?? []).forEach((t: any) => {
          const statusLower = String(t.status || "").toLowerCase();
          if (statusLower === "cancelled" || statusLower === "anulado") return;
          
          tabla_fija_jugado += Number(t.amount || 0);

          const estUpper = String(t.status || "").toUpperCase();
          if (["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper)) {
            const payout = Number(t.payout || 0);
            const premioBase = premioMap.get(t.race_id) ?? 1000;
            tabla_fija_ganado += payout > 0 ? payout : Number(t.multiplier ?? 1) * premioBase;
          }
        });
      }

      // 3. Apuestas Win
      const { data: winData } = await supabase
        .from("apuestas_win")
        .select("*")
        .eq("user_id", playerId)
        .eq("fecha", fecha);

      let win_jugado = 0;
      let win_ganado = 0;

      (winData ?? []).forEach((w: any) => {
        if (String(w.status || "").toLowerCase() === "cancelled") return;
        win_jugado += Number(w.monto || 0);
        if (["ganador", "won"].includes(String(w.status || "").toLowerCase())) {
          win_ganado += Number(w.monto_pagar || 0);
        }
      });

      const total_jugadas = remates_jugados + tabla_fija_jugado + win_jugado;
      const total_ganadas = remates_ganados + tabla_fija_ganado + win_ganado;
      
      const movimiento_neto = (depositos + remates_ganados + tabla_fija_ganado + win_ganado) - (retiros + remates_jugados + tabla_fija_jugado + win_jugado);

      return {
        depositos,
        retiros,
        remates_jugados,
        remates_ganados,
        tabla_fija_jugado,
        tabla_fija_ganado,
        win_jugado,
        win_ganado,
        total_jugadas,
        total_ganadas,
        movimiento_neto,
      };
    },
  });

  const res = auditQ.data;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-purple-500 text-white font-mono shadow-[0_0_30px_rgba(168,85,247,0.3)]">
        <DialogHeader className="border-b border-purple-500/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg font-black text-purple-400 flex items-center gap-2">
            <Database className="h-5 w-5" /> Auditoría SQL — {playerName} ({fecha})
          </DialogTitle>
        </DialogHeader>

        {auditQ.isLoading ? (
          <p className="py-12 text-center text-purple-400 animate-pulse">Ejecutando auditoría detallada...</p>
        ) : auditQ.error ? (
          <p className="py-12 text-center text-destructive">Error en auditoría: {auditQ.error.message}</p>
        ) : res ? (
          <div className="space-y-3 mt-3 text-xs">
            <div className="grid grid-cols-2 gap-2 bg-black p-3 rounded-xl border border-zinc-800">
              <div>Depósitos: <strong className="text-emerald-400">Bs. {bs(res.depositos)}</strong></div>
              <div>Retiros: <strong className="text-rose-400">Bs. {bs(res.retiros)}</strong></div>
            </div>

            <div className="bg-black p-3 rounded-xl border border-zinc-800 space-y-1">
              <span className="font-bold text-orange-400 block mb-1">🔥 Remates</span>
              <div className="flex justify-between"><span>Jugados:</span> <strong className="text-amber-400">Bs. {bs(res.remates_jugados)}</strong></div>
              <div className="flex justify-between"><span>Ganados:</span> <strong className="text-[#00ff66]">Bs. {bs(res.remates_ganados)}</strong></div>
            </div>

            <div className="bg-black p-3 rounded-xl border border-zinc-800 space-y-1">
              <span className="font-bold text-[#00ff66] block mb-1">🎫 Tabla Fija</span>
              <div className="flex justify-between"><span>Apostado:</span> <strong className="text-amber-400">Bs. {bs(res.tabla_fija_jugado)}</strong></div>
              <div className="flex justify-between"><span>Premios:</span> <strong className="text-[#00ff66]">Bs. {bs(res.tabla_fija_ganado)}</strong></div>
            </div>

            <div className="bg-black p-3 rounded-xl border border-zinc-800 space-y-1">
              <span className="font-bold text-cyan-400 block mb-1">📺 Win</span>
              <div className="flex justify-between"><span>Jugado:</span> <strong className="text-amber-400">Bs. {bs(res.win_jugado)}</strong></div>
              <div className="flex justify-between"><span>Premios:</span> <strong className="text-[#00ff66]">Bs. {bs(res.win_ganado)}</strong></div>
            </div>

            <div className="bg-purple-950/40 p-3 rounded-xl border border-purple-500/50 space-y-1">
              <div className="flex justify-between"><span>Total Jugadas:</span> <strong className="text-amber-400">Bs. {bs(res.total_jugadas)}</strong></div>
              <div className="flex justify-between"><span>Total Ganadas:</span> <strong className="text-[#00ff66]">Bs. {bs(res.total_ganadas)}</strong></div>
              <div className="flex justify-between pt-2 border-t border-purple-500/30 text-sm font-black">
                <span>Movimiento Neto:</span>
                <span className={res.movimiento_neto >= 0 ? "text-[#00ff66]" : "text-rose-400"}>Bs. {bs(res.movimiento_neto)}</span>
              </div>
            </div>
          </div>
        ) : null}

        <div className="border-t border-purple-500/30 pt-4 mt-4 flex justify-end">
          <Button onClick={onClose} className="bg-purple-600 hover:bg-purple-700 text-white font-black h-9 px-6 uppercase text-xs">Cerrar Ventana</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// COMPONENTE PRINCIPAL (BANQUERO - SELECCIÓN DE JUGADOR)
// ---------------------------------------------------------------------------
function BanqueroJugadoresPage() {
  const [fechaConsulta, setFechaConsulta] = useState(todayISO);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");

  const [showDepositosModal, setShowDepositosModal] = useState(false);
  const [showRetirosModal, setShowRetirosModal] = useState(false);
  const [showRematesModal, setShowRematesModal] = useState(false);
  const [showTablaFijaModal, setShowTablaFijaModal] = useState(false);
  const [showWinModal, setShowWinModal] = useState(false);
  const [showAuditoriaModal, setShowAuditoriaModal] = useState(false);

  const playersQ = useQuery({
    queryKey: ["banquero-players-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance")
        .order("display_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const players = playersQ.data ?? [];

  useMemo(() => {
    if (players.length > 0 && !selectedPlayerId) {
      setSelectedPlayerId(players[0].id);
    }
  }, [players, selectedPlayerId]);

  const jugadorActivo = players.find((p) => p.id === selectedPlayerId) || null;
  const nombreJugadorActivo = jugadorActivo?.display_name || jugadorActivo?.email || "JUGADOR";
  const saldoCartera = Number(jugadorActivo?.balance || 0);

  const movimientosQ = useQuery({
    queryKey: ["banquero-player-movimientos", selectedPlayerId, fechaConsulta],
    enabled: !!selectedPlayerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .eq("player_id", selectedPlayerId)
        .order("created_at", { ascending: true });

      if (error) return [];
      return (data ?? []).filter((m: any) => m.created_at && m.created_at.startsWith(fechaConsulta));
    },
  });

  const tablaFijaQ = useQuery({
    queryKey: ["banquero-player-tablafija", selectedPlayerId, fechaConsulta],
    enabled: !!selectedPlayerId,
    queryFn: async () => {
      const { data: racesData } = await supabase.from("races").select("id, premio_tabla").eq("race_date", fechaConsulta);
      if (!racesData || racesData.length === 0) return { totalApostado: 0, totalPremios: 0 };
      const raceIds = racesData.map((r) => r.id);
      const premioTablaMap = new Map(racesData.map((r) => [r.id, Number(r.premio_tabla ?? 1000)]));

      const { data: ticketsData } = await supabase
        .from("tickets")
        .select("id, race_id, amount, multiplier, status, payout")
        .eq("player_id", selectedPlayerId)
        .in("race_id", raceIds);

      if (!ticketsData || ticketsData.length === 0) return { totalApostado: 0, totalPremios: 0 };

      let totalApostado = 0;
      let totalPremios = 0;
      ticketsData.forEach((t: any) => {
        if (t.status === "cancelled" || t.status === "anulado") return;
        const cantTablas = Number(t.multiplier ?? 1);
        const premioBase = premioTablaMap.get(t.race_id) ?? 1000;
        const pagoReal = Number(t.payout ?? 0);
        const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * premioBase;
        const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(String(t.status || "").toUpperCase());

        totalApostado += Number(t.amount || 0);
        if (esGanador) totalPremios += pagoMostrar;
      });
      return { totalApostado, totalPremios };
    },
  });

  const winQ = useQuery({
    queryKey: ["banquero-player-win", selectedPlayerId, fechaConsulta],
    enabled: !!selectedPlayerId,
    queryFn: async () => {
      const { data } = await supabase.from("apuestas_win").select("*").eq("user_id", selectedPlayerId).eq("fecha", fechaConsulta);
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
    queryKey: ["player-remates-unificados", selectedPlayerId, nombreJugadorActivo, fechaConsulta],
    enabled: !!selectedPlayerId,
    queryFn: () => cargarRematesJugador(selectedPlayerId, nombreJugadorActivo, fechaConsulta),
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
  });

  const movimientos = movimientosQ.data ?? [];
  const tfData = tablaFijaQ.data ?? { totalApostado: 0, totalPremios: 0 };
  const winData = winQ.data ?? { totalJugado: 0, totalPremios: 0 };

  const resumenJugador = useMemo(() => {
    const totalRemates = rematesQ.data?.totalRemates ?? 0;
    const totalRematesPremios = rematesQ.data?.totalPremios ?? 0;

    const totalDepositos = movimientos
      .filter((m: any) => String(m.tipo || "").toLowerCase().includes("deposito") || String(m.tipo || "").toLowerCase().includes("reembolso"))
      .reduce((acc, m) => acc + Number(m.monto || 0), 0);

    const totalRetiros = movimientos
      .filter((m: any) => String(m.tipo || "").toLowerCase().includes("retiro"))
      .reduce((acc, m) => acc + Number(m.monto || 0), 0);

    const jugadasTotal = totalRemates + tfData.totalApostado + winData.totalJugado;
    const ganadasTotal = totalRematesPremios + tfData.totalPremios + winData.totalPremios;
    const perdidasTotal = jugadasTotal > ganadasTotal ? jugadasTotal - ganadasTotal : 0;
    
    const saldoNeto = (totalDepositos + ganadasTotal) - (totalRetiros + jugadasTotal);
    const leDebe = saldoCartera < 0 || saldoNeto < 0;

    return {
      depositos: totalDepositos,
      retiros: totalRetiros,
      rematesJugados: totalRemates,
      rematesGanados: totalRematesPremios,
      tfJugado: tfData.totalApostado,
      tfGanado: tfData.totalPremios,
      winJugado: winData.totalJugado,
      winGanado: winData.totalPremios,
      jugadas: jugadasTotal,
      ganadas: ganadasTotal,
      perdidas: perdidasTotal,
      saldoNeto,
      leDebe,
    };
  }, [movimientos, tfData, winData, saldoCartera, rematesQ.data]);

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

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-2xl space-y-5 pt-4">
        
        <AppNav title="Control de Jugadores" subtitle="Panel del Banquero" />

        <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-[#00ff66] uppercase">Fecha de Consulta:</Label>
              <Input
                type="date"
                value={fechaConsulta}
                onChange={(e) => setFechaConsulta(e.target.value)}
                className="h-10 bg-black border-[#00ff66]/60 text-white font-bold text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-[#00ff66] uppercase">Seleccionar Jugador:</Label>
              <select
                value={selectedPlayerId}
                onChange={(e) => setSelectedPlayerId(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#00ff66]/60 bg-black px-3 text-xs font-bold text-white focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
              >
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name ?? p.email} (Saldo: Bs. {bs(Number(p.balance))})
                  </option>
                ))}
              </select>
            </div>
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
                  <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">Jugador: {nombreJugadorActivo}</span>
                  <strong className={`text-sm sm:text-base font-black uppercase ${resumenJugador.leDebe ? "text-rose-400" : "text-[#00ff66]"}`}>
                    {resumenJugador.leDebe ? "⚠️ LE DEBE AL BANQUERO" : "✅ SALDO A FAVOR / AL DÍA"}
                  </strong>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] uppercase tracking-wider font-bold block text-slate-300">Movimiento Neto:</span>
                <span className={`text-sm sm:text-base font-black font-mono ${resumenJugador.saldoNeto >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>
                  Bs. {bs(resumenJugador.saldoNeto)}
                </span>
              </div>
            </div>

            {rematesQ.error && <p className="text-sm text-destructive">No se pudieron cargar los remates: {rematesQ.error.message}</p>}
            <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div 
                onClick={() => setShowDepositosModal(true)}
                className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-emerald-400 transition-all"
              >
                <div className="flex items-center justify-between text-emerald-400 mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Depósitos</span>
                  <ArrowDownCircle className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-emerald-300 truncate">
                  Bs. {bs(resumenJugador.depositos)}
                </span>
              </div>

              <div 
                onClick={() => setShowRetirosModal(true)}
                className="rounded-2xl border-2 border-rose-500/60 bg-rose-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-rose-400 transition-all"
              >
                <div className="flex items-center justify-between text-rose-400 mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Retiros</span>
                  <ArrowUpCircle className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-rose-300 truncate">
                  Bs. {bs(resumenJugador.retiros)}
                </span>
              </div>

              <div 
                onClick={() => setShowTablaFijaModal(true)}
                className="rounded-2xl border-2 border-amber-500/60 bg-amber-950/20 p-3.5 flex flex-col justify-between cursor-pointer hover:border-amber-400 transition-all"
              >
                <div className="flex items-center justify-between text-amber-400 mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Jugadas</span>
                  <Ticket className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-amber-300 truncate">
                  Bs. {bs(resumenJugador.jugadas)}
                </span>
              </div>

              <div 
                onClick={() => setShowTablaFijaModal(true)}
                className="rounded-2xl border-2 border-[#00ff66]/80 bg-[#00ff66]/10 p-3.5 flex flex-col justify-between cursor-pointer hover:border-[#00ff66] transition-all"
              >
                <div className="flex items-center justify-between text-[#00ff66] mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Ganadas</span>
                  <Trophy className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-[#00ff66] truncate">
                  Bs. {bs(resumenJugador.ganadas)}
                </span>
              </div>

              <div className="rounded-2xl border-2 border-orange-500/60 bg-orange-950/20 p-3.5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-orange-400 mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Pérdidas</span>
                  <TrendingDown className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-orange-300 truncate">
                  Bs. {bs(resumenJugador.perdidas)}
                </span>
              </div>

              <div className="rounded-2xl border-2 border-cyan-400 bg-cyan-950/30 p-3.5 flex flex-col justify-between col-span-2 sm:col-span-1">
                <div className="flex items-center justify-between text-cyan-300 mb-1">
                  <span className="text-[11px] font-black uppercase tracking-wider">Movimiento Neto</span>
                  <Wallet className="h-5 w-5" />
                </div>
                <span className="text-base sm:text-lg font-black font-mono text-cyan-200 truncate">
                  Bs. {bs(resumenJugador.saldoNeto)}
                </span>
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff66]/30 pb-3 pt-2">
              <h3 className="text-sm font-black text-white uppercase tracking-tight">Desglose y Accesos Rápidos:</h3>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setShowRematesModal(true)} size="sm" className="bg-orange-500 text-black font-black text-xs uppercase h-8">
                  <Flame className="h-3.5 w-3.5 mr-1" /> Remates
                </Button>
                <Button onClick={() => setShowTablaFijaModal(true)} size="sm" className="bg-[#00ff66] text-black font-black text-xs uppercase h-8">
                  <Ticket className="h-3.5 w-3.5 mr-1" /> Tabla Fija
                </Button>
                <Button onClick={() => setShowWinModal(true)} size="sm" className="bg-cyan-400 text-black font-black text-xs uppercase h-8">
                  <Tv className="h-3.5 w-3.5 mr-1" /> Win
                </Button>
                <Button onClick={() => setShowAuditoriaModal(true)} size="sm" className="bg-purple-600 hover:bg-purple-700 text-white font-black text-xs uppercase h-8">
                  <Database className="h-3.5 w-3.5 mr-1" /> Auditoría SQL
                </Button>
              </div>
            </div>
          </>
        ) : (
          <p className="text-center text-slate-400 py-10">No hay jugadores disponibles.</p>
        )}

      </div>

      {showDepositosModal && selectedPlayerId && (
        <PlayerDepositosModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowDepositosModal(false)} />
      )}
      {showRetirosModal && selectedPlayerId && (
        <PlayerRetirosModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowRetirosModal(false)} />
      )}
      {showRematesModal && selectedPlayerId && (
        <PlayerRematesModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowRematesModal(false)} />
      )}
      {showTablaFijaModal && selectedPlayerId && (
        <PlayerTablaFijaModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowTablaFijaModal(false)} />
      )}
      {showWinModal && selectedPlayerId && (
        <PlayerWinModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowWinModal(false)} />
      )}
      {showAuditoriaModal && selectedPlayerId && (
        <PlayerAuditoriaSqlModal playerId={selectedPlayerId} playerName={nombreJugadorActivo} fecha={fechaConsulta} onClose={() => setShowAuditoriaModal(false)} />
      )}
    </main>
  );
}
