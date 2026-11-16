/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Calendar, ArrowLeft, Lock, Eye, Ticket as TicketIcon, Flame, Tv, MessageCircle, User } from "lucide-react";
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
  const [selectedGlobalPlayerId, setSelectedGlobalPlayerId] = useState<string>("todos");
  const [showPlayerReportModal, setShowPlayerReportModal] = useState(false);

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
        .select("id, race_number, status, track, race_date, premio_tabla, close_at")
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
          premioTabla: Number(r.premio_tabla ?? 1000),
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
    queryKey: ["monitorear-horses-tickets-v4", carreraActualObj?.id],
    refetchInterval: 5000,
    queryFn: async () => {
      if (!carreraActualObj) return [];

      const premioBaseTabla = Number(carreraActualObj.premio_tabla ?? 1000);

      const { data: horsesData, error: errHorses } = await supabase
        .from("horses")
        .select("id, number, name, retired, multiplier")
        .eq("race_id", carreraActualObj.id)
        .order("number", { ascending: true });

      if (errHorses) throw errHorses;

      const { data: ticketsData, error: errTickets } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, player_name, code, amount, multiplier, status, payout, created_at")
        .eq("race_id", carreraActualObj.id);

      if (errTickets) throw errTickets;

      const ticketsList = ticketsData ?? [];

      const resultado = (horsesData ?? []).map((horse) => {
        const estaRetirado = horse.retired === true;

        const ticketsHorse = ticketsList.filter(
          (t) => String(t.horse_id) === String(horse.id) && t.status !== "cancelled" && t.status !== "anulado"
        );

        const montoVendido = estaRetirado ? 0 : ticketsHorse.reduce((sum, t) => sum + Number(t.amount ?? 0), 0);

        const expuesto = estaRetirado
          ? 0
          : ticketsHorse.reduce((sum, t) => {
              const cantTablas = Number(t.multiplier ?? 1);
              return sum + cantTablas * premioBaseTabla;
            }, 0);

        return {
          ...horse,
          numero: horse.number,
          nombre: horse.name,
          factor: Number(horse.multiplier || 0),
          retirado: estaRetirado,
          montoVendido,
          expuesto,
          ticketsCount: ticketsHorse.length,
        };
      });

      return resultado;
    },
  });

  const totalVendidoTablaFija = listaEjemplares.reduce((acc, h) => acc + h.montoVendido, 0);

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
          to="/monitorear"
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
        
        {/* SELECT DE JUGADORES AFUERA (GLOBAL) */}
        <div className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-5 shadow-[0_0_25px_rgba(0,255,102,0.15)] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:flex-1 space-y-1.5">
            <Label className="text-xs uppercase font-black text-[#00ff66] flex items-center gap-1.5">
              <User className="h-4 w-4" /> Seleccionar Jugador para Reporte General en Vivo
            </Label>
            <select
              value={selectedGlobalPlayerId}
              onChange={(e) => {
                setSelectedGlobalPlayerId(e.target.value);
                if (e.target.value !== "todos") {
                  setShowPlayerReportModal(true);
                }
              }}
              className="h-12 w-full rounded-xl border border-[#00ff66]/60 bg-black px-4 text-sm text-white font-mono font-bold focus:border-[#00ff66] focus:outline-none"
            >
              <option value="todos">👥 Selecciona un jugador para ver su reporte por WhatsApp...</option>
              {allPlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name || p.email}
                </option>
              ))}
            </select>
          </div>

          {selectedGlobalPlayerId !== "todos" && (
            <Button
              onClick={() => setShowPlayerReportModal(true)}
              className="w-full sm:w-auto h-12 px-6 mt-auto bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black uppercase text-xs shadow-[0_0_15px_rgba(0,255,102,0.3)]"
            >
              Ver Reporte Detallado
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.1)]">
            <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66] block mb-2">
              1. Selecciona la Fecha de la Jornada
            </Label>
            <div className="relative">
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
              <p className="text-sm text-[#00ff66] animate-pulse">Buscando hipódromos...</p>
            ) : tracksDisponibles.length === 0 ? (
              <p className="text-sm text-slate-400">No hay carreras registradas para esta fecha.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {tracksDisponibles.map((trackName) => {
                  const isSelected = selectedTrack === trackName;
                  return (
                    <button
                      key={trackName}
                      onClick={() => setSelectedTrack(trackName)}
                      className={`px-4 py-2.5 rounded-xl border font-black transition-all text-sm ${
                        isSelected
                          ? "bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_15px_rgba(0,255,102,0.4)] scale-105"
                          : "bg-black text-white border-zinc-800 hover:border-[#00ff66]/60"
                      }`}
                    >
                      {trackName}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {selectedTrack && (
          <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <span className="text-xs font-black uppercase tracking-wider text-[#00ff66] block mb-3">
              3. Selecciona la Carrera — <span className="text-white">{selectedTrack}</span>
            </span>
            {carreras.length === 0 ? (
              <p className="text-sm text-slate-400">No hay carreras registradas para este hipódromo en esta fecha.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                {carreras.map((c) => {
                  const isSelected = Number(selectedCarreraNum) === Number(c.carreraNum);
                  return (
                    <button
                      key={c.id}
                      onClick={() => setSelectedCarreraNum(Number(c.carreraNum))}
                      className={`p-3 rounded-xl font-black transition-all border flex flex-col gap-1 text-center ${
                        isSelected
                          ? "bg-amber-400 text-black border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.5)] scale-105"
                          : "bg-black text-white border-zinc-800 hover:border-amber-400/60"
                      }`}
                    >
                      <span className="text-sm font-black">C{c.carreraNum}</span>
                      <span className="text-[10px] font-mono opacity-90">{bs(c.vendido)}</span>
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
                            premioTabla: Number(carreraActualObj?.premio_tabla ?? 1000),
                          })
                        }
                      />
                    ))}
                  </TableBody>
                  <TableFooter className="bg-black/90 border-t-2 border-[#00ff66]/60 text-white font-mono font-black text-sm sm:text-base">
                    <TableRow>
                      <TableCell colSpan={2} className="uppercase text-[#00ff66]">
                        TOTAL RECAUDADO EN TABLA FIJA:
                      </TableCell>
                      <TableCell className="text-right text-amber-400">{bs(totalVendidoTablaFija)}</TableCell>
                      <TableCell colSpan={2} className="text-right text-xs text-slate-400"></TableCell>
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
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

      {showPlayerReportModal && selectedGlobalPlayerId !== "todos" && (
        <PlayerReportModal
          playerId={selectedGlobalPlayerId}
          fecha={fecha}
          track={selectedTrack}
          players={allPlayers}
          onClose={() => setShowPlayerReportModal(false)}
        />
      )}
    </main>
  );
}

function HorseRowEditor({ horse, onVerTickets }: { horse: any; onVerTickets: () => void }) {
  const qc = useQueryClient();
  const [retirado, setRetirado] = useState<boolean>(horse.retirado);

  async function handleRetirarCaballo() {
    const nuevoVal = !retirado;
    if (!window.confirm(`¿Seguro que deseas ${nuevoVal ? "retirar" : "activar"} el ejemplar #${horse.numero} · ${horse.nombre}?`)) return;

    try {
      const { error: errUpd } = await supabase.from("horses").update({ retired: nuevoVal }).eq("id", horse.id);
      if (errUpd) throw errUpd;
      setRetirado(nuevoVal);
      toast.success(`Ejemplar #${horse.numero} actualizado`);
      void qc.invalidateQueries({ queryKey: ["monitorear-horses-tickets-v4"] });
    } catch (err: any) {
      toast.error("Error al actualizar: " + err.message);
    }
  }

  const montoColor = horse.montoVendido > 0 ? "text-[#00ff66]" : "text-slate-300";

  return (
    <TableRow className={`hover:bg-[#00ff66]/5 transition-colors ${retirado ? "opacity-50 bg-rose-950/20" : ""}`}>
      <TableCell className="font-black text-white text-lg">#{horse.numero}</TableCell>
      <TableCell className="font-bold text-slate-100 text-base">
        {horse.nombre}
        <div className="text-xs text-zinc-400 mt-0.5 font-mono">
          Factor: <span className="text-[#00ff66] font-bold">Bs {bs(horse.factor)}</span> · Expuesto: Bs {bs(horse.expuesto)}
        </div>
        {retirado && <span className="text-rose-500 text-xs font-black uppercase ml-2">[RETIRADO]</span>}
      </TableCell>
      <TableCell className={`text-right font-mono font-bold ${montoColor}`}>{bs(horse.montoVendido)}</TableCell>
      <TableCell className="text-center">
        <Button
          size="sm"
          variant="outline"
          onClick={handleRetirarCaballo}
          className={`h-10 px-4 font-bold text-xs uppercase ${
            retirado ? "bg-rose-600 text-white border-rose-500" : "bg-black text-slate-300 border-zinc-700"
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
          className="h-10 w-10 border-[#00ff66]/50 bg-black text-[#00ff66] hover:bg-[#00ff66] hover:text-black"
        >
          <Eye className="h-5 w-5" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

// MODAL DE REPORTE GENERAL CARRERA POR CARRERA PARA WHATSAPP
function PlayerReportModal({
  playerId,
  fecha,
  track,
  players,
  onClose,
}: {
  playerId: string;
  fecha: string;
  track: string;
  players: PlayerRow[];
  onClose: () => void;
}) {
  const playerObj = players.find((p) => p.id === playerId);
  const playerName = playerObj?.display_name || playerObj?.email || "Jugador";

  const reportQ = useQuery({
    queryKey: ["player-carrera-por-carrera-report", playerId, fecha, track],
    queryFn: async () => {
      // 1. Buscar carreras de la fecha y pista
      let racesQuery = supabase.from("races").select("id, race_number, track, premio_tabla").eq("race_date", fecha);
      if (track) racesQuery = racesQuery.eq("track", track);
      const { data: racesData, error: racesErr } = await racesQuery.order("race_number", { ascending: true });
      if (racesErr) throw racesErr;
      if (!racesData || racesData.length === 0) return [];

      const raceIds = racesData.map((r) => r.id);

      // 2. Buscar tickets del jugador en esas carreras
      const { data: ticketsData, error: tErr } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, amount, multiplier, status, payout, code, created_at")
        .eq("player_id", playerId)
        .in("race_id", raceIds);

      if (tErr) throw tErr;
      if (!ticketsData || ticketsData.length === 0) return [];

      // 3. Buscar caballos de esas carreras para los nombres
      const { data: horsesData, error: hErr } = await supabase
        .from("horses")
        .select("id, number, name")
        .in("race_id", raceIds);

      if (hErr) throw hErr;
      const horsesMap = new Map((horsesData ?? []).map((h) => [h.id, h]));

      // Agrupar por carrera
      const carrerasMap = new Map();
      racesData.forEach((r) => {
        carrerasMap.set(r.id, {
          raceNumber: r.race_number,
          track: r.track,
          premioTabla: Number(r.premio_tabla ?? 1000),
          tickets: [],
        });
      });

      ticketsData.forEach((t) => {
        if (t.status === "cancelled" || t.status === "anulado") return;
        const carreraInfo = carrerasMap.get(t.race_id);
        if (carreraInfo) {
          const horse = horsesMap.get(t.horse_id);
          carreraInfo.tickets.push({
            ...t,
            horseNumber: horse?.number ?? "?",
            horseName: horse?.name ?? "Desconocido",
          });
        }
      });

      // Retornar solo las carreras que tienen jugadas
      return Array.from(carrerasMap.values()).filter((c) => c.tickets.length > 0);
    },
  });

  const carrerasReporte = reportQ.data ?? [];

  // Calcular totales generales para los abuelos
  let totalGeneralJugado = 0;
  let totalGeneralPremios = 0;
  carrerasReporte.forEach((c) => {
    c.tickets.forEach((t: any) => {
      const cantTablas = Number(t.multiplier ?? 1);
      const pagoReal = Number(t.payout ?? 0);
      const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
      const estUpper = String(t.status || "").toUpperCase();
      const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

      totalGeneralJugado += Number(t.amount || 0);
      if (esGanador) totalGeneralPremios += pagoMostrar;
    });
  });

  // Resultado de la jornada para el abuelo (Premios ganados menos lo jugado)
  const resultadoTablaFija = totalGeneralPremios - totalGeneralJugado;

  const handleEnviarWhatsAppGlobal = () => {
    let msg = `🏇 *ESTADO DE CUENTA Y JUGADAS - SOLUTORRES* 🏇\n` +
              `👤 Jugador: ${playerName}\n` +
              `📅 Fecha: ${fecha} ${track ? `· Pista: ${track}` : ""}\n` +
              `🎯 Resultado Jornada: Bs. ${bs(resultadoTablaFija)}\n\n` +
              `🏁 *DETALLE CARRERA POR CARRERA:*\n`;

    carrerasReporte.forEach((c) => {
      msg += `\n📌 *${c.raceNumber}ª Carrera (${c.track})*\n`;
      c.tickets.forEach((t: any) => {
        const cantTablas = Number(t.multiplier ?? 1);
        const pagoReal = Number(t.payout ?? 0);
        const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
        const estUpper = String(t.status || "").toUpperCase();
        const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

        msg += `   • Caballo #${t.horseNumber} ${t.horseName}\n` +
               `     💵 Monto: Bs. ${bs(t.amount)} | 📌 ${cantTablas} Tabla(s)\n` +
               `     💰 Premio: Bs. ${bs(pagoMostrar)} | ${esGanador ? "🏆 GANADOR" : "Pendiente"}\n`;
      });
    });

    msg += `\n----------------------------\n` +
           `💰 *TOTAL JUGADO:* Bs. ${bs(totalGeneralJugado)}\n` +
           `🏆 *TOTAL PREMIOS:* Bs. ${bs(totalGeneralPremios)}\n` +
           `🎯 *RESULTADO JORNADA:* Bs. ${bs(resultadoTablaFija)}`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    toast.success("¡Reporte general generado para WhatsApp!");
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66]/70 text-white font-mono shadow-[0_0_40px_rgba(0,255,102,0.25)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg sm:text-xl font-black text-[#00ff66] flex items-center gap-2">
              <TicketIcon className="h-6 w-6" /> Reporte General — {playerName}
            </DialogTitle>
            <div className="flex items-center gap-2 mt-1 text-xs">
              <span className="text-slate-400">Jornada: {fecha} {track ? `· ${track}` : ""}</span>
              <span className={`px-2.5 py-0.5 rounded-full border font-bold ${resultadoTablaFija >= 0 ? "text-[#00ff66] bg-emerald-950/60 border-emerald-500/40" : "text-rose-400 bg-rose-950/60 border-rose-500/40"}`}>
                Resultado: Bs. {bs(resultadoTablaFija)}
              </span>
            </div>
          </div>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Cargando jugadas carrera por carrera...</p>
        ) : carrerasReporte.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No se encontraron jugadas registradas para este jugador en esta fecha.</p>
        ) : (
          <div className="space-y-4 mt-3">
            <Button
              onClick={handleEnviarWhatsAppGlobal}
              className="w-full bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase text-xs h-12 shadow-[0_0_20px_rgba(37,211,102,0.3)] flex items-center justify-center gap-2"
            >
              <MessageCircle className="h-5 w-5 fill-black" /> 📱 Enviar Reporte Completo por WhatsApp
            </Button>

            {carrerasReporte.map((c: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-[#00ff66]/30 bg-black p-4 space-y-3">
                <h3 className="text-sm font-black text-amber-400 uppercase border-b border-[#00ff66]/20 pb-1">
                  🏁 {c.raceNumber}ª Carrera ({c.track})
                </h3>
                <div className="space-y-2.5">
                  {c.tickets.map((t: any, tIdx: number) => {
                    const cantTablas = Number(t.multiplier ?? 1);
                    const pagoReal = Number(t.payout ?? 0);
                    const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * c.premioTabla;
                    const estUpper = String(t.status || "").toUpperCase();
                    const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(estUpper);

                    return (
                      <div key={tIdx} className="rounded-lg bg-zinc-950 p-3 border border-zinc-800 space-y-1 text-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-[#00ff66] text-sm">
                            🐎 Caballo #${t.horseNumber} {t.horseName}
                          </span>
                          <span className={`font-black uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-400"}`}>
                            {esGanador ? "🏆 GANADOR" : t.status || "Pendiente"}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-slate-300 pt-1 font-mono">
                          <div>Monto Apostado: <strong className="text-white">Bs. {bs(t.amount)}</strong></div>
                          <div>Tablas: <strong className="text-cyan-300">{cantTablas} Tabla(s)</strong></div>
                          <div className="col-span-2">Premio: <strong className="text-amber-300">Bs. {bs(pagoMostrar)}</strong></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TOTALES Y RESULTADO NETO ABAJO AL LADO DEL BOTÓN CERRAR VENTANA */}
        <div className="border-t border-[#00ff66]/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Jugado: <strong className="text-amber-400">Bs. {bs(totalGeneralJugado)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalGeneralPremios)}</strong></div>
            <div>Resultado Jornada: <strong className={`font-black text-sm ${resultadoTablaFija >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultadoTablaFija)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black h-11 px-6 uppercase text-xs">
            Cerrar Ventana
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TicketDetalleModal({ modalInfo, players, onClose }: { modalInfo: any; players: PlayerRow[]; onClose: () => void }) {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("todos");
  const premioBaseTabla = Number(modalInfo.premioTabla ?? 1000);

  const ticketsQ = useQuery({
    queryKey: ["monitorear-tickets-seguro-v7", modalInfo.raceId, modalInfo.horseId],
    refetchInterval: 3000,
    queryFn: async () => {
      const { data: ticketsData, error: ticketsErr } = await supabase
        .from("tickets")
        .select("id, race_id, horse_id, player_id, player_name, code, amount, multiplier, status, payout, created_at")
        .eq("race_id", modalInfo.raceId)
        .eq("horse_id", modalInfo.horseId)
        .order("created_at", { ascending: false });

      if (ticketsErr) throw ticketsErr;
      return ticketsData ?? [];
    },
  });

  const ticketsList = ticketsQ.data ?? [];
  const ticketsFiltrados = ticketsList.filter((t) => selectedPlayerId === "todos" || String(t.player_id) === String(selectedPlayerId));

  const totalJugado = ticketsFiltrados.filter((t) => t.status !== "cancelled" && t.status !== "anulado").reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const totalPagadoPremios = ticketsFiltrados
    .filter((t) => ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(String(t.status || "").toUpperCase()))
    .reduce((sum, t) => sum + (Number(t.payout ?? 0) > 0 ? Number(t.payout) : Number(t.multiplier ?? 1) * premioBaseTabla), 0);
  const saldoNetoEjemplar = totalPagadoPremios - totalJugado;

  const handleEnviarMovimientosWhatsApp = async () => {
    if (selectedPlayerId === "todos") {
      toast.error("Selecciona un jugador específico.");
      return;
    }
    const playerObj = players.find((p) => p.id === selectedPlayerId);
    const playerName = playerObj?.display_name || playerObj?.email || "Jugador";

    let msg = `📋 *DETALLE APUESTAS - #${modalInfo.numero} ${modalInfo.nombre}*\n` +
              `👤 Jugador: ${playerName}\n` +
              `🏁 ${modalInfo.selectedTrack} · ${modalInfo.carreraNum}ª Carrera\n` +
              `💰 Jugado: Bs. ${bs(totalJugado)} | Premios: Bs. ${bs(totalPagadoPremios)}\n\n`;

    ticketsFiltrados.forEach((t: any, idx: number) => {
      const cantTablas = Number(t.multiplier ?? 1);
      const pagoReal = Number(t.payout ?? 0);
      const pagoMostrar = pagoReal > 0 ? pagoReal : cantTablas * premioBaseTabla;
      const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(String(t.status || "").toUpperCase());
      msg += `${idx + 1}. [${t.code || "TICKET"}] Monto: Bs. ${bs(t.amount)} | Tablas: ${cantTablas} | Premio: Bs. ${bs(pagoMostrar)} | ${esGanador ? "GANADOR" : "Pendiente"}\n`;
    });

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    toast.success("¡Enlace de WhatsApp generado!");
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66]/70 text-white font-mono shadow-[0_0_40px_rgba(0,255,102,0.25)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <DialogTitle className="text-lg sm:text-xl font-black text-[#00ff66] flex items-center gap-2">
            <TicketIcon className="h-6 w-6" /> Detalle — #{modalInfo.numero} {modalInfo.nombre}
          </DialogTitle>
        </DialogHeader>

        <div className="mt-3 rounded-xl border border-[#00ff66]/30 bg-black/80 p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="w-full sm:flex-1 space-y-1">
            <Label className="text-[10px] uppercase font-bold text-[#00ff66]">Filtrar por Jugador</Label>
            <select
              value={selectedPlayerId}
              onChange={(e) => setSelectedPlayerId(e.target.value)}
              className="h-10 w-full rounded-xl border border-[#00ff66]/40 bg-black px-3 text-xs text-white font-mono"
            >
              <option value="todos">👥 Todos los apostadores</option>
              {players.map((p) => (
                <option key={p.id} value={p.id}>{p.display_name || p.email}</option>
              ))}
            </select>
          </div>
          <Button
            onClick={handleEnviarMovimientosWhatsApp}
            disabled={selectedPlayerId === "todos"}
            className="w-full sm:w-auto h-10 mt-auto bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase text-xs flex items-center gap-2"
          >
            <MessageCircle className="h-4 w-4 fill-black" /> 📱 WhatsApp
          </Button>
        </div>

        {!ticketsQ.isLoading && ticketsFiltrados.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
            <div className="rounded-xl border-2 border-cyan-400 bg-black p-3 text-center">
              <span className="block text-[10px] uppercase text-cyan-300 font-bold">Jugado</span>
              <span className="font-black text-white text-lg">Bs. {bs(totalJugado)}</span>
            </div>
            <div className="rounded-xl border-2 border-rose-500 bg-black p-3 text-center">
              <span className="block text-[10px] uppercase text-rose-400 font-bold">Pagado</span>
              <span className="font-black text-rose-300 text-lg">Bs. {bs(totalPagadoPremios)}</span>
            </div>
            <div className="rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/10 p-3 text-center">
              <span className="block text-[10px] uppercase text-[#00ff66] font-bold">Resultado</span>
              <span className="font-black text-white text-lg">Bs. {bs(saldoNetoEjemplar)}</span>
            </div>
          </div>
        )}

        {ticketsQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Cargando...</p>
        ) : (
          <div className="space-y-4 mt-4">
            {ticketsFiltrados.length === 0 ? (
              <p className="text-center py-8 text-slate-400">No hay tickets registrados.</p>
            ) : (
              ticketsFiltrados.map((t: any) => {
                const player = players.find((pl) => pl.id === t.player_id);
                const playerName = t.player_name || player?.display_name || player?.email || "Apostador Taquilla";
                const cantTablas = Number(t.multiplier ?? 1);
                const pagoMostrar = Number(t.payout ?? 0) > 0 ? Number(t.payout) : cantTablas * premioBaseTabla;
                const esGanador = ["GANADOR", "WON", "COBRADO", "GANÓ"].includes(String(t.status || "").toUpperCase());

                return (
                  <div key={t.id} className="rounded-xl border border-[#00ff66]/30 bg-black p-4 space-y-2 text-xs">
                    <div className="flex justify-between border-b border-[#00ff66]/20 pb-2">
                      <span className="text-[#00ff66] font-bold">{t.code || "TICKET"} · {playerName}</span>
                      <span className={`font-black uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {esGanador ? "🏆 GANADOR" : t.status || "Pendiente"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>Monto: <strong>Bs. {bs(t.amount)}</strong></div>
                      <div>Tablas: <strong className="text-cyan-300">{cantTablas}</strong></div>
                      <div>Premio: <strong className="text-amber-300">Bs. {bs(pagoMostrar)}</strong></div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        <div className="border-t border-[#00ff66]/30 pt-4 flex justify-end">
          <Button onClick={onClose} className="bg-[#00ff66] text-black font-black h-11 px-8">Cerrar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
