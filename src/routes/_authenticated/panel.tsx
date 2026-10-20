/* eslint-disable */
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Calendar, DollarSign, ShieldAlert, Award, LogOut, Lock, Unlock, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBs } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/panel")({
  head: () => ({
    meta: [
      { title: "Panel Hípico — Tabla Fija" },
      { name: "description", content: "Panel de control general de operaciones hípicas y taquilla." },
    ],
  }),
  component: PanelPage,
});

const BOTONES = [
  { to: "/cargar-programa", icon: Calendar, label: "Cargar Carreras", color: "emerald" },
  { to: "/dividendos", icon: DollarSign, label: "Dividendos", color: "emerald" },
  { to: "/apuestas-hipicas", icon: Award, label: "Apostar", color: "emerald" },
  { to: "/retirados", icon: ShieldAlert, label: "Retirados", color: "red" },
  { to: "/resultados", icon: Award, label: "Resultados", color: "emerald" },
] as const;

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

function PanelPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<string>("");

  // 1. Query: Hipódromos activos en la fecha seleccionada
  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    queryKey: ["admin-hipodromos-panel", fecha],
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
        .select("idhip, nomhip")
        .in("idhip", ids)
        .eq("activo", true);

      if (error) throw error;
      return (data ?? []).sort((a, b) => a.nomhip.localeCompare(b.nomhip));
    },
  });

  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera("");
  }, [fecha]);

  // 2. Query: Carreras asociadas al hipódromo y fecha
  const { data: carreras = [], isLoading: loadingCarreras } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["admin-carreras-panel", selectedHip, fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, conf_ok, bloquea_ok")
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha);

      if (error) throw error;
      return (data ?? []).sort((a, b) => Number(a.carrera) - Number(b.carrera));
    },
  });

  useEffect(() => {
    setSelectedCarrera("");
  }, [selectedHip]);

  const carreraActual = carreras.find((c) => String(c.carrera) === String(selectedCarrera));
  const carreraAbierta = carreraActual ? !carreraActual.bloquea_ok : false;

  // 3. Query: Caballos / Inscritos consultando la tabla detprog con sus columnas exactas
  const { data: caballos = [], refetch: refetchCaballos, isLoading: loadingCaballos } = useQuery({
    enabled: !!selectedHip && !!selectedCarrera && !!fecha,
    queryKey: ["admin-carraballos-panel", selectedHip, fecha, selectedCarrera],
    queryFn: async () => {
      const nCarrera = Number(selectedCarrera);
      const strHip = selectedHip.trim();

      const { data: inscritos, error: errIns } = await supabase
        .from("detprog")
        .select("nroejem, nombreeje, ret_ok, bloquea_ok, carrera")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (errIns) {
        console.error("Error al obtener detprog:", errIns);
        throw errIns;
      }

      const { data: apuestas, error: errApu } = await supabase
        .from("apuestas_win")
        .select("nroejem, monto, monto_pagar, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (errApu) {
        console.error("Error al obtener apuestas:", errApu);
      }

      const lista = (inscritos ?? []).map((ins) => {
        const nroClean = String(ins.nroejem).trim();
        const ejApuestas = (apuestas ?? []).filter((a) => String(a.nroejem).trim() === nroClean);
        const jugado = ejApuestas.reduce((sum, a) => sum + Number(a.monto ?? 0), 0);
        const pagado = ejApuestas.filter((a) => a.status === "ganador").reduce((sum, a) => sum + Number(a.monto_pagar ?? 0), 0);
        const saldo = jugado - pagado;

        return {
          nro: ins.nroejem,
          ejemplar: ins.nombreeje,
          retirado: ins.ret_ok,
          bloqueado: ins.bloquea_ok ?? false,
          jugado,
          pagado,
          saldo,
        };
      });

      return lista.sort((a, b) => Number(a.nro) - Number(b.nro));
    },
  });

  // Mutación para Retirar / Activar ejemplar
  const toggleRetirado = useMutation({
    mutationFn: async ({ nro, retiradoActual }: { nro: number | string; retiradoActual: boolean }) => {
      const nCarrera = Number(selectedCarrera);
      const { error } = await supabase
        .from("detprog")
        .update({ ret_ok: !retiradoActual })
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .eq("carrera", nCarrera)
        .eq("nroejem", nro);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estatus de retiro actualizado.");
      refetchCaballos();
    },
    onError: (err: any) => toast.error(err.message || "Error al actualizar retiro"),
  });

  // Mutación para Bloquear / Desbloquear un caballo específico individualmente
  const toggleBloqueoCaballo = useMutation({
    mutationFn: async ({ nro, bloqueadoActual }: { nro: number | string; bloqueadoActual: boolean }) => {
      const nCarrera = Number(selectedCarrera);
      const { error } = await supabase
        .from("detprog")
        .update({ bloquea_ok: !bloqueadoActual })
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .eq("carrera", nCarrera)
        .eq("nroejem", nro);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estatus de bloqueo del ejemplar actualizado.");
      refetchCaballos();
    },
    onError: (err: any) => toast.error(err.message || "Error al actualizar bloqueo del caballo"),
  });

  // Mutación para Bloquear/Abrir la Carrera completa
  const toggleBloqueoCarrera = useMutation({
    mutationFn: async (nuevoEstado: boolean) => {
      const nCarrera = Number(selectedCarrera);
      const { error } = await supabase
        .from("programa")
        .update({ bloquea_ok: nuevoEstado })
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Estatus de bloqueo de carrera actualizado.");
      qc.invalidateQueries({ queryKey: ["admin-carreras-panel", selectedHip, fecha] });
    },
    onError: (err: any) => toast.error(err.message || "Error al actualizar bloqueo"),
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-16">
      <div className="my-6 text-center">
        <h1 className="font-display text-2xl sm:text-3xl font-black tracking-wider text-white drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]">
          <span className="text-[#00ff66]">●</span> PANEL HÍPICO
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-slate-400">
          Control general de operaciones hípicas y taquilla
        </p>
      </div>

      {/* BARRA DE NAVEGACIÓN HORIZONTAL */}
      <div className="mx-auto max-w-6xl mb-6">
        <div className="flex flex-nowrap items-center justify-start sm:justify-center gap-2 overflow-x-auto rounded-xl border border-[#00ff66]/30 bg-[#060a08] p-3 shadow-[0_0_15px_rgba(0,255,102,0.08)] backdrop-blur no-scrollbar">
          {BOTONES.map((b) => {
            const Icon = b.icon;
            const rojo = b.color === "red";
            return (
              <Link
                key={b.to}
                to={b.to}
                className={`group flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3.5 font-bold text-xs transition-all duration-200 active:scale-[0.98] ${
                  rojo
                    ? "border-red-500/40 text-red-400 bg-red-950/20 hover:bg-red-500/30 hover:border-red-400 shadow-[0_0_10px_rgba(239,68,68,0.1)]"
                    : "border-[#00ff66]/40 text-[#00ff66] bg-black/60 hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.15)]"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 transition-transform group-hover:scale-110 ${rojo ? "text-red-400" : "text-[#00ff66]"}`} />
                <span className="tracking-wide whitespace-nowrap">{b.label}</span>
              </Link>
            );
          })}

          <button
            onClick={signOut}
            className="group flex h-10 shrink-0 items-center gap-2 rounded-lg border border-red-500/60 bg-red-950/40 px-3.5 font-bold text-xs text-red-400 transition-all duration-200 hover:bg-red-500/30 hover:border-red-400 shadow-[0_0_10px_rgba(239,68,68,0.15)] active:scale-[0.98]"
          >
            <LogOut className="h-4 w-4 shrink-0 transition-transform group-hover:scale-110 text-red-400" />
            <span className="tracking-wide whitespace-nowrap">Salir</span>
          </button>
        </div>
      </div>

      {/* BLOQUE DE SELECCIÓN DE FECHA, HIPÓDROMO Y CARRERA */}
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <h2 className="text-base font-bold text-[#00ff66] mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[#00ff66]" />
            Control y Gestión de Carreras en Vivo
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Fecha</Label>
              <div className="relative">
                <Input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="h-11 text-sm bg-black border-[#00ff66]/50 text-white focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] pr-10 shadow-[0_0_10px_rgba(0,255,102,0.05)]"
                />
                <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#00ff66] pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Hipódromo</Label>
              <select
                value={selectedHip}
                onChange={(e) => setSelectedHip(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#00ff66]/40 bg-black px-3 text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.05)]"
              >
                <option value="" className="bg-[#060a08] text-slate-300">{loadingHip ? "Cargando…" : hipodromos.length ? "Selecciona Hipódromo" : "Sin programa hoy"}</option>
                {hipodromos.map((h) => (
                  <option key={h.idhip} value={h.idhip} className="bg-[#060a08] text-white">{h.nomhip.trim()}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-[#00ff66]">Carrera</Label>
              <select
                value={selectedCarrera}
                disabled={!selectedHip}
                onChange={(e) => setSelectedCarrera(e.target.value)}
                className="h-11 w-full rounded-lg border border-[#00ff66]/40 bg-black px-3 text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] disabled:opacity-40 shadow-[0_0_10px_rgba(0,255,102,0.05)]"
              >
                <option value="" className="bg-[#060a08] text-slate-300">{loadingCarreras ? "Cargando…" : !carreras.length ? "Sin carreras" : "Selecciona Carrera"}</option>
                {carreras.map((c) => (
                  <option key={c.idprog} value={c.carrera} className="bg-[#060a08] text-white">
                    {c.carrera}ª Carrera {c.hora ? `(${c.hora})` : ""} {c.bloquea_ok ? "🔒 [BLOQUEADA]" : "🟢 [ABIERTA]"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedCarrera && carreraActual && (
            <div className="mt-4 flex flex-wrap items-center justify-between border-t border-[#00ff66]/20 pt-4 gap-3">
              <div className="text-xs text-slate-300">
                Estatus: <span className={carreraActual.bloquea_ok ? "text-red-400 font-bold" : "text-[#00ff66] font-bold"}>
                  {carreraActual.bloquea_ok ? "CARRERA BLOQUEADA (Apuestas cerradas)" : "CARRERA ABIERTA (Aceptando jugadas)"}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => toggleBloqueoCarrera.mutate(!carreraActual.bloquea_ok)}
                className={`border-[#00ff66]/50 text-xs font-bold bg-black/60 ${carreraActual.bloquea_ok ? "text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]" : "text-red-400 hover:bg-red-950/50 hover:border-red-500"}`}
              >
                {carreraActual.bloquea_ok ? <Unlock className="w-3.5 h-3.5 mr-1" /> : <Lock className="w-3.5 h-3.5 mr-1" />}
                {carreraActual.bloquea_ok ? "ABRIR CARRERA" : "BLOQUEAR CARRERA"}
              </Button>
            </div>
          )}
        </div>

        {/* TABLA DE CABALLOS / INSCRITOS */}
        {selectedCarrera && (
          <div className="rounded-xl border border-[#00ff66]/30 bg-[#060a08] overflow-hidden shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <div className="bg-[#00ff66]/10 border-b border-[#00ff66]/30 px-4 py-3 font-bold text-sm text-[#00ff66] flex justify-between items-center">
              <span>Ejemplares Inscriptos - {selectedCarrera}ª Carrera</span>
              <span className="text-xs text-slate-300 font-mono font-normal">{caballos.length} ejemplares</span>
            </div>
            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader className="bg-black/60 border-b border-[#00ff66]/30">
                  <TableRow className="border-[#00ff66]/20 hover:bg-transparent">
                    <TableHead className="w-16 text-[#00ff66] font-bold text-center">N°</TableHead>
                    <TableHead className="text-[#00ff66] font-bold">Nombre del Ejemplar</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Jugado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Pagado</TableHead>
                    <TableHead className="text-right text-[#00ff66] font-bold">Saldo</TableHead>
                    <TableHead className="text-center text-[#00ff66] font-bold w-48">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-[#00ff66]/15">
                  {loadingCaballos && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-[#00ff66] animate-pulse">
                        Cargando ejemplares...
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingCaballos && caballos.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-slate-400">
                        No hay ejemplares inscriptos para esta carrera.
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingCaballos && caballos.map((cab) => (
                    <TableRow key={cab.nro} className={`border-[#00ff66]/15 hover:bg-[#00ff66]/5 transition-colors ${cab.retirado ? "opacity-50 bg-red-950/20" : ""}`}>
                      <TableCell className="text-center font-mono font-bold text-[#00ff66] text-base">{cab.nro}</TableCell>
                      <TableCell className="text-sm font-medium text-slate-100">
                        {cab.ejemplar}
                        {cab.retirado && <span className="ml-2 text-xs text-red-400 font-bold uppercase">[RETIRADO]</span>}
                        {cab.bloqueado && <span className="ml-2 text-xs text-amber-400 font-bold uppercase">[BLOQUEADO]</span>}
                      </TableCell>
                      <TableCell className="text-right font-mono text-slate-200">{formatBs(cab.jugado)}</TableCell>
                      <TableCell className="text-right font-mono text-slate-200">{formatBs(cab.pagado)}</TableCell>
                      <TableCell className={`text-right font-mono font-bold ${cab.saldo >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                        {formatBs(cab.saldo)}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!carreraAbierta}
                            onClick={() => toggleRetirado.mutate({ nro: cab.nro, retiradoActual: cab.retirado })}
                            className={`h-8 px-2.5 text-xs font-bold border-[#00ff66]/40 bg-black/60 ${
                              cab.retirado
                                ? "text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
                                : "text-red-400 hover:bg-red-950/50 hover:border-red-500"
                            } disabled:opacity-40`}
                          >
                            <UserX className="w-3.5 h-3.5 mr-1" />
                            {cab.retirado ? "Activar" : "Retirar"}
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => toggleBloqueoCaballo.mutate({ nro: cab.nro, bloqueadoActual: cab.bloqueado })}
                            className={`h-8 px-2.5 text-xs font-bold border-[#00ff66]/40 bg-black/60 ${
                              cab.bloqueado
                                ? "text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
                                : "text-amber-400 hover:bg-amber-950/50 hover:border-amber-500"
                            }`}
                          >
                            {cab.bloqueado ? <Unlock className="w-3.5 h-3.5 mr-1" /> : <Lock className="w-3.5 h-3.5 mr-1" />}
                            {cab.bloqueado ? "Abrir" : "Bloquear"}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
