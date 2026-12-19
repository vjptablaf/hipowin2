// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/neonClient";
import { Calendar, ArrowLeft, Lock, Unlock, Eye, Save, Ticket as TicketIcon, Clock, Flame, Tv, User, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { bs } from "@/lib/tabla";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/monitorear")({
  head: () => ({
    meta: [
      { title: "Monitoreo Hípico — Tabla Fija" },
      { name: "description", content: "Monitoreo en tiempo real de ejemplares, dividendos y control de apuestas." },
    ],
  }),
  component: MonitorearPage,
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

function tieneModalidadActiva(val: any): boolean {
  return val === 1 || val === true || String(val) === "1";
}

function MonitorearPage() {
  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<number | null>(null);
  const [caballoTicketsModal, setCaballoTicketsModal] = useState<any>(null);
  const [selectedGlobalPlayerId, setSelectedGlobalPlayerId] = useState<string>("todos");
  const [showPlayerReportModal, setShowPlayerReportModal] = useState(false);

  const { data: userFlags = { win: false, tabla: false, remate: false, dupleta: false }, isLoading: loadingFlags } = useQuery({
    queryKey: ["monitorear-user-modalidades"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data: authData } = await supabase.auth.getUser();
      const uid = String(authData?.user?.id ?? "").trim();
      if (!uid) {
        return { win: false, tabla: false, remate: false, dupleta: false };
      }

      const { data, error } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta")
        .eq("id", uid)
        .maybeSingle();

      if (error || !data) {
        return { win: false, tabla: false, remate: false, dupleta: false };
      }

      return {
        win: tieneModalidadActiva(data.win),
        tabla: tieneModalidadActiva(data.tabla),
        remate: tieneModalidadActiva(data.remate),
        dupleta: tieneModalidadActiva(data.dupleta),
      };
    },
  });

  const puedeWin = userFlags.win;
  const puedeTabla = userFlags.tabla;
  const puedeRemate = userFlags.remate;

  const { data: allPlayers = [] } = useQuery({
    enabled: puedeWin,
    queryKey: ["monitorear-players"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email");
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    enabled: puedeWin,
    queryKey: ["monitorear-hipodromos", fecha],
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
        .select("idhip, nomhip, tipo")
        .in("idhip", ids)
        .eq("activo", true);

      if (error) throw error;
      return (data ?? []).sort((a, b) => a.nomhip.localeCompare(b.nomhip));
    },
  });

  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera(null);
  }, [fecha]);

  const { data: carreras = [] } = useQuery({
    enabled: puedeWin && !!selectedHip,
    queryKey: ["monitorear-carreras-con-apuestas", selectedHip, fecha],
    refetchInterval: 5000,
    queryFn: async () => {
      const strHip = selectedHip.trim();
      const { data: progData, error: errProg } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, bloquea_ok")
        .eq("idhip", strHip)
        .eq("fecha", fecha);

      if (errProg) throw errProg;

      const { data: apuestasData } = await supabase
        .from("apuestas_win")
        .select("carrera, monto, monto_pagar, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha);

      const carrerasConResumen = (progData ?? []).map((c) => {
        const cNum = Number(c.carrera);
        const apCarrera = (apuestasData ?? []).filter((a) => Number(a.carrera) === cNum && a.status !== "cancelled");
        const jugado = apCarrera.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagado = apCarrera.reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldo = jugado - pagado;

        return {
          ...c,
          carreraNum: cNum,
          jugado,
          pagado,
          saldo,
        };
      });

      return carrerasConResumen.sort((a, b) => a.carreraNum - b.carreraNum);
    },
  });

  useEffect(() => {
    setSelectedCarrera(null);
  }, [selectedHip]);

  const hipodromoActual = hipodromos.find((h) => h.idhip.trim() === selectedHip.trim());
  const esSoloWin = Number(hipodromoActual?.tipo) === 0;

  const carreraActualObj = carreras.find((c) => Number(c.carreraNum) === Number(selectedCarrera));
  const horaCarrera = carreraActualObj?.hora || "N/D";

  const { data: caballos = [], isLoading: loadingCaballos } = useQuery({
    enabled: puedeWin && !!selectedHip && selectedCarrera !== null && !!fecha,
    queryKey: ["monitorear-detprog-caballos", selectedHip, fecha, selectedCarrera],
    refetchInterval: 5000,
    queryFn: async () => {
      const strHip = selectedHip.trim();
      const nCarrera = Number(selectedCarrera);

      const { data: detProg, error: errDet } = await supabase
        .from("detprog")
        .select("*")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (errDet) throw errDet;

      const { data: apuestasWin } = await supabase
        .from("apuestas_win")
        .select("nroejem, monto, monto_pagar, modalidad, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      const lista = (detProg ?? []).map((ins) => {
        const nroClean = String(ins.nroejem).trim();
        const estaRetirado = ins.ret_ok === true;

        const ejApuestas = (apuestasWin ?? []).filter(
          (a) => String(a.nroejem).trim() === nroClean && a.status !== "cancelled"
        );

        const winApuestas = ejApuestas.filter((a) => !a.modalidad || String(a.modalidad).toLowerCase() === "win");
        const jugadoWin = estaRetirado ? 0 : winApuestas.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagadoWin = estaRetirado ? 0 : winApuestas.filter((a) => String(a.status || "").toLowerCase() === "ganador" || String(a.status || "").toLowerCase() === "won").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldoWin = jugadoWin - pagadoWin;

        const placeApuestas = ejApuestas.filter((a) => String(a.modalidad).toLowerCase() === "place");
        const jugadoPlace = estaRetirado ? 0 : placeApuestas.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagadoPlace = estaRetirado ? 0 : placeApuestas.filter((a) => String(a.status || "").toLowerCase() === "ganador" || String(a.status || "").toLowerCase() === "won").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldoPlace = jugadoPlace - pagadoPlace;

        const showApuestas = ejApuestas.filter((a) => String(a.modalidad).toLowerCase() === "show");
        const jugadoShow = estaRetirado ? 0 : showApuestas.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagadoShow = estaRetirado ? 0 : showApuestas.filter((a) => String(a.status || "").toLowerCase() === "ganador" || String(a.status || "").toLowerCase() === "won").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldoShow = jugadoShow - pagadoShow;

        const divganVal = ins.divgan ?? ins.div_gan ?? ins.div_ganador ?? ins.div_fijo ?? 0;
        const divplaceVal = ins.divplace ?? ins.div_place ?? ins.place ?? 0;
        const divshowVal = ins.divshow ?? ins.div_show ?? ins.show ?? 0;

        return {
          id: ins.id,
          nroejem: ins.nroejem,
          nombreeje: ins.nombreeje,
          div_fijo: ins.div_fijo ?? 0,
          divgan: divganVal,
          divplace: divplaceVal,
          divshow: divshowVal,
          ret_ok: estaRetirado,
          bloquea_ok: ins.bloquea_ok ?? false,
          jugadoWin,
          saldoWin,
          jugadoPlace,
          saldoPlace,
          jugadoShow,
          saldoShow,
        };
      });

      return lista.sort((a, b) => Number(a.nroejem) - Number(b.nroejem));
    },
  });

  const totalJugadoWin = caballos.reduce((acc, c) => acc + c.jugadoWin, 0);
  const totalJugadoPlace = caballos.reduce((acc, c) => acc + c.jugadoPlace, 0);
  const totalJugadoShow = caballos.reduce((acc, c) => acc + c.jugadoShow, 0);

  const nomHipodromo = hipodromoActual?.nomhip?.trim() || selectedHip;

  const activeNavCount = [puedeWin, puedeTabla, puedeRemate].filter(Boolean).length;
  const navColsClass =
    activeNavCount >= 3
      ? "sm:grid-cols-4"
      : activeNavCount === 2
      ? "sm:grid-cols-3"
      : activeNavCount === 1
      ? "sm:grid-cols-2"
      : "sm:grid-cols-1";

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="my-6 text-center">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]">
          <span className="text-amber-400">●</span> MONITOREO HÍPICO EN VIVO
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-slate-400">
          Control táctil extremo de dividendos, retiros y bloqueos
        </p>
      </div>

      <div className="mx-auto max-w-6xl space-y-6">
        {/* BOTONES DE NAVEGACIÓN CONDICIONADOS POR PROFILE.WIN, PROFILE.TABLA Y PROFILE.REMATE */}
        <div className={`grid grid-cols-1 ${navColsClass} gap-3`}>
          <Link
            to="/admin"
            className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-[#00ff66] font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="uppercase tracking-wide">VOLVER</span>
          </Link>

          {puedeWin && (
            <Link
              to="/apuestas-hipicas"
              className="h-12 px-4 rounded-xl border-2 border-amber-400 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(251,191,36,0.25)] transition-all"
            >
              <TicketIcon className="h-5 w-5 text-amber-300" />
              <span className="uppercase tracking-wide">🏆 MONITOREAR GANADORES</span>
            </Link>
          )}

          {puedeTabla && (
            <Link
              to="/monitorear_TABLA_FIJA"
              className="h-12 px-4 rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,102,0.3)] transition-all scale-[1.02]"
            >
              <Tv className="h-5 w-5 text-[#00ff66]" />
              <span className="uppercase tracking-wide">🟢 MONITOREAR TABLA FIJA</span>
            </Link>
          )}

          {puedeRemate && (
            <Link
              to="/monitorear-remates"
              className="h-12 px-4 rounded-xl border-2 border-orange-500 bg-orange-500/20 text-orange-400 hover:bg-orange-500/30 font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(249,115,22,0.3)] transition-all"
            >
              <Flame className="h-5 w-5 text-orange-400" />
              <span className="uppercase tracking-wide">🔥 MONITOREAR REMATES</span>
            </Link>
          )}
        </div>

        {loadingFlags ? (
          <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-6 text-center text-sm text-[#00ff66] animate-pulse">
            Verificando modalidades habilitadas...
          </div>
        ) : !puedeWin ? (
          <div className="rounded-2xl border border-amber-500/40 bg-[#060a08] p-6 text-center space-y-2">
            <p className="text-sm font-black uppercase text-amber-400">
              Monitoreo WIN / Place / Show deshabilitado para este usuario
            </p>
            <p className="text-xs text-slate-400">
              Usa los accesos superiores habilitados para tu cuenta.
            </p>
          </div>
        ) : (
          <>
            {/* SELECT DE JUGADORES AFUERA (GLOBAL PARA LOS VIEJITOS) */}
            <div className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-5 shadow-[0_0_25px_rgba(0,255,102,0.15)] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="w-full sm:flex-1 space-y-1.5">
                <Label className="text-xs uppercase font-black text-[#00ff66] flex items-center gap-1.5">
                  <User className="h-4 w-4" /> Seleccionar Jugador para Reporte General por WhatsApp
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
                  <option value="todos">👥 Selecciona un abuelo / jugador para ver su reporte...</option>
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

            <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
              <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
                2. Selecciona el Hipódromo ({hipodromos.length} disponibles)
              </span>
              {loadingHip ? (
                <p className="text-sm text-[#00ff66] animate-pulse">Buscando hipódromos activos...</p>
              ) : hipodromos.length === 0 ? (
                <p className="text-sm text-slate-400">No hay programas ni hipódromos activos para esta fecha.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {hipodromos.map((h) => {
                    const isSelected = selectedHip === h.idhip;
                    const isWinOnly = Number(h.tipo) === 0;
                    return (
                      <button
                        key={h.idhip}
                        onClick={() => setSelectedHip(h.idhip)}
                        className={`p-4 rounded-xl border text-left font-extrabold transition-all text-base sm:text-lg flex items-center justify-between ${
                          isSelected
                            ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.4)] scale-[1.02]"
                            : "bg-black text-white border-zinc-800 hover:border-[#00ff66]/60"
                        }`}
                      >
                        <div>
                          <span>{h.nomhip.trim()}</span>
                          <span className="block text-[10px] opacity-80 mt-0.5">
                            {isWinOnly ? "⭐ Solo WIN (Tipo 0)" : "🏇 WIN / PLACE / SHOW"}
                          </span>
                        </div>
                        {isSelected && <span className="text-black font-black text-xl">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedHip && (
              <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
                <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
                  3. Selecciona la Carrera — <span className="text-white">{nomHipodromo}</span> {esSoloWin && <span className="text-cyan-400 font-bold">[MODO SOLO WIN]</span>}
                </span>
                {carreras.length === 0 ? (
                  <p className="text-sm text-slate-400">No hay carreras registradas para este hipódromo.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {carreras.map((c) => {
                      const isSelected = selectedCarrera === Number(c.carreraNum);
                      const saldoEsNegativo = c.saldo < 0;
                      return (
                        <button
                          key={c.idprog}
                          onClick={() => setSelectedCarrera(Number(c.carreraNum))}
                          className={`p-3.5 rounded-2xl font-black transition-all border flex flex-col gap-1.5 text-left ${
                            isSelected
                              ? "bg-emerald-500 text-black border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.5)] scale-[1.02]"
                              : "bg-black text-white border-zinc-800 hover:border-zinc-600"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-base sm:text-lg font-black tracking-wide">
                              {c.carreraNum}ª CARRERA {c.hora && <span className="text-xs opacity-80 font-normal">({c.hora})</span>}
                            </span>
                            {c.bloquea_ok && <Lock className="w-4 h-4 text-rose-500 shrink-0" />}
                          </div>

                          <div className={`grid grid-cols-3 gap-1 text-[11px] font-mono p-1.5 rounded-lg border ${
                            isSelected ? "bg-black/20 border-black/30 text-black" : "bg-zinc-950/80 border-zinc-800"
                          }`}>
                            <div>
                              <span className="block opacity-70 text-[9px] uppercase">Jugado</span>
                              <span className="font-bold">{bs(c.jugado)}</span>
                            </div>
                            <div>
                              <span className="block opacity-70 text-[9px] uppercase">Pagado</span>
                              <span className="font-bold">{bs(c.pagado)}</span>
                            </div>
                            <div>
                              <span className="block opacity-70 text-[9px] uppercase">Saldo</span>
                              <span className={`font-black ${
                                isSelected
                                  ? (saldoEsNegativo ? "text-rose-700" : "text-blue-900")
                                  : (saldoEsNegativo ? "text-rose-500" : "text-cyan-400")
                              }`}>
                                {bs(c.saldo)}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {selectedHip && selectedCarrera !== null && (
              <div className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-4 sm:p-6 shadow-[0_0_30px_rgba(0,255,102,0.2)]">
                <div className="flex flex-wrap justify-between items-center mb-4 border-b border-[#00ff66]/30 pb-3 gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-white">
                    🐎 GRID TÁCTICO — <span className="text-[#00ff66]">{selectedCarrera}ª CARRERA</span> ({nomHipodromo})
                  </h2>
                  <span className="text-xs bg-[#00ff66]/10 border border-[#00ff66]/40 text-[#00ff66] px-3 py-1 rounded-full font-bold">
                    {esSoloWin ? "Modalidad: Solo WIN (tipo 0)" : "Modalidad: WIN / PLACE / SHOW"}
                  </span>
                </div>

                {loadingCaballos ? (
                  <p className="py-12 text-center text-base text-[#00ff66] animate-pulse">
                    Cargando ejemplares y ventas reales...
                  </p>
                ) : caballos.length === 0 ? (
                  <p className="py-12 text-center text-sm text-slate-400">
                    No hay ejemplares inscritos (detprog) para esta carrera.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table className="w-full text-sm sm:text-base">
                      <TableHeader className="bg-black/80 border-b border-[#00ff66]/40">
                        <TableRow>
                          <TableHead className="text-[#00ff66] font-black w-16">Nº</TableHead>
                          <TableHead className="text-[#00ff66] font-black">Ejemplar</TableHead>
                          <TableHead className="text-center text-[#00ff66] font-black w-32">Div. Fijo</TableHead>
                          <TableHead className="text-right text-[#00ff66] font-black">Win</TableHead>
                          {!esSoloWin && (
                            <>
                              <TableHead className="text-right text-[#00ff66] font-black">Place</TableHead>
                              <TableHead className="text-right text-[#00ff66] font-black">Show</TableHead>
                            </>
                          )}
                          <TableHead className="text-center text-[#00ff66] font-black w-28">Retirado</TableHead>
                          <TableHead className="text-center text-[#00ff66] font-black w-28">Bloqueado</TableHead>
                          <TableHead className="text-center text-[#00ff66] font-black w-16">Jugadores</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-[#00ff66]/20">
                        {caballos.map((cab) => (
                          <CaballoRowEditor
                            key={cab.id}
                            caballo={cab}
                            selectedHip={selectedHip}
                            fecha={fecha}
                            selectedCarrera={selectedCarrera}
                            esSoloWin={esSoloWin}
                            onVerJugadores={() =>
                              setCaballoTicketsModal({
                                hip: selectedHip.trim(),
                                fecha,
                                carrera: selectedCarrera,
                                nro: cab.nroejem,
                                ejemplar: cab.nombreeje,
                                nomHipodromo,
                                horaCarrera,
                                divgan: cab.divgan,
                                divplace: cab.divplace,
                                divshow: cab.divshow,
                              })
                            }
                          />
                        ))}
                      </TableBody>

                      <TableFooter className="bg-black/90 border-t-2 border-[#00ff66]/60 text-white font-mono font-black text-sm sm:text-base">
                        <TableRow>
                          <TableCell colSpan={3} className="uppercase text-[#00ff66]">TOTALES DE VENTAS:</TableCell>
                          <TableCell className="text-right text-amber-400">{bs(totalJugadoWin)}</TableCell>
                          {!esSoloWin && (
                            <>
                              <TableCell className="text-right text-cyan-300">{bs(totalJugadoPlace)}</TableCell>
                              <TableCell className="text-right text-cyan-300">{bs(totalJugadoShow)}</TableCell>
                            </>
                          )}
                          <TableCell colSpan={3} className="text-right text-xs text-slate-400"></TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {caballoTicketsModal && (
        <CaballoJugadoresModal
          modalInfo={caballoTicketsModal}
          players={allPlayers}
          onClose={() => setCaballoTicketsModal(null)}
        />
      )}

      {showPlayerReportModal && selectedGlobalPlayerId !== "todos" && (
        <PlayerReportModal
          playerId={selectedGlobalPlayerId}
          fecha={fecha}
          hipId={selectedHip}
          players={allPlayers}
          onClose={() => setShowPlayerReportModal(false)}
        />
      )}
    </main>
  );
}

function CaballoRowEditor({
  caballo,
  selectedHip,
  fecha,
  selectedCarrera,
  esSoloWin,
  onVerJugadores,
}: {
  caballo: any;
  selectedHip: string;
  fecha: string;
  selectedCarrera: number;
  esSoloWin: boolean;
  onVerJugadores: () => void;
}) {
  const qc = useQueryClient();
  const [divFijo, setDivFijo] = useState(String(caballo.div_fijo ?? 0));
  const [retOk, setRetOk] = useState<boolean>(caballo.ret_ok);
  const [bloqueaOk, setBloqueaOk] = useState<boolean>(caballo.bloquea_ok);

  const actualizarCampo = useMutation({
    mutationFn: async (payload: { div_fijo?: number; ret_ok?: boolean; bloquea_ok?: boolean }) => {
      const { error } = await supabase.from("detprog").update(payload).eq("id", caballo.id);
      if (error) throw error;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["monitorear-detprog-caballos"] });
      toast.success(`Ejemplar #${caballo.nroejem} actualizado con éxito`);
    },
    onError: (err: any) => toast.error(`Error al actualizar: ${err.message}`),
  });

  async function handleRetirarConReembolso() {
    if (
      !window.confirm(
        `¿Seguro que deseas retirar al ejemplar #${caballo.nroejem} · ${caballo.nombreeje}? Se anularán sus jugadas y se reembolsará el dinero a los jugadores.`
      )
    ) {
      return;
    }

    try {
      const { data: horseMatch } = await supabase
        .from("horses")
        .select("id")
        .eq("number", Number(caballo.nroejem))
        .maybeSingle();

      if (horseMatch) {
        const { error: rpcError } = await supabase.rpc(
          "retirar_caballo_y_procesar_todo",
          {
            p_horse_id: horseMatch.id,
          }
        );
        if (rpcError) throw rpcError;
      } else {
        const { error: detErr } = await supabase
          .from("detprog")
          .update({ ret_ok: true })
          .eq("id", caballo.id);
        if (detErr) throw detErr;

        const { data: apuestasRet } = await supabase
          .from("apuestas_win")
          .select("id, user_id, monto, status")
          .eq("idhip", selectedHip.trim())
          .eq("fecha", fecha)
          .eq("carrera", selectedCarrera)
          .eq("nroejem", String(caballo.nroejem).trim());

        if (apuestasRet && apuestasRet.length > 0) {
          for (const ap of apuestasRet) {
            if (ap.status !== "cancelled" && ap.status !== "retirado") {
              await supabase
                .from("apuestas_win")
                .update({ status: "cancelled", monto_pagar: 0 })
                .eq("id", ap.id);

              const { data: profileData } = await supabase
                .from("profiles")
                .select("balance")
                .eq("id", ap.user_id)
                .maybeSingle();

              const saldoActual = Number(profileData?.balance ?? 0);
              const nuevoSaldo = saldoActual + Number(ap.monto ?? 0);

              await supabase
                .from("profiles")
                .update({ balance: nuevoSaldo })
                .eq("id", ap.user_id);
            }
          }
        }
      }

      setRetOk(true);
      toast.success(
        `Ejemplar #${caballo.nroejem} retirado con éxito. Se actualizaron las apuestas y se reembolsó el saldo a los jugadores.`
      );
      void qc.invalidateQueries({ queryKey: ["monitorear-detprog-caballos"] });
      void qc.invalidateQueries({ queryKey: ["monitorear-carreras-con-apuestas"] });
    } catch (err: any) {
      toast.error("Error al procesar el retiro y reembolso: " + err.message);
    }
  }

  const winColor = caballo.saldoWin > 0 ? "text-blue-400" : caballo.saldoWin < 0 ? "text-rose-500" : "text-slate-200";
  const placeColor = caballo.saldoPlace > 0 ? "text-blue-400" : caballo.saldoPlace < 0 ? "text-rose-500" : "text-slate-300";
  const showColor = caballo.saldoShow > 0 ? "text-blue-400" : caballo.saldoShow < 0 ? "text-rose-500" : "text-slate-300";

  return (
    <TableRow className={`hover:bg-[#00ff66]/5 transition-colors ${retOk ? "opacity-50 bg-rose-950/20" : ""}`}>
      <TableCell className="font-black text-white text-lg">#{caballo.nroejem}</TableCell>
      <TableCell className="font-bold text-slate-100 text-base">
        {caballo.nombreeje}
        {retOk && <span className="ml-2 text-rose-500 text-xs font-black uppercase">[RET]</span>}
      </TableCell>

      <TableCell className="text-center">
        <div className="flex items-center justify-center gap-1">
          <Input
            type="number"
            step="any"
            value={divFijo}
            onChange={(e) => setDivFijo(e.target.value)}
            className="w-24 h-10 text-center font-black text-cyan-300 bg-black border-cyan-500/60 text-base"
          />
          <Button
            size="icon"
            variant="outline"
            className="h-10 w-10 border-cyan-500 bg-black text-cyan-400 hover:bg-cyan-500 hover:text-black shrink-0"
            onClick={() => actualizarCampo.mutate({ div_fijo: Number(divFijo) })}
            title="Guardar Div. Fijo"
          >
            <Save className="h-4 w-4" />
          </Button>
        </div>
      </TableCell>

      <TableCell className={`text-right font-mono font-bold ${winColor}`}>
        {bs(caballo.jugadoWin)}
      </TableCell>
      {!esSoloWin && (
        <>
          <TableCell className={`text-right font-mono font-bold ${placeColor}`}>
            {bs(caballo.jugadoPlace)}
          </TableCell>
          <TableCell className={`text-right font-mono font-bold ${showColor}`}>
            {bs(caballo.jugadoShow)}
          </TableCell>
        </>
      )}

      <TableCell className="text-center">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            if (!retOk) {
              void handleRetirarConReembolso();
            } else {
              const nuevoVal = false;
              setRetOk(nuevoVal);
              actualizarCampo.mutate({ ret_ok: nuevoVal });
            }
          }}
          className={`h-10 px-4 font-bold text-xs uppercase ${
            retOk
              ? "bg-rose-600 text-white border-rose-500 shadow-[0_0_10px_rgba(225,29,72,0.4)]"
              : "bg-black text-slate-300 border-zinc-700 hover:border-rose-500"
          }`}
        >
          {retOk ? "RETIRADO" : "ACTIVO"}
        </Button>
      </TableCell>

      <TableCell className="text-center">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const nuevoVal = !bloqueaOk;
            setBloqueaOk(nuevoVal);
            actualizarCampo.mutate({ bloquea_ok: nuevoVal });
          }}
          className={`h-10 px-4 font-bold text-xs uppercase ${
            bloqueaOk
              ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.4)]"
              : "bg-black text-[#00ff66] border-[#00ff66]/40 hover:border-[#00ff66]"
          }`}
        >
          {bloqueaOk ? <Lock className="w-4 h-4 mr-1 inline" /> : <Unlock className="w-4 h-4 mr-1 inline" />}
          {bloqueaOk ? "BLOQ" : "ACTIVO"}
        </Button>
      </TableCell>

      <TableCell className="text-center">
        <Button
          size="icon"
          variant="outline"
          onClick={onVerJugadores}
          className="h-10 w-10 border-cyan-500/50 bg-black text-cyan-400 hover:bg-cyan-500 hover:text-black shadow-[0_0_10px_rgba(6,182,212,0.2)]"
          title="Ver jugadores que jugaron este ejemplar"
        >
          <Eye className="h-5 w-5" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function PlayerReportModal({
  playerId,
  fecha,
  hipId,
  players,
  onClose,
}: {
  playerId: string;
  fecha: string;
  hipId: string;
  players: PlayerRow[];
  onClose: () => void;
}) {
  const playerObj = players.find((p) => p.id === playerId);
  const playerName = playerObj?.display_name || playerObj?.email || "Abuelo / Jugador";

  const reportQ = useQuery({
    queryKey: ["player-win-report-jornada", playerId, fecha, hipId],
    queryFn: async () => {
      let query = supabase
        .from("apuestas_win")
        .select("*")
        .eq("user_id", playerId)
        .eq("fecha", fecha);

      if (hipId) {
        query = query.eq("idhip", hipId.trim());
      }

      const { data, error } = await query.order("carrera", { ascending: true });
      if (error) throw error;
      return (data ?? []).filter((t) => t.status !== "cancelled");
    },
  });

  const apuestasList = reportQ.data ?? [];

  let totalJugadoGral = 0;
  let totalPremioGral = 0;
  apuestasList.forEach((t: any) => {
    const monto = Number(t.monto || 0);
    const pagar = Number(t.monto_pagar || 0);
    totalJugadoGral += monto;
    if (t.status === "ganador" || t.status === "won") {
      totalPremioGral += pagar;
    }
  });

  const resultadoWin = totalPremioGral - totalJugadoGral;

  const handleEnviarWhatsAppWin = () => {
    let msg = `🏇 *ESTADO DE CUENTA HÍPICO - SOLUTORRES* 🏇\n` +
              `👤 Abuelo / Jugador: ${playerName}\n` +
              `📅 Fecha: ${fecha}\n` +
              `🎯 Resultado Jornada: Bs. ${bs(resultadoWin)}\n\n` +
              `📋 *TICKETS Y APUESTAS REGISTRADAS:*\n`;

    apuestasList.forEach((t: any, idx: number) => {
      const monto = Number(t.monto || 0);
      const pagar = Number(t.monto_pagar || 0);

      msg += `\n${idx + 1}. Ticket #${t.nroticket || "N/D"} | ${t.carrera}ª Carrera\n` +
             `   🐎 Ejemplar #${t.nroejem} (${t.modalidad || "WIN"})\n` +
             `   💵 Monto: Bs. ${bs(monto)} | Premio: Bs. ${bs(pagar)}\n` +
             `   📌 Estado: *${String(t.status || "Pendiente").toUpperCase()}*\n`;
    });

    msg += `\n----------------------------\n` +
           `💰 *TOTAL JUGADO:* Bs. ${bs(totalJugadoGral)}\n` +
           `🏆 *TOTAL PREMIOS:* Bs. ${bs(totalPremioGral)}\n` +
           `🎯 *RESULTADO JORNADA:* Bs. ${bs(resultadoWin)}`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    toast.success("¡Reporte general para los abuelos generado para WhatsApp!");
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66]/70 text-white font-mono shadow-[0_0_40px_rgba(0,255,102,0.25)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg sm:text-xl font-black text-[#00ff66] flex items-center gap-2">
              <TicketIcon className="h-6 w-6" /> Reporte de Apuestas — {playerName}
            </DialogTitle>
            <div className="flex items-center gap-2 mt-1 text-xs">
              <span className="text-slate-400">Jornada: {fecha}</span>
              <span className={`px-2.5 py-0.5 rounded-full border font-bold ${resultadoWin >= 0 ? "text-[#00ff66] bg-emerald-950/60 border-emerald-500/40" : "text-rose-400 bg-rose-950/60 border-rose-500/40"}`}>
                Resultado: Bs. {bs(resultadoWin)}
              </span>
            </div>
          </div>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Cargando apuestas del jugador...</p>
        ) : apuestasList.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No se encontraron apuestas registradas para este jugador en esta fecha.</p>
        ) : (
          <div className="space-y-4 mt-3">
            <Button
              onClick={handleEnviarWhatsAppWin}
              className="w-full bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase text-xs h-12 shadow-[0_0_20px_rgba(37,211,102,0.3)] flex items-center justify-center gap-2 font-mono"
            >
              <MessageCircle className="h-5 w-5 fill-black" /> 📱 Enviar Reporte por WhatsApp
            </Button>

            <div className="space-y-2">
              {apuestasList.map((t: any, idx: number) => {
                const esGanador = t.status === "ganador" || t.status === "won";
                return (
                  <div key={idx} className="rounded-lg bg-zinc-950 p-3 border border-zinc-800 space-y-1 text-xs font-mono">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-[#00ff66] text-sm">
                        Ticket #{t.nroticket || "N/D"} · {t.carrera}ª Carrera (Ejemplar #{t.nroejem})
                      </span>
                      <span className={`font-black uppercase ${esGanador ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {esGanador ? "🏆 GANADOR" : t.status || "Pendiente"}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-slate-300 pt-1">
                      <div>Modalidad: <strong className="text-cyan-300 uppercase">{t.modalidad || "WIN"}</strong></div>
                      <div>Monto: <strong className="text-amber-400">Bs. {bs(t.monto)}</strong></div>
                      <div>Premio: <strong className="text-[#00ff66]">Bs. {bs(t.monto_pagar)}</strong></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="border-t border-[#00ff66]/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Jugado: <strong className="text-amber-400">Bs. {bs(totalJugadoGral)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremioGral)}</strong></div>
            <div>Resultado Jornada: <strong className={`font-black text-sm ${resultadoWin >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultadoWin)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black h-11 px-6 uppercase text-xs">
            Cerrar Ventana
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CaballoJugadoresModal({
  modalInfo,
  players,
  onClose,
}: {
  modalInfo: any;
  players: PlayerRow[];
  onClose: () => void;
}) {
  const ticketsQ = useQuery({
    queryKey: ["monitorear-jugadores-caballo", modalInfo.hip, modalInfo.fecha, modalInfo.carrera, modalInfo.nro],
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("apuestas_win")
        .select("*")
        .eq("idhip", modalInfo.hip)
        .eq("fecha", modalInfo.fecha)
        .eq("carrera", modalInfo.carrera)
        .eq("nroejem", modalInfo.nro)
        .order("created_at", { ascending: false });

      if (error) throw error;
      return data ?? [];
    },
  });

  const ticketsList = (ticketsQ.data ?? []).filter((t) => t.status !== "cancelled");
  const totalJugadoModal = ticketsList.reduce((sum, t) => sum + Number(t.monto || 0), 0);
  const totalPagadoModal = ticketsList.reduce((sum, t) => sum + Number(t.monto_pagar || 0), 0);
  const saldoModal = totalJugadoModal - totalPagadoModal;
  const saldoModalNegativo = saldoModal < 0;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#060a08] border border-cyan-500/50 text-white font-mono">
        <DialogHeader className="border-b border-cyan-500/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg font-black text-cyan-400 flex items-center gap-2">
              <TicketIcon className="h-5 w-5" /> Jugadores y Apuestas — #{modalInfo.nro} {modalInfo.ejemplar}
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
              <span>{modalInfo.nomHipodromo} · {modalInfo.fecha} · {modalInfo.carrera}ª Carrera</span>
              <span className="flex items-center gap-1 text-amber-400 font-bold bg-amber-950/40 px-2 py-0.5 rounded border border-amber-500/30">
                <Clock className="w-3.5 h-3.5" /> Cierre: {modalInfo.horaCarrera}
              </span>
            </div>
          </div>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2 mt-3 p-3 rounded-xl border border-amber-500/40 bg-zinc-950 text-center text-xs sm:text-sm">
          <div>
            <span className="block text-[10px] uppercase text-slate-400 font-bold">Div. Ganador</span>
            <span className="font-black text-amber-400 text-base">{modalInfo.divgan ? bs(Number(modalInfo.divgan)) : "0.00"}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase text-slate-400 font-bold">Div. Place</span>
            <span className="font-black text-cyan-300 text-base">{modalInfo.divplace ? bs(Number(modalInfo.divplace)) : "0.00"}</span>
          </div>
          <div>
            <span className="block text-[10px] uppercase text-slate-400 font-bold">Div. Show</span>
            <span className="font-black text-cyan-300 text-base">{modalInfo.divshow ? bs(Number(modalInfo.divshow)) : "0.00"}</span>
          </div>
        </div>

        {!ticketsQ.isLoading && !ticketsQ.isError && ticketsList.length > 0 && (
          <div className="grid grid-cols-3 gap-2 mt-3 p-3 rounded-xl border border-cyan-500/30 bg-black text-center text-xs sm:text-sm">
            <div>
              <span className="block text-[10px] uppercase text-slate-400 font-bold">Total Jugado</span>
              <span className="font-black text-amber-400 text-base">{bs(totalJugadoModal)}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400 font-bold">Total Pagado</span>
              <span className="font-black text-[#00ff66] text-base">{bs(totalPagadoModal)}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400 font-bold">Saldo</span>
              <span className={`font-black text-base ${saldoModalNegativo ? "text-rose-500" : "text-blue-400"}`}>
                {bs(saldoModal)}
              </span>
            </div>
          </div>
        )}

        {ticketsQ.isLoading ? (
          <p className="py-8 text-center text-cyan-400 animate-pulse">Cargando jugadores que apostaron a este ejemplar...</p>
        ) : ticketsQ.isError ? (
          <div className="py-8 text-center text-rose-400 space-y-2">
            <p>Error al cargar los datos: {ticketsQ.error.message}</p>
            <Button variant="outline" onClick={() => void ticketsQ.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-4">
            <Table>
              <TableHeader className="bg-black/60 border-b border-cyan-500/30">
                <TableRow>
                  <TableHead className="text-cyan-400">Ticket #</TableHead>
                  <TableHead className="text-cyan-400">Jugador</TableHead>
                  <TableHead className="text-cyan-400 uppercase">Modalidad</TableHead>
                  <TableHead className="text-right text-cyan-400">Monto Jugado</TableHead>
                  <TableHead className="text-right text-cyan-400">Premio / Pagar</TableHead>
                  <TableHead className="text-center text-cyan-400">Estado</TableHead>
                  <TableHead className="text-cyan-400">Hora</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-cyan-500/15 text-xs sm:text-sm">
                {ticketsList.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-slate-400">
                      No hay apuestas activas registradas para este ejemplar.
                    </TableCell>
                  </TableRow>
                ) : (
                  ticketsList.map((t) => {
                    const player = players.find((p) => p.id === t.user_id);
                    const playerName = player?.display_name || player?.email || "Jugador Taquilla";
                    const modalidad = t.modalidad || t.tipo || "win";
                    return (
                      <TableRow key={t.id} className="hover:bg-cyan-500/5">
                        <TableCell className="font-bold">#{t.nroticket}</TableCell>
                        <TableCell className="text-slate-200">{playerName}</TableCell>
                        <TableCell className="uppercase font-bold text-cyan-300">{modalidad}</TableCell>
                        <TableCell className="text-right font-mono font-bold text-amber-400">{bs(Number(t.monto || 0))}</TableCell>
                        <TableCell className="text-right font-mono font-bold text-[#00ff66]">{bs(Number(t.monto_pagar || 0))}</TableCell>
                        <TableCell className="text-center uppercase font-bold">
                          <span className={t.status === "ganador" || t.status === "won" ? "text-[#00ff66]" : "text-amber-400"}>
                            {t.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-slate-400">
                          {new Date(t.created_at).toLocaleTimeString("es-VE", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit" })}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="border-t border-cyan-500/30 pt-4 flex justify-end">
          <Button
            onClick={onClose}
            className="bg-cyan-500 hover:bg-cyan-600 text-black font-bold h-10 px-6"
          >
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
