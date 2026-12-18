// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Calendar, Flame, Lock, Save, ShieldCheck, SlidersHorizontal, Trophy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/neonClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { bs } from "@/lib/tabla";

export const Route = createFileRoute("/_authenticated/configurar-disponible")({
  head: () => ({
    meta: [{ title: "Configurar Disponible y Remate — Admin" }],
  }),
  component: ConfigurarDisponiblePage,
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

type ProfileFlags = {
  win: boolean;
  tabla: boolean;
  remate: boolean;
  dupleta: boolean;
};

function toBool(v: unknown): boolean {
  return v === 1 || v === true || String(v).trim() === "1";
}

function syncModalidadesCache(userId: string, flags: ProfileFlags) {
  const win = flags.win ? 1 : 0;
  const tabla = flags.tabla ? 1 : 0;
  const remate = flags.remate ? 1 : 0;
  const dupleta = flags.dupleta ? 1 : 0;
  const tieneWinOTabla = win === 1 || tabla === 1;
  const tieneAlguna = win === 1 || tabla === 1 || remate === 1 || dupleta === 1;

  const payload = JSON.stringify({
    userId,
    win,
    tabla,
    remate,
    dupleta,
    apostar: tieneWinOTabla ? 1 : 0,
    dividendos: tieneWinOTabla ? 1 : 0,
    resultados: tieneAlguna ? 1 : 0,
    retrospectos: tieneAlguna ? 1 : 0,
    cargar: tieneAlguna ? 1 : 0,
  });

  try {
    sessionStorage.setItem("hipico_active_modalidades", payload);
    localStorage.setItem("hipico_active_modalidades", payload);
  } catch {
    // ignorar errores de storage
  }
}

function ConfigurarDisponiblePage() {
  const qc = useQueryClient();

  const [fecha, setFecha] = useState<string>(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<number | null>(null);
  const [validaTablaFija, setValidaTablaFija] = useState<boolean>(false);
  const [validaRemate, setValidaRemate] = useState<boolean>(false);

  const [profileFlags, setProfileFlags] = useState<ProfileFlags>({
    win: false,
    tabla: false,
    remate: false,
    dupleta: false,
  });

  const { data: authProfile, isLoading: loadingProfile } = useQuery({
    queryKey: ["cfg-profile-flags"],
    queryFn: async () => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user) return null;
      const uid = authData.user.id;
      const { data, error } = await supabase
        .from("profiles")
        .select("id, win, tabla, remate, dupleta")
        .eq("id", uid)
        .maybeSingle();
      if (error) throw error;
      return { uid, data };
    },
  });

  useEffect(() => {
    if (!authProfile?.data) return;
    setProfileFlags({
      win: toBool(authProfile.data.win),
      tabla: toBool(authProfile.data.tabla),
      remate: toBool(authProfile.data.remate),
      dupleta: toBool(authProfile.data.dupleta),
    });
  }, [authProfile]);

  const toggleProfileFlagMutation = useMutation({
    mutationFn: async ({ field, value }: { field: keyof ProfileFlags; value: boolean }) => {
      const uid = authProfile?.uid;
      if (!uid) throw new Error("Usuario no autenticado.");

      const nextFlags: ProfileFlags = { ...profileFlags, [field]: value };
      const { error } = await supabase
        .from("profiles")
        .update({ [field]: value ? 1 : 0 })
        .eq("id", uid);
      if (error) throw error;

      syncModalidadesCache(uid, nextFlags);
      return { field, value, nextFlags };
    },
    onSuccess: ({ field, value, nextFlags }) => {
      setProfileFlags(nextFlags);
      const labels: Record<keyof ProfileFlags, string> = {
        win: "Vender / Ganadores",
        tabla: "Tabla Fija",
        remate: "Remate",
        dupleta: "Dupleta",
      };
      toast.success(`${labels[field]} ${value ? "activado" : "desactivado"} en profiles.`);
      void qc.invalidateQueries({ queryKey: ["cfg-profile-flags"] });
      void qc.invalidateQueries({ queryKey: ["monitorear-user-modalidades"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera(null);
    setValidaTablaFija(false);
    setValidaRemate(false);
  }, [fecha]);

  useEffect(() => {
    setSelectedCarrera(null);
    setValidaTablaFija(false);
    setValidaRemate(false);
  }, [selectedHip]);

  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    queryKey: ["cfg-hipodromos-fecha", fecha],
    queryFn: async () => {
      const { data: progs, error: errProg } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);
      if (errProg) throw errProg;

      const ids = Array.from(new Set((progs ?? []).map((p) => String(p.idhip).trim()).filter(Boolean)));
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip, tipo, activo, activo_ok")
        .in("idhip", ids);
      if (error) throw error;

      return (data ?? [])
        .filter((h: any) => h.activo === true || h.activo_ok === true || h.activo_ok === 1 || String(h.activo_ok) === "1")
        .sort((a: any, b: any) => String(a.nomhip).localeCompare(String(b.nomhip)));
    },
  });

  const { data: carreras = [], isLoading: loadingCarreras } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["cfg-carreras", selectedHip, fecha],
    queryFn: async () => {
      const strHip = selectedHip.trim();
      const { data: progData, error: errProg } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, bloquea_ok, valida_remate")
        .eq("idhip", strHip)
        .eq("fecha", fecha);
      if (errProg) throw errProg;

      const { data: apuestasData } = await supabase
        .from("apuestas_win")
        .select("carrera, monto, monto_pagar, status")
        .eq("idhip", strHip)
        .eq("fecha", fecha);

      return (progData ?? [])
        .map((c: any) => {
          const cNum = Number(c.carrera);
          const apCarrera = (apuestasData ?? []).filter(
            (a: any) => Number(a.carrera) === cNum && a.status !== "cancelled"
          );
          const jugado = apCarrera.reduce((s: number, a: any) => s + Number(a.monto ?? 0), 0);
          const pagado = apCarrera.reduce((s: number, a: any) => s + Number(a.monto_pagar ?? 0), 0);
          return {
            ...c,
            carreraNum: cNum,
            jugado,
            pagado,
            saldo: jugado - pagado,
          };
        })
        .sort((a: any, b: any) => a.carreraNum - b.carreraNum);
    },
  });

  const carreraActual = carreras.find((c: any) => Number(c.carreraNum) === Number(selectedCarrera));

  useEffect(() => {
    if (!carreraActual) {
      setValidaRemate(false);
      return;
    }
    setValidaRemate(toBool(carreraActual.valida_remate));
  }, [carreraActual?.idprog, carreraActual?.valida_remate]);

  const { data: caballos = [], isLoading: loadingCaballos } = useQuery({
    enabled: !!selectedHip && selectedCarrera !== null,
    queryKey: ["cfg-caballos-detprog", selectedHip, fecha, selectedCarrera],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("detprog")
        .select("id, idprog, nroejem, nombreeje, ret_ok, bloquea_ok, div_fijo")
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .eq("carrera", Number(selectedCarrera));
      if (error) throw error;
      return (data ?? []).sort((a: any, b: any) => Number(a.nroejem) - Number(b.nroejem));
    },
  });

  const hipActual = hipodromos.find((h: any) => String(h.idhip).trim() === selectedHip.trim());
  const nomHip = hipActual?.nomhip?.trim() || selectedHip;

  const cargarTablaFijaMutation = useMutation({
    mutationFn: async () => {
      if (!selectedHip || selectedCarrera === null) {
        throw new Error("Selecciona fecha, hipódromo y carrera primero.");
      }
      if (caballos.length === 0) {
        throw new Error("Esta carrera no tiene ejemplares en detprog para cargar a Tabla Fija.");
      }

      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user) {
        throw new Error("Usuario no autenticado o sesión expirada.");
      }
      const adminUserId = authData.user.id;
      const nroCarrera = Number(selectedCarrera);
      const track = nomHip;
      const horac = carreraActual?.hora || "12:00";
      const closeAt = new Date(`${fecha}T${horac}:00-04:00`).toISOString();

      const { data: exRace } = await supabase
        .from("races")
        .select("id")
        .eq("owner_id", adminUserId)
        .eq("track", track)
        .eq("race_date", fecha)
        .eq("race_number", nroCarrera)
        .maybeSingle();

      let raceId: string;
      if (exRace) {
        raceId = exRace.id;
        const { error: uErr } = await supabase
          .from("races")
          .update({ close_at: closeAt, premio_tabla: 1000 })
          .eq("id", raceId);
        if (uErr) throw uErr;

        const { error: dErr } = await supabase.from("horses").delete().eq("race_id", raceId);
        if (dErr) {
          throw new Error("La carrera de Tabla Fija ya tiene jugadas; no se pueden reemplazar los caballos.");
        }
      } else {
        const { data: nr, error: rErr } = await supabase
          .from("races")
          .insert({
            owner_id: adminUserId,
            track,
            race_number: nroCarrera,
            race_date: fecha,
            status: "open",
            close_at: closeAt,
            premio_tabla: 1000,
          })
          .select("id")
          .single();
        if (rErr) throw rErr;
        raceId = nr.id;
      }

      const horseRows = caballos.map((e: any) => ({
        race_id: raceId,
        number: parseInt(String(e.nroejem ?? "0"), 10) || 0,
        name: String(e.nombreeje ?? "").trim(),
        retired: Boolean(e.ret_ok),
      }));

      const { error: hErr } = await supabase.from("horses").insert(horseRows);
      if (hErr) throw hErr;

      return { count: horseRows.length };
    },
    onSuccess: ({ count }) => {
      toast.success(`Tabla Fija cargada (${count} ejemplares en races/horses).`);
      void qc.invalidateQueries({ queryKey: ["races"] });
      void qc.invalidateQueries({ queryKey: ["horses"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const cargarRemateMutation = useMutation({
    mutationFn: async () => {
      if (!selectedHip || selectedCarrera === null || !carreraActual?.idprog) {
        throw new Error("Selecciona fecha, hipódromo y carrera primero.");
      }
      if (caballos.length === 0) {
        throw new Error("Esta carrera no tiene ejemplares en detprog para cargar al remate.");
      }

      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user) {
        throw new Error("Usuario no autenticado o sesión expirada.");
      }
      const adminUserId = authData.user.id;
      const idprog = carreraActual.idprog;
      const validaRemateValor = validaRemate ? 1 : 0;

      const { error: upProgErr } = await supabase
        .from("programa")
        .update({ valida_remate: validaRemateValor })
        .eq("idprog", idprog);
      if (upProgErr) throw upProgErr;

      if (!validaRemate) {
        return { count: 0, desactivado: true };
      }

      const { error: delRemErr } = await supabase
        .from("remates")
        .delete()
        .eq("admin_id", adminUserId)
        .eq("carrera_id", idprog);
      if (delRemErr) {
        console.warn("Aviso al limpiar remates previos:", delRemErr.message);
      }

      const remateRows = caballos.map((e: any) => ({
        carrera_id: idprog,
        admin_id: adminUserId,
        numero: parseInt(String(e.nroejem ?? "0"), 10) || 0,
        nombre: String(e.nombreeje ?? "").trim(),
        retirado: Boolean(e.ret_ok),
        multiplier: 0,
        precio1: 0,
        precio2: 0,
        precio3: 0,
        precio4: 0,
        apostador1: "CASA",
        apostador2: "CASA",
        apostador3: "CASA",
        apostador4: "CASA",
      }));

      const { error: remErr } = await supabase.from("remates").insert(remateRows);
      if (remErr) throw new Error("Error al cargar la tabla de remates: " + remErr.message);

      return { count: remateRows.length, desactivado: false };
    },
    onSuccess: ({ count, desactivado }) => {
      if (desactivado) {
        toast.success(`Carrera ${selectedCarrera} marcada como NO válida para el remate.`);
      } else {
        toast.success(`Carrera ${selectedCarrera} cargada al remate (${count} ejemplares).`);
      }
      void qc.invalidateQueries({ queryKey: ["cfg-carreras", selectedHip, fecha] });
      void qc.invalidateQueries({ queryKey: ["remates"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto max-w-6xl space-y-6 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#00ff66]/30 pb-4">
          <Link
            to="/monitorear"
            className="h-11 px-4 rounded-xl border border-zinc-700 bg-[#060a08] text-zinc-200 hover:text-white hover:border-[#00ff66] font-extrabold text-xs uppercase flex items-center justify-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" /> Volver a Monitorear
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-amber-400" /> Configurar Disponible / Remate
          </h1>
        </div>

        {/* ARRIBA DE LA FECHA: CHECKS DE MODALIDADES EN PROFILES */}
        <section className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-[#00ff66] flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" /> Modalidades habilitadas en profiles
            </span>
            {loadingProfile && <span className="text-xs text-slate-400 animate-pulse">Cargando...</span>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black px-4 py-3">
              <Label htmlFor="flag-win" className="cursor-pointer text-xs font-black uppercase text-white">
                Vender / Ganadores
              </Label>
              <Switch
                id="flag-win"
                checked={profileFlags.win}
                disabled={toggleProfileFlagMutation.isPending}
                onCheckedChange={(v) => toggleProfileFlagMutation.mutate({ field: "win", value: v })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black px-4 py-3">
              <Label htmlFor="flag-tabla" className="cursor-pointer text-xs font-black uppercase text-white">
                Tabla Fija
              </Label>
              <Switch
                id="flag-tabla"
                checked={profileFlags.tabla}
                disabled={toggleProfileFlagMutation.isPending}
                onCheckedChange={(v) => toggleProfileFlagMutation.mutate({ field: "tabla", value: v })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black px-4 py-3">
              <Label htmlFor="flag-remate" className="cursor-pointer text-xs font-black uppercase text-white">
                Remate
              </Label>
              <Switch
                id="flag-remate"
                checked={profileFlags.remate}
                disabled={toggleProfileFlagMutation.isPending}
                onCheckedChange={(v) => toggleProfileFlagMutation.mutate({ field: "remate", value: v })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-black px-4 py-3">
              <Label htmlFor="flag-dupleta" className="cursor-pointer text-xs font-black uppercase text-white">
                Dupleta
              </Label>
              <Switch
                id="flag-dupleta"
                checked={profileFlags.dupleta}
                disabled={toggleProfileFlagMutation.isPending}
                onCheckedChange={(v) => toggleProfileFlagMutation.mutate({ field: "dupleta", value: v })}
              />
            </div>
          </div>
        </section>

        {/* 1. FECHA */}
        <section className="rounded-2xl border border-amber-500/40 bg-[#060a08] p-5">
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
        </section>

        {/* 2. HIPÓDROMOS CON CARRERAS ESE DÍA */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5">
          <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
            2. Selecciona el Hipódromo ({hipodromos.length} disponibles)
          </span>
          {loadingHip ? (
            <p className="text-sm text-[#00ff66] animate-pulse">Buscando hipódromos con carreras...</p>
          ) : hipodromos.length === 0 ? (
            <p className="text-sm text-slate-400">No hay carreras programadas para esta fecha.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {hipodromos.map((h: any) => {
                const idClean = String(h.idhip).trim();
                const isSelected = selectedHip === idClean;
                const isWinOnly = Number(h.tipo) === 0;
                return (
                  <button
                    key={idClean}
                    type="button"
                    onClick={() => setSelectedHip(idClean)}
                    className={`p-4 rounded-xl border text-left font-extrabold transition-all text-base sm:text-lg flex items-center justify-between ${
                      isSelected
                        ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.4)] scale-[1.02]"
                        : "bg-black text-white border-zinc-800 hover:border-[#00ff66]/60"
                    }`}
                  >
                    <div>
                      <span>{String(h.nomhip).trim()}</span>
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
        </section>

        {/* 3. CARRERAS DEL HIPÓDROMO */}
        {selectedHip && (
          <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5">
            <span className="text-xs font-black uppercase tracking-wider text-amber-400 block mb-3">
              3. Selecciona la Carrera — <span className="text-white">{nomHip}</span>
            </span>
            {loadingCarreras ? (
              <p className="text-sm text-[#00ff66] animate-pulse">Cargando carreras...</p>
            ) : carreras.length === 0 ? (
              <p className="text-sm text-slate-400">No hay carreras registradas para este hipódromo.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {carreras.map((c: any) => {
                  const isSelected = selectedCarrera === Number(c.carreraNum);
                  const saldoNeg = c.saldo < 0;
                  return (
                    <button
                      key={c.idprog}
                      type="button"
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

                      <div
                        className={`grid grid-cols-3 gap-1 text-[11px] font-mono p-1.5 rounded-lg border ${
                          isSelected ? "bg-black/20 border-black/30 text-black" : "bg-zinc-950/80 border-zinc-800"
                        }`}
                      >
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
                          <span className={`font-black ${saldoNeg ? "text-rose-500" : "text-cyan-400"}`}>
                            {bs(c.saldo)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* 4. CABALLOS + MARCAR Y CARGAR TABLA FIJA / REMATE */}
        {selectedHip && selectedCarrera !== null && (
          <section className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-4 sm:p-6 space-y-5 shadow-[0_0_30px_rgba(0,255,102,0.2)]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#00ff66]/30 pb-4">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  🐎 {selectedCarrera}ª CARRERA — <span className="text-[#00ff66]">{nomHip}</span>
                </h2>
                <p className="text-xs text-slate-400">
                  Ejemplares inscritos en <code>detprog</code> para la jornada {fecha}.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#00ff66]/50 bg-black px-4 py-3">
                  <Trophy className="h-5 w-5 text-[#00ff66] shrink-0" />
                  <Label htmlFor="valida-tf-carrera" className="cursor-pointer font-black text-sm text-white">
                    Válida para tabla fija
                  </Label>
                  <Switch
                    id="valida-tf-carrera"
                    checked={validaTablaFija}
                    onCheckedChange={setValidaTablaFija}
                  />
                  <Button
                    type="button"
                    onClick={() => cargarTablaFijaMutation.mutate()}
                    disabled={!validaTablaFija || cargarTablaFijaMutation.isPending || caballos.length === 0}
                    className="bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs uppercase h-9 px-4"
                  >
                    <Save className="h-4 w-4 mr-1.5" />
                    {cargarTablaFijaMutation.isPending ? "Cargando..." : "Cargar Tabla Fija"}
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/50 bg-black px-4 py-3">
                  <Flame className="h-5 w-5 text-amber-400 shrink-0" />
                  <Label htmlFor="valida-remate-carrera" className="cursor-pointer font-black text-sm text-white">
                    Válida para el remate
                  </Label>
                  <Switch
                    id="valida-remate-carrera"
                    checked={validaRemate}
                    onCheckedChange={setValidaRemate}
                  />
                  <Button
                    type="button"
                    onClick={() => cargarRemateMutation.mutate()}
                    disabled={cargarRemateMutation.isPending || caballos.length === 0}
                    className="bg-amber-500 hover:bg-amber-400 text-black font-black text-xs uppercase h-9 px-4"
                  >
                    <Save className="h-4 w-4 mr-1.5" />
                    {cargarRemateMutation.isPending ? "Cargando..." : "Cargar Remate"}
                  </Button>
                </div>
              </div>
            </div>

            {loadingCaballos ? (
              <p className="py-10 text-center text-sm animate-pulse">Cargando ejemplares...</p>
            ) : caballos.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                No hay ejemplares en <code>detprog</code> para esta carrera.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <Table className="w-full text-sm sm:text-base">
                  <TableHeader className="bg-black/80 border-b border-[#00ff66]/40">
                    <TableRow>
                      <TableHead className="text-[#00ff66] font-black w-20">Nº</TableHead>
                      <TableHead className="text-[#00ff66] font-black">Ejemplar</TableHead>
                      <TableHead className="text-center text-[#00ff66] font-black w-32">Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-[#00ff66]/20">
                    {caballos.map((cab: any) => (
                      <TableRow key={cab.id} className={cab.ret_ok ? "opacity-50 bg-rose-950/20" : ""}>
                        <TableCell className="font-black text-white">#{cab.nroejem}</TableCell>
                        <TableCell className="font-bold text-slate-100">{cab.nombreeje}</TableCell>
                        <TableCell className="text-center">
                          {cab.ret_ok ? (
                            <span className="rounded bg-red-950 border border-red-500/50 px-2 py-0.5 text-xs font-bold text-red-400">
                              RETIRADO
                            </span>
                          ) : (
                            <span className="rounded bg-[#00ff66]/20 border border-[#00ff66]/40 px-2 py-0.5 text-xs font-bold text-[#00ff66]">
                              CORRE
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
