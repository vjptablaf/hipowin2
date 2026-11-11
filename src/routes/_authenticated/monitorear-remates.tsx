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
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarreraId, setSelectedCarreraId] = useState<number | null>(null);
  const [remateJugadoresModal, setRemateJugadoresModal] = useState<any>(null);

  const { data: allPlayers = [] } = useQuery({
    queryKey: ["monitorear-remates-players"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email");
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  // Buscamos hipódromos disponibles a través de las carreras/programa o ricas de remates
  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    queryKey: ["monitorear-remates-hipodromos", fecha],
    queryFn: async () => {
      // Intentamos primero desde la tabla programa / races que tienen la fecha
      const { data: racesData } = await supabase
        .from("races")
        .select("track")
        .eq("race_date", fecha);

      const tracksFromRaces = (racesData ?? []).map((r) => String(r.track).trim());

      const { data: progData } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);

      const tracksFromProg = (progData ?? []).map((p) => String(p.idhip).trim());

      const ids = Array.from(new Set([...tracksFromRaces, ...tracksFromProg]));
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip, tipo")
        .or(`idhip.in.(${ids.map(i => `"${i}"`).join(',')}),nomhip.in.(${ids.map(i => `"${i}"`).join(',')})`)
        .eq("activo", true);

      if (error) {
        // Fallback si la consulta con .or da error: traer todos los activos
        const { data: fallbackData } = await supabase.from("hipodromos").select("idhip, nomhip, tipo").eq("activo", true);
        return fallbackData ?? [];
      }
      return (data ?? []).sort((a, b) => a.nomhip.localeCompare(b.nomhip));
    },
  });

  useEffect(() => {
    setSelectedHip("");
    setSelectedCarreraId(null);
  }, [fecha]);

  const hipodromoActual = hipodromos.find((h) => h.idhip.trim() === selectedHip.trim() || h.nomhip.trim() === selectedHip.trim());
  const nomHipodromo = hipodromoActual?.nomhip?.trim() || selectedHip;

  // Carreras disponibles basadas en 'races' para el hipódromo y fecha
  const { data: carreras = [] } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["monitorear-remates-carreras", selectedHip, fecha],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data: racesData, error: errRaces } = await supabase
        .from("races")
        .select("id, race_number, status, close_at")
        .eq("track", nomHipodromo)
        .eq("race_date", fecha)
        .order("race_number", { ascending: true });

      if (errRaces) throw errRaces;

      const raceIds = (racesData ?? []).map((r) => r.id);
      let rematesData: any[] = [];
      let detRematesData: any[] = [];

      if (raceIds.length > 0) {
        const { data: rems } = await supabase
          .from("remates")
          .select("id, carrera_id, retirado")
          .in("carrera_id", raceIds);
        rematesData = rems ?? [];

        const remateIds = rematesData.map((r) => r.id);
        if (remateIds.length > 0) {
          const { data: dets } = await supabase
            .from("det_remate")
            .select("remate_id, monto")
            .in("remate_id", remateIds);
          detRematesData = dets ?? [];
        }
      }

      const carrerasConResumen = (racesData ?? []).map((r) => {
        const remsCarrera = rematesData.filter((rems) => Number(rems.carrera_id) === Number(r.id));
        const remsIds = new Set(remsCarrera.map((rc) => rc.id));
        const detsCarrera = detRematesData.filter((d) => remsIds.has(d.remate_id));
        
        const vendido = detsCarrera.reduce((sum, d) => sum + Number(d.monto ?? 0), 0);

        return {
          ...r,
          carreraNum: r.race_number,
          vendido,
        };
      });

      return carrerasConResumen;
    },
  });

  useEffect(() => {
    setSelectedCarreraId(null);
  }, [selectedHip]);

  const carreraActualObj = carreras.find((c) => Number(c.id) === Number(selectedCarreraId));

  const { data: listaRemates = [], isLoading: loadingRemates } = useQuery({
    enabled: selectedCarreraId !== null,
    queryKey: ["monitorear-det-remates", selectedCarreraId],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data: rematesData, error: errRem } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", selectedCarreraId)
        .order("numero", { ascending: true });

      if (errRem) throw errRem;

      const remateIds = (rematesData ?? []).map((r) => r.id);
      let detRemates: any[] = [];
      if (remateIds.length > 0) {
        const { data: dets } = await supabase
          .from("det_remate")
          .select("*")
          .in("remate_id", remateIds);
        detRemates = dets ?? [];
      }

      const resultado = (rematesData ?? []).map((rem) => {
        const estaRetirado = rem.retirado === true;
        const pujasRemate = detRemates.filter((d) => d.remate_id === rem.id);
        const montoVendido = estaRetirado ? 0 : pujasRemate.reduce((sum, d) => sum + Number(d.monto ?? 0), 0);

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

      {/* BOTONES DE NAVEGACIÓN SUPERIORES PARA LOS VIEJITOS */}
      <div className="mx-auto max-w-6xl mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/carreras"
          className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-orange-500 font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
        </Link>

        <Link
          to="/monitorear"
          className="h-12 px-4 rounded-xl border border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/10 font-bold text-sm flex items-center justify-center gap-2 transition-all"
        >
          <Tv className="h-5 w-5 text-[#00ff66]" />
          <span className="uppercase tracking-wide">MONITOREAR TABLA FIJA</span>
        </Link>

        <Link
          to="/monitorear-remates"
          className="h-12 px-4 rounded-xl border-2 border-orange-500 bg-orange-500/20 text-orange-400 font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(249,115,22,0.3)] transition-all scale-[1.02]"
        >
          <Flame className="h-5 w-5 text-orange-400" />
          <span className="uppercase tracking-wide">🔥 MONITOREAR REMATES</span>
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
            2. Selecciona el Hipódromo ({hipodromos.length} disponibles)
          </span>
          {loadingHip ? (
            <p className="text-sm text-orange-400 animate-pulse">Buscando hipódromos activos...</p>
          ) : hipodromos.length === 0 ? (
            <p className="text-sm text-slate-400">No hay hipódromos con carreras para esta fecha.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {hipodromos.map((h) => {
                const isSelected = selectedHip === h.idhip || selectedHip === h.nomhip;
                return (
                  <button
                    key={h.idhip || h.nomhip}
                    onClick={() => setSelectedHip(h.nomhip.trim())}
                    className={`p-4 rounded-xl border text-left font-extrabold transition-all text-base sm:text-lg flex items-center justify-between ${
                      isSelected
                        ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.4)] scale-[1.02]"
                        : "bg-black text-white border-zinc-800 hover:border-orange-500/60"
                    }`}
                  >
                    <div>
                      <span>{h.nomhip.trim()}</span>
                      <span className="block text-[10px] opacity-80 mt-0.5">🔥 Módulo de Remates</span>
                    </div>
                    {isSelected && <span className="text-black font-black text-xl">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedHip && (
          <div className="rounded-2xl border border-orange-500/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(249,115,22,0.08)]">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
              3. Selecciona la Carrera — <span className="text-white">{nomHipodromo}</span>
            </span>
            {carreras.length === 0 ? (
              <p className="text-sm text-slate-400">No hay carreras registradas para este hipódromo en esta fecha.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {carreras.map((c) => {
                  const isSelected = Number(selectedCarreraId) === Number(c.id);
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCarreraId(Number(c.id))}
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

        {selectedCarreraId !== null && (
          <div className="rounded-2xl border-2 border-orange-500 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_30px_rgba(249,115,22,0.2)]">
            <div className="flex flex-wrap justify-between items-center mb-4 border-b border-orange-500/30 pb-3 gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                🔥 GRID DE REMATES — <span className="text-orange-400">{carreraActualObj?.carreraNum}ª CARRERA</span> ({nomHipodromo})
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
                          onVerJugadores={() =>
                            setRemateJugadoresModal({
                              remateId: rem.id,
                              numero: rem.numero,
                              nombre: rem.nombre,
                              nomHipodromo,
                              carreraNum: carreraActualObj?.carreraNum,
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
  onVerJugadores,
}: {
  remate: any;
  onVerJugadores: () => void;
}) {
  const qc = useQueryClient();
  const [retirado, setRetirado] = useState<boolean>(remate.retirado);

  async function handleRetirarRemate() {
    const nuevoVal = !retirado;
    if (
      !window.confirm(
        `¿Seguro que deseas ${nuevoVal ? "retirar" : "activar"} el remate #${remate.numero} · ${remate.nombre}? Si se retira, se reembolsará el dinero a los compradores en 'det_remate'.`
      )
    ) {
      return;
    }

    try {
      const { error: errUpd } = await supabase
        .from("remates")
        .update({ retirado: nuevoVal })
        .eq("id", remate.id);

      if (errUpd) throw errUpd;

      if (nuevoVal) {
        const { data: dets } = await supabase
          .from("det_remate")
          .select("id, player_id, monto")
          .eq("remate_id", remate.id);

        if (dets && dets.length > 0) {
          for (const d of dets) {
            if (d.player_id && Number(d.monto) > 0) {
              const { data: prof } = await supabase
                .from("profiles")
                .select("balance")
                .eq("id", d.player_id)
                .maybeSingle();

              const saldoActual = Number(prof?.balance ?? 0);
              await supabase
                .from("profiles")
                .update({ balance: saldoActual + Number(d.monto) })
                .eq("id", d.player_id);
            }
          }
        }
      }

      setRetirado(nuevoVal);
      toast.success(`Remate #${remate.numero} actualizado correctamente`);
      void qc.invalidateQueries({ queryKey: ["monitorear-det-remates"] });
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
    queryKey: ["monitorear-det-remate-pujas", modalInfo.remateId],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("det_remate")
        .select("*")
        .eq("remate_id", modalInfo.remateId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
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
              <span>{modalInfo.nomHipodromo} · {modalInfo.carreraNum}ª Carrera</span>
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
