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

export const Route = createFileRoute("/_authenticated/monitorear_TABLA_FIJA")({
  head: () => ({
    meta: [
      { title: "Monitoreo de Tabla Fija — Win / Place / Show" },
      { name: "description", content: "Monitoreo en tiempo real de apuestas de tabla fija, taquilla y control de carreras." },
    ],
  }),
  component: MonitorearTablaFijaPage,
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

function MonitorearTablaFijaPage() {
  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedTrack, setSelectedTrack] = useState<string>("");
  const [selectedCarreraNum, setSelectedCarreraNum] = useState<number | null>(null);
  const [ticketDetalleModal, setTicketDetalleModal] = useState<any>(null);

  const { data: allPlayers = [] } = useQuery({
    queryKey: ["monitorear-players"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email");
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const { data: tracksDisponibles = [], isLoading: loadingTracks } = useQuery({
    queryKey: ["monitorear-tracks", fecha],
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
    queryKey: ["monitorear-carreras", selectedTrack, fecha],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data: racesData, error: errRaces } = await supabase
        .from("races")
        .select("id, race_number, status, track, race_date")
        .eq("track", selectedTrack)
        .eq("race_date", fecha)
        .order("race_number", { ascending: true });

      if (errRaces) throw errRaces;
      if (!racesData || racesData.length === 0) return [];

      const raceIds = racesData.map((r) => r.id);

      const { data: ticketsData } = await supabase
        .from("tickets")
        .select("id, race_id, amount, status")
        .in("race_id", raceIds);

      const ticketsList = ticketsData ?? [];

      const carrerasConResumen = racesData.map((r) => {
        const ticketsCarrera = ticketsList.filter((t) => String(t.race_id) === String(r.id));
        const vendido = ticketsCarrera
          .filter((t) => t.status !== "cancelled" && t.status !== "anulado")
          .reduce((sum, t) => sum + Number(t.amount ?? 0), 0);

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
    setSelectedCarreraNum(null);
  }, [selectedTrack]);

  const carreraActualObj = carreras.find((c) => Number(c.carreraNum) === Number(selectedCarreraNum));

  const { data: listaEjemplares = [], isLoading: loadingEjemplares } = useQuery({
    enabled: selectedCarreraNum !== null && !!carreraActualObj,
    queryKey: ["monitorear-horses-tickets", carreraActualObj?.id],
    refetchInterval: 5000,
    queryFn: async () => {
      if (!carreraActualObj) return [];

      const { data: horsesData, error: errHorses } = await supabase
        .from("horses")
        .select("id, number, name, scratch")
        .eq("race_id", carreraActualObj.id)
        .order("number", { ascending: true });

      if (errHorses) throw errHorses;

      const { data: ticketsData } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, user_id, amount, bet_type, status, created_at, tabla")
        .eq("race_id", carreraActualObj.id);

      const ticketsList = ticketsData ?? [];

      const resultado = (horsesData ?? []).map((horse) => {
        const estaRetirado = horse.scratch === true;
        const ticketsHorse = ticketsList.filter(
          (t) => String(t.horse_id) === String(horse.id) && t.status !== "cancelled" && t.status !== "anulado"
        );
        const montoVendido = estaRetirado ? 0 : ticketsHorse.reduce((sum, t) => sum + Number(t.amount ?? 0), 0);

        return {
          ...horse,
          numero: horse.number,
          nombre: horse.name,
          retirado: estaRetirado,
          montoVendido,
          ticketsCount: ticketsHorse.length,
        };
      });

      return resultado;
    },
  });

  const totalJugado = listaEjemplares.reduce((acc, h) => acc + h.montoVendido, 0);
  const retenido = totalJugado * 0.20;
  const repartido = totalJugado - retenido;
  const quedoEnCasa = retenido * 0.50;
  const ganancia = retenido - quedoEnCasa;

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="my-6 text-center">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]">
          <span className="text-[#00ff66]">●</span> MONITOREO DE TABLA FIJA (WIN) EN VIVO
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-slate-400">
          Control táctil de apuestas, taquilla y movimientos de tabla fija
        </p>
      </div>

      {/* BOTONES DE NAVEGACIÓN SUPERIORES */}
      <div className="mx-auto max-w-6xl mb-6 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/carreras"
          className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-[#00ff66] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
        </Link>

        <Link
          to="/monitorear_TABLA_FIJA"
          className="h-12 px-4 rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,102,0.3)] transition-all"
        >
          <Tv className="h-5 w-5 text-[#00ff66]" />
          <span className="uppercase tracking-wide">MONITOREAR WIN</span>
        </Link>

        <Link
          to="/monitorear-remates"
          className="h-12 px-4 rounded-xl border border-orange-500/40 bg-black text-orange-400 hover:bg-orange-500/10 font-bold text-sm flex items-center justify-center gap-2 transition-all"
        >
          <Flame className="h-5 w-5 text-orange-400" />
          <span className="uppercase tracking-wide">MONITOREAR REMATES</span>
        </Link>
      </div>

      <div className="mx-auto max-w-6xl space-y-6">
        <div className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.1)]">
          <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66] block mb-2">
            1. Selecciona la Fecha de la Jornada
          </Label>
          <div className="relative max-w-xs">
            <Input
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="h-12 text-base bg-black border-[#00ff66]/60 text-white font-bold focus:border-[#00ff66]"
            />
            <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-5 w-5 text-[#00ff66] pointer-events-none" />
          </div>
        </div>

        <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <span className="text-xs font-black uppercase tracking-wider text-[#00ff66] block mb-3">
            2. Selecciona el Hipódromo ({tracksDisponibles.length} disponibles)
          </span>
          {loadingTracks ? (
            <p className="text-sm text-[#00ff66] animate-pulse">Buscando hipódromos en carreras...</p>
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
                        ? "bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.4)] scale-[1.02]"
                        : "bg-black text-white border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div>
                      <span>{trackName}</span>
                      <span className="block text-[10px] opacity-80 mt-0.5">🟢 Módulo Tabla Fija</span>
                    </div>
                    {isSelected && <span className="text-black font-black text-xl">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {selectedTrack && (
          <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <span className="text-xs font-black uppercase tracking-wider text-[#00ff66] block mb-3">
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
                          ? "bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.5)] scale-[1.02]"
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
                        isSelected ? "bg-black/20 border-black/30 text-black" : "bg-zinc-950/80 border-zinc-800 text-[#00ff66]"
                      }`}>
                        <span>Vendido Win:</span>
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
          <div className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-4 sm:p-6 shadow-[0_0_30px_rgba(0,255,102,0.2)]">
            <div className="flex flex-wrap justify-between items-center mb-4 border-b border-[#00ff66]/30 pb-3 gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                🟢 GRID DE EJEMPLARES (WIN) — <span className="text-[#00ff66]">{selectedCarreraNum}ª CARRERA</span> ({selectedTrack})
              </h2>
            </div>

            {loadingEjemplares ? (
              <p className="py-12 text-center text-base text-[#00ff66] animate-pulse">
                Cargando ejemplares y apuestas en vivo...
              </p>
            ) : listaEjemplares.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-400">
                No hay ejemplares registrados para esta carrera.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <Table className="w-full text-sm sm:text-base">
                    <TableHeader className="bg-black/80 border-b border-[#00ff66]/40">
                      <TableRow>
                        <TableHead className="text-[#00ff66] font-black w-16">Nº</TableHead>
                        <TableHead className="text-[#00ff66] font-black">Ejemplar</TableHead>
                        <TableHead className="text-right text-[#00ff66] font-black">Monto Apostado (Win)</TableHead>
                        <TableHead className="text-center text-[#00ff66] font-black w-32">Estado</TableHead>
                        <TableHead className="text-center text-[#00ff66] font-black w-20">Tickets</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-[#00ff66]/20">
                      {listaEjemplares.map((horse) => (
                        <HorseRowEditor
                          key={horse.id}
                          horse={horse}
                          onVerTickets={() =>
                            setTicketDetalleModal({
                              horseId: horse.id,
                              numero: horse.numero,
                              nombre: horse.nombre,
                              selectedTrack,
                              carreraNum: selectedCarreraNum,
                              raceId: carreraActualObj?.id,
                            })
                          }
                        />
                      ))}
                    </TableBody>
                    
                    <TableFooter className="bg-black/90 border-t-2 border-[#00ff66]/60 text-white font-mono text-xs sm:text-sm">
                      <TableRow>
                        <TableCell className="text-[#00ff66] font-black">
                          JUGADO: <span className="block text-amber-400 font-bold">{bs(totalJugado)}</span>
                        </TableCell>
                        <TableCell className="text-[#00ff66] font-black">
                          RETENIDO: <span className="block text-amber-400 font-bold">{bs(retenido)}</span>
                        </TableCell>
                        <TableCell className="text-[#00ff66] font-black text-right">
                          REPARTIDO: <span className="block text-amber-400 font-bold">{bs(repartido)}</span>
                        </TableCell>
                        <TableCell className="text-[#00ff66] font-black text-center">
                          QUEDO EN CASA: <span className="block text-amber-400 font-bold">{bs(quedoEnCasa)}</span>
                        </TableCell>
                        <TableCell className="text-[#00ff66] font-black text-right">
                          GANANCIA: <span className="block text-amber-400 font-bold">{bs(ganancia)}</span>
                        </TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {ticketDetalleModal && (
        <TicketDetalleModal
          modalInfo={ticketDetalleModal}
          players={allPlayers}
          onClose={() => setTicketDetalleModal(null)}
        />
      )}
    </main>
  );
}

function HorseRowEditor({
  horse,
  onVerTickets,
}: {
  horse: any;
  onVerTickets: () => void;
}) {
  const qc = useQueryClient();
  const [retirado, setRetirado] = useState<boolean>(horse.retirado);

  async function handleRetirarCaballo() {
    const nuevoVal = !retirado;
    if (
      !window.confirm(
        `¿Seguro que deseas ${nuevoVal ? "retirar" : "activar"} el ejemplar #${horse.numero} · ${horse.nombre}?`
      )
    ) {
      return;
    }

    try {
      const { error: errUpd } = await supabase
        .from("horses")
        .update({ scratch: nuevoVal })
        .eq("id", horse.id);

      if (errUpd) throw errUpd;

      setRetirado(nuevoVal);
      toast.success(`Ejemplar #${horse.numero} actualizado correctamente`);
      void qc.invalidateQueries({ queryKey: ["monitorear-horses-tickets"] });
    } catch (err: any) {
      toast.error("Error al actualizar el ejemplar: " + err.message);
    }
  }

  const montoColor = horse.montoVendido > 0 ? "text-[#00ff66]" : "text-slate-300";

  return (
    <TableRow className={`hover:bg-[#00ff66]/5 transition-colors ${retirado ? "opacity-50 bg-rose-950/20" : ""}`}>
      <TableCell className="font-black text-white text-lg">#{horse.numero}</TableCell>
      <TableCell className="font-bold text-slate-100 text-base">
        {horse.nombre}
        {retirado && <span className="ml-2 text-rose-500 text-xs font-black uppercase">[RETIRADO]</span>}
      </TableCell>

      <TableCell className={`text-right font-mono font-bold ${montoColor}`}>
        {bs(horse.montoVendido)}
      </TableCell>

      <TableCell className="text-center">
        <Button
          size="sm"
          variant="outline"
          onClick={handleRetirarCaballo}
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
          onClick={onVerTickets}
          className="h-10 w-10 border-[#00ff66]/50 bg-black text-[#00ff66] hover:bg-[#00ff66] hover:text-black shadow-[0_0_10px_rgba(0,255,102,0.2)]"
          title="Ver tickets / apuestas de este ejemplar"
        >
          <Eye className="h-5 w-5" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function TicketDetalleModal({
  modalInfo,
  players,
  onClose,
}: {
  modalInfo: any;
  players: PlayerRow[];
  onClose: () => void;
}) {
  const ticketsQ = useQuery({
    queryKey: ["monitorear-tickets-detalle", modalInfo.raceId, modalInfo.horseId],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("*")
        .eq("race_id", modalInfo.raceId)
        .eq("horse_id", modalInfo.horseId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const ticketsList = ticketsQ.data ?? [];
  const totalRecaudadoEjemplar = ticketsList
    .filter((t) => t.status !== "cancelled" && t.status !== "anulado")
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border border-[#00ff66]/50 text-white font-mono">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg font-black text-[#00ff66] flex items-center gap-2">
              <TicketIcon className="h-5 w-5" /> Tickets de Ejemplar — #{modalInfo.numero} {modalInfo.nombre}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
              <span>{modalInfo.selectedTrack} · {modalInfo.carreraNum}ª Carrera</span>
            </div>
          </div>
        </DialogHeader>

        {!ticketsQ.isLoading && !ticketsQ.isError && ticketsList.length > 0 && (
          <div className="mt-4 p-3 rounded-xl border border-[#00ff66]/30 bg-black text-center text-xs sm:text-sm">
            <span className="block text-[10px] uppercase text-slate-400 font-bold">Total Recaudado en este Ejemplar</span>
            <span className="font-black text-amber-400 text-lg">{bs(totalRecaudadoEjemplar)}</span>
          </div>
        )}

        {ticketsQ.isLoading ? (
          <p className="py-8 text-center text-[#00ff66] animate-pulse">Cargando tickets de este ejemplar...</p>
        ) : ticketsQ.isError ? (
          <div className="py-8 text-center text-rose-400 space-y-2">
            <p>Error al cargar los datos: {ticketsQ.error.message}</p>
            <Button variant="outline" onClick={() => void ticketsQ.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-4">
            <Table>
              <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                <TableRow>
                  <TableHead className="text-[#00ff66]">Apostador / Usuario</TableHead>
                  <TableHead className="text-[#00ff66]">Tabla</TableHead>
                  <TableHead className="text-right text-[#00ff66]">Monto</TableHead>
                  <TableHead className="text-[#00ff66]">Hora</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-[#00ff66]/15 text-xs sm:text-sm">
                {ticketsList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-8 text-slate-400">
                      No hay tickets registrados para este ejemplar.
                    </TableCell>
                  </TableRow>
                ) : (
                  ticketsList.map((t) => {
                    const player = players.find((pl) => pl.id === t.user_id);
                    const playerName = player?.display_name || player?.email || t.apostador || "Apostador Taquilla";
                    return (
                      <TableRow key={t.id} className="hover:bg-[#00ff66]/5">
                        <TableCell className="font-bold text-slate-200">{playerName}</TableCell>
                        <TableCell className="text-[#00ff66]">{t.tabla || "N/D"}</TableCell>
                        <TableCell className="text-right font-mono font-bold text-amber-400">{bs(Number(t.amount || 0))}</TableCell>
                        <TableCell className="text-slate-400">
                          {t.created_at ? new Date(t.created_at).toLocaleTimeString("es-VE", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit" }) : "N/D"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="border-t border-[#00ff66]/30 pt-4 flex justify-end">
          <Button
            onClick={onClose}
            className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-bold h-10 px-6"
          >
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
