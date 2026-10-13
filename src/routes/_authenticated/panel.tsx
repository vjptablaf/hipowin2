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
      { title: "Panel Superadmin — Tabla Fija" },
      { name: "description", content: "Panel de control del superadministrador hípico." },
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

  // 1. Verificación de Superadmin
  const superQ = useQuery({
    queryKey: ["me-superadmin"],
    queryFn: async () => {
      const { data: auth, error: uErr } = await supabase.auth.getUser();
      const user = auth.user;
      if (uErr || !user) return false;
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "superadmin")
        .maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });

  // 2. Query: Hipódromos activos en la fecha seleccionada
  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    enabled: !!superQ.data,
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

  // 3. Query: Carreras asociadas al hipódromo y fecha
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

  // 4. Query: Caballos / Inscritos consultando la tabla detprog con sus columnas exactas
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

  if (superQ.isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 font-mono text-emerald-400">
        <p className="text-sm">Cargando…</p>
      </main>
    );
  }

  if (!superQ.data) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4 font-mono">
        <div className="max-w-sm rounded-xl border border-emerald-500/30 bg-black p-6 text-center shadow-[0_0_25px_rgba(16,185,129,0.15)] text-emerald-400">
          <ShieldAlert className="mx-auto h-10 w-10 text-emerald-400" />
          <h1 className="mt-3 font-display text-2xl">Acceso denegado</h1>
          <p className="mt-2 text-sm text-emerald-600">Esta sección es solo para superadministradores.</p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center justify-center rounded-md border border-emerald-500/50 px-4 py-2 text-sm font-semibold text-emerald-400 hover:bg-emerald-950/40"
          >
            Volver
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black text-emerald-400 font-mono px-4 pb-16">
      <div className="my-6 text-center">
        <h1 className="font-display text-3xl font-extrabold tracking-wider text-emerald-400 drop-shadow-[0_0_10px_rgba(16,185,129,0.4)]">
          SUPERADMIN PANEL
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-emerald-500/70">
          Control general de operaciones hípicas y taquilla
        </p>
      </div>

      {/* BARRA DE NAVEGACIÓN HORIZONTAL ESTRICTA */}
      <div className="mx-auto max-w-6xl mb-8">
        <div className="flex flex-nowrap items-center justify-start sm:justify-center gap-2 overflow-x-auto rounded-xl border border-emerald-900/60 bg-black/90 p-3 shadow-[0_0_15px_rgba(0,255,102,0.08)] backdrop-blur no-scrollbar">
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
                    : "border-emerald-500/40 text-emerald-400 bg-emerald-950/20 hover:bg-emerald-500/30 hover:border-emerald-400 shadow-[0_0_10px_rgba(0,255,102,0.1)]"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 transition-transform group-hover:scale-110 ${rojo ? "text-red-400" : "text-emerald-400"}`} />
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
        <div className="rounded-xl border border-emerald-900/60 bg-black p-4 sm:p-6 shadow-lg">
          <h2 className="text-base font-bold text-emerald-300 mb-4 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-emerald-400" />
            Control y Gestión de Carreras en Vivo
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* INPUT DE FECHA HABILITADO */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-emerald-400">Fecha</Label>
              <div className="relative">
                <Input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="h-10 text-sm bg-black border-emerald-800 text-emerald-300 focus:ring-emerald-500 pr-10"
                />
                <Calendar className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-500 pointer-events-none" />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-emerald-400">Hipódromo</Label>
              <select
                value={selectedHip}
                onChange={(e) => setSelectedHip(e.target.value)}
                className="h-10 w-full rounded-md border border-emerald-800 bg-black px-3 text-sm text-emerald-300 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value="">{loadingHip ? "Cargando…" : hipodromos.length ? "Selecciona Hipódromo" : "Sin programa hoy"}</option>
                {hipodromos.map((h) => (
                  <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-emerald-400">Carrera</Label>
              <select
                value={selectedCarrera}
                disabled={!selectedHip}
                onChange={(e) => setSelectedCarrera(e.target.value)}
                className="h-10 w-full rounded-md border border-emerald-800 bg-black px-3 text-sm text-emerald-300 focus:outline-none focus:ring-1 focus:ring-emerald-500 disabled:opacity-50"
              >
                <option value="">{loadingCarreras ? "Cargando…" : !carreras.length ? "Sin carreras" : "Selecciona Carrera"}</option>
                {carreras.map((c) => (
                  <option key={c.idprog} value={c.carrera}>
                    {c.carrera}ª Carrera {c.hora ? `(${c.hora})` : ""} {c.bloquea_ok ? "🔒 [BLOQUEADA]" : "🟢 [ABIERTA]"}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* ESTADO Y BOTÓN DE BLOQUEO DE CARRERA */}
          {selectedCarrera && carreraActual && (
            <div className="mt-4 flex flex-wrap items-center justify-between border-t border-emerald-900/60 pt-4 gap-3">
              <div className="text-xs">
                Estatus: <span className={carreraActual.bloquea_ok ? "text-red-400 font-bold" : "text-emerald-400 font-bold"}>
                  {carreraActual.bloquea_ok ? "CARRERA BLOQUEADA (Apuestas cerradas)" : "CARRERA ABIERTA (Aceptando jugadas)"}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => toggleBloqueoCarrera.mutate(!carreraActual.bloquea_ok)}
                className={`border-emerald-800 text-xs font-bold ${carreraActual.bloquea_ok ? "text-emerald-400 hover:bg-emerald-950" : "text-red-400 hover:bg-red-950"}`}
              >
                {carreraActual.bloquea_ok ? <Unlock className="w-3.5 h-3.5 mr-1" /> : <Lock className="w-3.5 h-3.5 mr-1" />}
                {carreraActual.bloquea_ok ? "ABRIR CARRERA" : "BLOQUEAR CARRERA"}
              </Button>
            </div>
          )}
        </div>

        {/* TABLA DE CABALLOS / INSCRITOS */}
        {selectedCarrera && (
          <div className="rounded-xl border border-emerald-900/60 bg-black overflow-hidden shadow-lg">
            <div className="bg-emerald-950/40 border-b border-emerald-500/40 px-4 py-3 font-bold text-sm text-emerald-200 flex justify-between items-center">
              <span>Ejemplares Inscriptos - {selectedCarrera}ª Carrera</span>
              <span className="text-xs text-emerald-400 font-normal">{caballos.length} ejemplares</span>
            </div>
            <Table>
              <TableHeader className="bg-emerald-950/20 border-b border-emerald-500/30">
                <TableRow className="border-emerald-500/20 hover:bg-transparent">
                  <TableHead className="w-16 text-emerald-300 font-bold text-center">N°</TableHead>
                  <TableHead className="text-emerald-300 font-bold">Nombre del Ejemplar</TableHead>
                  <TableHead className="text-right text-emerald-300 font-bold">Jugado</TableHead>
                  <TableHead className="text-right text-emerald-300 font-bold">Pagado</TableHead>
                  <TableHead className="text-right text-emerald-300 font-bold">Saldo</TableHead>
                  <TableHead className="text-center text-emerald-300 font-bold w-48">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-emerald-500/10">
                {loadingCaballos && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-emerald-400 animate-pulse">
                      Cargando ejemplares...
                    </TableCell>
                  </TableRow>
                )}
                {!loadingCaballos && caballos.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-emerald-600">
                      No hay ejemplares inscriptos para esta carrera.
                    </TableCell>
                  </TableRow>
                )}
                {!loadingCaballos && caballos.map((cab) => (
                  <TableRow key={cab.nro} className={`border-emerald-500/10 hover:bg-emerald-900/20 ${cab.retirado ? "opacity-50 bg-red-950/20" : ""}`}>
                    <TableCell className="text-center font-mono font-bold text-emerald-300">{cab.nro}</TableCell>
                    <TableCell className="text-sm font-medium text-emerald-200">
                      {cab.ejemplar}
                      {cab.retirado && <span className="ml-2 text-xs text-red-400 font-bold uppercase">[RETIRADO]</span>}
                      {cab.bloqueado && <span className="ml-2 text-xs text-amber-400 font-bold uppercase">[BLOQUEADO]</span>}
                    </TableCell>
                    <TableCell className="text-right tabular text-sm text-emerald-200">{formatBs(cab.jugado)}</TableCell>
                    <TableCell className="text-right tabular text-sm text-emerald-200">{formatBs(cab.pagado)}</TableCell>
                    <TableCell className={`text-right tabular text-sm font-bold ${cab.saldo >= 0 ? "text-emerald-300" : "text-amber-400"}`}>
                      {formatBs(cab.saldo)}
                    </TableCell>
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* Botón para Retirar / Activar */}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!carreraAbierta}
                          onClick={() => toggleRetirado.mutate({ nro: cab.nro, retiradoActual: cab.retirado })}
                          className={`h-7 px-2 text-xs font-bold border-emerald-800 ${
                            cab.retirado
                              ? "text-emerald-400 hover:bg-emerald-950"
                              : "text-red-400 hover:bg-red-950"
                          } disabled:opacity-40`}
                        >
                          <UserX className="w-3 h-3 mr-1" />
                          {cab.retirado ? "Activar" : "Retirar"}
                        </Button>

                        {/* Botón para Bloquear / Desbloquear caballo específico */}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => toggleBloqueoCaballo.mutate({ nro: cab.nro, bloqueadoActual: cab.bloqueado })}
                          className={`h-7 px-2 text-xs font-bold border-emerald-800 ${
                            cab.bloqueado
                              ? "text-emerald-400 hover:bg-emerald-950"
                              : "text-amber-400 hover:bg-amber-950"
                          }`}
                        >
                          {cab.bloqueado ? <Unlock className="w-3 h-3 mr-1" /> : <Lock className="w-3 h-3 mr-1" />}
                          {cab.bloqueado ? "Abrir" : "Bloquear"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </main>
  );
}
