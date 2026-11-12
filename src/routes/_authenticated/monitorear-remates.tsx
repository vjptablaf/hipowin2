/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Calendar, ArrowLeft, Lock, Unlock, Eye, Save, X, Ticket as TicketIcon, Clock, Flame, Tv } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { bs } from "@/lib/tabla";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/monitorear-remates")({
  head: () => ({
    meta: [
      { title: "Monitoreo de Remates — Tabla Fija" },
      { name: "description", content: "Monitoreo en tiempo real de remates, pujas y control de subastas hípicas." },
      { property: "og:title", content: "Monitoreo de Remates — Tabla Fija" },
      { property: "og:description", content: "Remates, pujas y totales por carrera." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MonitorearRematesPage,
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
};

function MonitorearRematesPage() {
  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedTrack, setSelectedTrack] = useState<string>("");
  const [selectedCarreraNum, setSelectedCarreraNum] = useState<number | null>(null);
  const [remateJugadoresModal, setRemateJugadoresModal] = useState<any>(null);

  const { data: allPlayers = [] } = useQuery({
    queryKey: ["monitorear-remates-players"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email");
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const { data: tracksDisponibles = [], isLoading: loadingTracks } = useQuery({
    queryKey: ["monitorear-remates-tracks", fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("races")
        .select("track")
        .eq("race_date", fecha);

      if (error) throw error;
      const unicos = Array.from(new Set((data ?? []).map((r) => String(r.track ?? "").trim()))).filter(Boolean);
      return unicos;
    },
  });

  useEffect(() => {
    setSelectedTrack("");
    setSelectedCarreraNum(null);
  }, [fecha]);

  const { data: carreras = [] } = useQuery({
    enabled: !!selectedTrack,
    queryKey: ["monitorear-remates-carreras", selectedTrack, fecha],
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    queryFn: async () => {
      const { data: racesData, error: errRaces } = await supabase
        .from("races")
        .select("id, race_number, status, track, race_date")
        .eq("track", selectedTrack)
        .eq("race_date", fecha)
        .order("race_number", { ascending: true });

      if (errRaces) throw errRaces;
      if (!racesData || racesData.length === 0) return [];

      // remates.carrera_id corresponde a programa.idprog (no a races.id)
      const { data: hips, error: errHips } = await supabase.from("hipodromos").select("idhip, nomhip, porc_ret_rem");
      if (errHips) throw errHips;
      const pista = selectedTrack.trim().toUpperCase();
      const idhips = (hips ?? [])
        .filter((h) => String(h.idhip).trim().toUpperCase() === pista || String(h.nomhip).trim().toUpperCase() === pista)
        .map((h) => h.idhip);
      if (!idhips.includes(selectedTrack)) idhips.push(selectedTrack);
      const { data: progs, error: errProgs } = await supabase
        .from("programa")
        .select("idprog, carrera, pote_casa, remate_cerrado")
        .in("idhip", idhips)
        .eq("fecha", fecha);
      if (errProgs) throw errProgs;
      const cerradaPorCarrera = new Map((progs ?? []).map((p) => [Number(p.carrera), p.remate_cerrado === true]));
      const idprogPorCarrera = new Map<number, number>();
      (progs ?? []).forEach((p) => idprogPorCarrera.set(Number(p.carrera), Number(p.idprog)));
      const raceIds = Array.from(idprogPorCarrera.values());
      const poteCasaPorCarrera = new Map<number, number>();
      (progs ?? []).forEach((p: any) => poteCasaPorCarrera.set(Number(p.carrera), Number(p.pote_casa ?? 0)));
      const hipSel = (hips ?? []).find((h: any) => idhips.includes(h.idhip));
      const porcRetRem = Number((hipSel as any)?.porc_ret_rem ?? 0);

      const { data: rems, error: errRems } = await supabase
        .from("remates")
        .select("id, carrera_id, retirado, precio1, precio2, precio3, precio4")
        .in("carrera_id", raceIds.length ? raceIds : [-1]);

      if (errRems) throw errRems;
      const rematesData = rems ?? [];
      const remateIds = rematesData.map((r) => r.id);

      let detRematesData: any[] = [];
      if (remateIds.length > 0) {
        const { data: dets, error: errDets } = await supabase
          .from("det_remate")
          .select("remate_id, monto")
          .in("remate_id", remateIds);
        if (errDets) throw errDets;
        detRematesData = dets ?? [];
      }

      const carrerasConResumen = racesData.map((r) => {
        const idprog = idprogPorCarrera.get(Number(r.race_number)) ?? null;
        const remsCarrera = rematesData.filter((rems) => idprog !== null && Number(rems.carrera_id) === idprog);
        const remsIds = new Set(remsCarrera.map((rc) => rc.id));
        const detsCarrera = detRematesData.filter((d) => remsIds.has(d.remate_id));
        
        const vendido = remsCarrera.reduce((sum, rc) => {
          if ((rc as any).retirado === true) return sum;
          const dets = detsCarrera.filter((d) => d.remate_id === rc.id);
          return sum + montoRemate(rc, dets, cerradaPorCarrera.get(Number(r.race_number)) === true);
        }, 0);

        return {
          ...r,
          carreraNum: r.race_number,
          idprog,
          remateCerrado: cerradaPorCarrera.get(Number(r.race_number)) === true,
          vendido,
          poteCasa: poteCasaPorCarrera.get(Number(r.race_number)) ?? 0,
          porcRetRem,
        };
      });

      return carrerasConResumen;
    },
  });

  useEffect(() => {
    setSelectedCarreraNum(null);
  }, [selectedTrack]);

  const carreraActualObj = carreras.find((c) => Number(c.carreraNum) === Number(selectedCarreraNum));

  const { data: listaRemates = [], isLoading: loadingRemates } = useQuery({
    enabled: selectedCarreraNum !== null && !!carreraActualObj,
    queryKey: ["monitorear-det-remates", carreraActualObj?.idprog, carreraActualObj?.remateCerrado],
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    queryFn: async () => {
      if (!carreraActualObj || carreraActualObj.idprog == null) return [];

      const { data: rematesData, error: errRem } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", carreraActualObj.idprog)
        .order("numero", { ascending: true });

      if (errRem) throw errRem;

      const remateIds = (rematesData ?? []).map((r) => r.id);
      let detRemates: any[] = [];
      if (remateIds.length > 0) {
        const { data: dets, error: errDets } = await supabase
          .from("det_remate")
          .select("*")
          .in("remate_id", remateIds);
        if (errDets) throw errDets;
        detRemates = dets ?? [];
      }

      const resultado = (rematesData ?? []).map((rem) => {
        const estaRetirado = rem.retirado === true;
        const detalles = detRemates.filter((d) => String(d.remate_id) === String(rem.id));
        const pujasRemate = pujasVigentes(rem, detalles, carreraActualObj.remateCerrado);
        const montoVendido = montoRemate(rem, detalles, carreraActualObj.remateCerrado);

        return {
          ...rem,
          montoVendido,
          pujasCount: pujasRemate.length,
        };
      });

      return resultado;
    },
  });

  const totalVendidoRemates = listaRemates.reduce((acc, r) => acc + r.montoVendido, 0);
  const porcRetResumen = Number((carreraActualObj as any)?.porcRetRem ?? 0);
  const retenidoResumen = Number((totalVendidoRemates * porcRetResumen / 100).toFixed(2));
  const repartirResumen = totalVendidoRemates - retenidoResumen;
  const quedoCasaResumen = Number((carreraActualObj as any)?.poteCasa ?? 0);
  const gananciaResumen = retenidoResumen + quedoCasaResumen;

  return (
    <main className="min-h-screen bg-black text-orange-400 font-mono px-3 sm:px-5 pb-20">
      <div className="my-6 text-center">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_0_10px_rgba(249,115,22,0.6)]">
          <span className="text-orange-500">●</span> MONITOREO DE REMATES EN VIVO
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-slate-400">
          Control táctil de subastas, pujas y retiros de remates
        </p>
      </div>

      {/* BOTONES DE NAVEGACIÓN SUPERIORES */}
      <div className="mx-auto max-w-6xl mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/carreras"
          className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-orange-500 font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
        </Link>

        <Link
          to="/monitorear_TABLA_FIJA"
          className="h-12 px-4 rounded-xl border border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/10 font-bold text-sm flex items-center justify-center gap-2 transition-all"
        >
          <Tv className="h-5 w-5 text-[#00ff66]" />
          <span className="uppercase tracking-wide">MONITOREAR TABLA FIJA</span>
        </Link>

        <Link
          to="/monitorear"
          className="h-12 px-4 rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,102,0.3)] transition-all"
        >
          <Tv className="h-5 w-5 text-[#00ff66]" />
          <span className="uppercase tracking-wide">MONITOREAR WIN</span>
        </Link>
      </div>

      <div className="mx-auto max-w-6xl space-y-6">
        <div className="rounded-2xl border border-amber-500/40 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(245,158,11,0.1)]">
          <Label className="text-xs font-bold uppercase tracking-wider text-amber-400 block mb-2">
            1. Selecciona la Fecha de la Jornada
          </Label>
          <div className="relative max-w-xs">
            <Input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="h-12 text-base bg-black border-amber-500/60 text-white font-bold focus:border-amber-400"
            />
            <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400 pointer-events-none" />
          </div>
        </div>

        <div className="rounded-2xl border border-orange-500/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(249,115,22,0.08)]">
          <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
            2. Selecciona el Hipódromo ({tracksDisponibles.length} disponibles)
          </span>
          {loadingTracks ? (
            <p className="text-sm text-orange-400 animate-pulse">Buscando hipódromos en carreras...</p>
          ) : tracksDisponibles.length === 0 ? (
            <p className="text-sm text-slate-400">No hay carreras registradas en 'races' para esta fecha.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {tracksDisponibles.map((trackName) => {
                const isSelected = selectedTrack === trackName;
                return (
                  <button
                    key={trackName}
                    onClick={() => setSelectedTrack(trackName)}
                    className={`p-4 rounded-xl border text-left font-extrabold transition-all text-base sm:text-lg flex items-center justify-between ${
                      isSelected
                        ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.4)] scale-[1.02]"
                        : "bg-black text-white border-zinc-800 hover:border-orange-500/60"
                    }`}
                  >
                    <div>
                      <span>{trackName}</span>
                      <span className="block text-[10px] opacity-80 mt-0.5">🔥 Módulo de Remates</span>
                    </div>
                    {isSelected && <span className="text-black font-black text-xl">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedTrack && (
          <div className="rounded-2xl border border-orange-500/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(249,115,22,0.08)]">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
              3. Selecciona la Carrera — <span className="text-white">{selectedTrack}</span>
            </span>
            {carreras.length === 0 ? (
              <p className="text-sm text-slate-400">No hay carreras registradas para este hipódromo en esta fecha.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {carreras.map((c) => {
                  const isSelected = Number(selectedCarreraNum) === Number(c.carreraNum);
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCarreraNum(Number(c.carreraNum))}
                      className={`p-3.5 rounded-2xl font-black transition-all border flex flex-col gap-1.5 text-left ${
                        isSelected
                          ? "bg-orange-500 text-black border-orange-400 shadow-[0_0_20px_rgba(249,115,22,0.5)] scale-[1.02]"
                          : "bg-black text-white border-zinc-800 hover:border-zinc-600"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-base sm:text-lg font-black tracking-wide">
                          {c.carreraNum}ª CARRERA
                        </span>
                        {c.status === "closed" && <Lock className="w-4 h-4 text-rose-500 shrink-0" />}
                      </div>

                      <div className={`p-2 rounded-lg border text-xs font-mono flex justify-between items-center ${
                        isSelected ? "bg-black/20 border-black/30 text-black" : "bg-zinc-950/80 border-zinc-800 text-orange-300"
                      }`}>
                        <span>Vendido Remates:</span>
                        <span className="font-bold">{bs(c.vendido)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {selectedCarreraNum !== null && (
          <div className="rounded-2xl border-2 border-orange-500 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_30px_rgba(249,115,22,0.2)]">
            <div className="flex flex-wrap justify-between items-center mb-4 border-b border-orange-500/30 pb-3 gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                🔥 GRID DE REMATES — <span className="text-orange-400">{selectedCarreraNum}ª CARRERA</span> ({selectedTrack})
              </h2>
            </div>

            {loadingRemates ? (
              <p className="py-12 text-center text-base text-orange-400 animate-pulse">
                Cargando remates y pujas en vivo...
              </p>
            ) : listaRemates.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                No hay remates registrados para esta carrera.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table className="w-full text-sm sm:text-base">
                    <TableHeader className="bg-black/80 border-b border-orange-500/40">
                      <TableRow>
                        <TableHead className="text-orange-400 font-black w-16">Nº</TableHead>
                        <TableHead className="text-orange-400 font-black">Ejemplar / Remate</TableHead>
                        <TableHead className="text-right text-orange-400 font-black">Monto Vendido (Puja)</TableHead>
                        <TableHead className="text-center text-orange-400 font-black w-32">Retirado</TableHead>
                        <TableHead className="text-center text-orange-400 font-black w-20">Pujas</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-orange-500/20">
                      {listaRemates.map((rem) => (
                        <RemateRowEditor
                          key={rem.id}
                          remate={rem}
                          remateCerrado={carreraActualObj?.remateCerrado === true}
                          onVerJugadores={() =>
                            setRemateJugadoresModal({
                              remateId: rem.id,
                              numero: rem.numero,
                              nombre: rem.nombre,
                              selectedTrack,
                              carreraNum: selectedCarreraNum,
                              remateCerrado: carreraActualObj?.remateCerrado === true,
                            })
                          }
                        />
                      ))}
                    </TableBody>
                    
                    <TableFooter className="bg-black/90 border-t-2 border-orange-500/60 text-white font-mono font-black text-sm sm:text-base">
                      <TableRow>
                        <TableCell colSpan={2} className="uppercase text-orange-400">TOTAL RECAUDADO EN REMATES:</TableCell>
                        <TableCell className="text-right text-amber-400">{bs(totalVendidoRemates)}</TableCell>
                        <TableCell colSpan={2} className="text-right text-xs text-slate-400"></TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  {[
                    { t: "JUGADO", v: totalVendidoRemates },
                    { t: `RETENIDO (${porcRetResumen}%)`, v: retenidoResumen },
                    { t: "REPARTIR", v: repartirResumen },
                    { t: "QUEDÓ EN CASA", v: quedoCasaResumen },
                    { t: "GANANCIA", v: gananciaResumen },
                  ].map((x) => (
                    <div key={x.t} className="rounded-lg border border-orange-500/40 bg-black/60 p-2">
                      <span className="block text-[10px] uppercase text-slate-400 font-bold">{x.t}</span>
                      <span className="font-black text-amber-400">{bs(x.v)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {remateJugadoresModal && (
        <RemateJugadoresModal
          modalInfo={remateJugadoresModal}
          players={allPlayers}
          onClose={() => setRemateJugadoresModal(null)}
        />
      )}
    </main>
  );
}

function RemateRowEditor({
  remate,
  remateCerrado,
  onVerJugadores,
}: {
  remate: any;
  remateCerrado: boolean;
  onVerJugadores: () => void;
}) {
  const qc = useQueryClient();
  const [retirado, setRetirado] = useState<boolean>(remate.retirado);

  useEffect(() => {
    setRetirado(remate.retirado === true);
  }, [remate.retirado]);

  // Mismo proceso que remates.tsx al retirar un ejemplar
  async function handleRetirarRemate() {
    const nuevoVal = !retirado;
    const msg = nuevoVal
      ? `¿Retirar al ejemplar #${remate.numero} ${remate.nombre}? Su tabla quedará en 0 y se reembolsará el dinero si el remate ya estaba cerrado.`
      : `¿Seguro que deseas activar el remate #${remate.numero} · ${remate.nombre}?`;
    if (!window.confirm(msg)) return;

    try {
      if (!nuevoVal) {
        const { error } = await supabase.from("remates").update({ retirado: false }).eq("id", remate.id);
        if (error) throw error;
        setRetirado(false);
        toast.success(`Remate #${remate.numero} actualizado correctamente`);
      } else {
        const { error: retErr } = await supabase
          .from("remates")
          .update({ retirado: true, precio1: 0, apostador1: "CASA" })
          .eq("id", remate.id);
        if (retErr) throw retErr;

        let reembolsos = 0;
        if (remateCerrado) {
          const precio = Number(remate.precio1) || 0;
          const rawKey = String(remate.apostador1 || "").trim();
          if (precio > 0 && rawKey && rawKey.toUpperCase() !== "CASA") {
            const { data: perfilesList } = await supabase.from("profiles").select("id, display_name, email, balance");
            const upperKey = rawKey.toUpperCase();
            const resolved = (perfilesList || []).find((p: any) =>
              String(p.id || "").trim().toUpperCase() === upperKey ||
              String(p.email || "").trim().toUpperCase() === upperKey ||
              String(p.display_name || "").trim().toUpperCase() === upperKey
            );
            if (resolved) {
              const { data: freshProf } = await supabase.from("profiles").select("balance").eq("id", resolved.id).single();
              const saldoActual = Number(freshProf?.balance) || 0;
              await supabase.from("profiles").update({ balance: saldoActual + precio }).eq("id", resolved.id);
              try {
                await supabase.from("movimientos").insert({
                  player_id: resolved.id,
                  tipo: "reembolso",
                  monto: precio,
                  descripcion: `Reembolso por retiro de ejemplar #${remate.numero} ${remate.nombre}`,
                  created_at: new Date().toISOString(),
                } as any);
              } catch (e) {
                console.warn("No se insertó reembolso en movimientos:", e);
              }
              reembolsos++;
            }
          }
        }
        setRetirado(true);
        toast.success(remateCerrado ? `Ejemplar #${remate.numero} retirado con ${reembolsos} reembolso.` : `Ejemplar #${remate.numero} retirado.`);
      }
      void qc.invalidateQueries({ queryKey: ["monitorear-det-remates"] });
      void qc.invalidateQueries({ queryKey: ["monitorear-remates-carreras"] });
      void qc.invalidateQueries({ queryKey: ["monitorear-det-remate-pujas"] });
      void qc.invalidateQueries({ queryKey: ["remates-admin"] });
      void qc.invalidateQueries({ queryKey: ["remates-carreras"] });
      void qc.invalidateQueries({ queryKey: ["remates-rol"] });
    } catch (err: any) {
      toast.error("Error al actualizar el remate: " + err.message);
    }
  }

  const montoColor = remate.montoVendido > 0 ? "text-blue-400" : "text-slate-300";

  return (
    <TableRow className={`hover:bg-orange-500/5 transition-colors ${retirado ? "opacity-50 bg-rose-950/20" : ""}`}>
      <TableCell className="font-black text-white text-lg">#{remate.numero}</TableCell>
      <TableCell className="font-bold text-slate-100 text-base">
        {remate.nombre}
        {retirado && <span className="ml-2 text-rose-500 text-xs font-black uppercase">[RETIRADO]</span>}
      </TableCell>

      <TableCell className={`text-right font-mono font-bold ${montoColor}`}>
        {bs(remate.montoVendido)}
      </TableCell>

      <TableCell className="text-center">
        <Button
          size="sm"
          variant="outline"
          onClick={handleRetirarRemate}
          className={`h-10 px-4 font-bold text-xs uppercase ${
            retirado
              ? "bg-rose-600 text-white border-rose-500 shadow-[0_0_10px_rgba(225,29,72,0.4)]"
              : "bg-black text-slate-300 border-zinc-700 hover:border-rose-500"
          }`}
        >
          {retirado ? "RETIRADO" : "ACTIVO"}
        </Button>
      </TableCell>

      <TableCell className="text-center">
        <Button
          size="icon"
          variant="outline"
          onClick={onVerJugadores}
          className="h-10 w-10 border-orange-500/50 bg-black text-orange-400 hover:bg-orange-500 hover:text-black shadow-[0_0_10px_rgba(249,115,22,0.2)]"
          title="Ver compradores / pujas de este remate"
        >
          <Eye className="h-5 w-5" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

// Mientras el remate está abierto, las pujas viven en remates.precio1..4 / apostador1..4.
function montoPujasRemate(rem: any): number {
  return [1, 2, 3, 4].reduce((sum, t) => sum + Number(rem?.[`precio${t}`] ?? 0), 0);
}

function pujasDesdeRemate(rem: any): any[] {
  if (!rem) return [];
  return [1, 2, 3, 4]
    .filter((t) => Number(rem[`precio${t}`] ?? 0) > 0)
    .map((t) => ({ id: `${rem.id}-p${t}`, player_id: null, apostador: rem[`apostador${t}`], tabla: `p${t}`, monto: Number(rem[`precio${t}`]), created_at: rem.created_at }));
}

// El detalle histórico no debe reemplazar las pujas actuales mientras el remate esté abierto.
function pujasVigentes(rem: any, detalles: any[], cerrado: boolean): any[] {
  if (rem?.retirado === true) return [];
  return cerrado && detalles.length > 0 ? detalles : pujasDesdeRemate(rem);
}

function montoRemate(rem: any, detalles: any[], cerrado: boolean): number {
  return pujasVigentes(rem, detalles, cerrado).reduce((sum, p) => sum + Number(p.monto ?? 0), 0);
}

function RemateJugadoresModal({
  modalInfo,
  players,
  onClose,
}: {
  modalInfo: any;
  players: PlayerRow[];
  onClose: () => void;
}) {
  const pujasQ = useQuery({
    queryKey: ["monitorear-det-remate-pujas", modalInfo.remateId, modalInfo.remateCerrado],
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("det_remate")
        .select("*")
        .eq("remate_id", modalInfo.remateId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      const { data: rem, error: errRem } = await supabase.from("remates").select("*").eq("id", modalInfo.remateId).maybeSingle();
      if (errRem) throw errRem;
      return pujasVigentes(rem, data ?? [], modalInfo.remateCerrado === true);
    },
  });

  const pujasList = pujasQ.data ?? [];
  const totalRecaudadoRemate = pujasList.reduce((sum, p) => sum + Number(p.monto || 0), 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border border-orange-500/50 text-white font-mono">
        <DialogHeader className="border-b border-orange-500/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg font-black text-orange-400 flex items-center gap-2">
              <TicketIcon className="h-5 w-5" /> Compradores de Remate — #{modalInfo.numero} {modalInfo.nombre}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
              <span>{modalInfo.selectedTrack} · {modalInfo.carreraNum}ª Carrera</span>
            </div>
          </div>
        </DialogHeader>

        {!pujasQ.isLoading && !pujasQ.isError && pujasList.length > 0 && (
          <div className="mt-4 p-3 rounded-xl border border-orange-500/30 bg-black text-center text-xs sm:text-sm">
            <span className="block text-[10px] uppercase text-slate-400 font-bold">Total Recaudado en este Remate</span>
            <span className="font-black text-amber-400 text-lg">{bs(totalRecaudadoRemate)}</span>
          </div>
        )}

        {pujasQ.isLoading ? (
          <p className="py-8 text-center text-orange-400 animate-pulse">Cargando compradores de este remate...</p>
        ) : pujasQ.isError ? (
          <div className="py-8 text-center text-rose-400 space-y-2">
            <p>Error al cargar los datos: {pujasQ.error.message}</p>
            <Button variant="outline" onClick={() => void pujasQ.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-4">
            <Table>
              <TableHeader className="bg-black/60 border-b border-orange-500/30">
                <TableRow>
                  <TableHead className="text-orange-400">Comprador / Apostador</TableHead>
                  <TableHead className="text-orange-400">Tabla</TableHead>
                  <TableHead className="text-right text-orange-400">Monto</TableHead>
                  <TableHead className="text-orange-400">Hora</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-orange-500/15 text-xs sm:text-sm">
                {pujasList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-slate-400">
                      No hay compradores registrados para este remate.
                    </TableCell>
                  </TableRow>
                ) : (
                  pujasList.map((p) => {
                    const player = players.find((pl) => pl.id === p.player_id);
                    const playerName = player?.display_name || player?.email || p.apostador || "Comprador Taquilla";
                    return (
                      <TableRow key={p.id} className="hover:bg-orange-500/5">
                        <TableCell className="font-bold text-slate-200">{playerName}</TableCell>
                        <TableCell className="text-orange-300">{p.tabla || "N/D"}</TableCell>
                        <TableCell className="text-right font-mono font-bold text-amber-400">{bs(Number(p.monto || 0))}</TableCell>
                        <TableCell className="text-slate-400">
                          {p.created_at ? new Date(p.created_at).toLocaleTimeString("es-VE", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit" }) : "N/D"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="border-t border-orange-500/30 pt-4 flex justify-end">
          <Button
            onClick={onClose}
            className="bg-orange-500 hover:bg-orange-600 text-black font-bold h-10 px-6"
          >
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
