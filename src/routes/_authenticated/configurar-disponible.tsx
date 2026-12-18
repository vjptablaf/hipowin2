// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Save, SlidersHorizontal, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/neonClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const Route = createFileRoute("/_authenticated/configurar-disponible")({
  head: () => ({
    meta: [{ title: "Configurar Disponible — Admin" }],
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

type HipodromoRow = {
  idhip: string;
  nomhip: string;
  activo?: boolean | null;
  activo_ok?: boolean | number | string | null;
  tipo?: number | null;
};

function isHipDisponible(h: HipodromoRow): boolean {
  return h.activo === true || h.activo_ok === true || h.activo_ok === 1 || String(h.activo_ok) === "1";
}

function ConfigurarDisponiblePage() {
  const qc = useQueryClient();

  const [fecha, setFecha] = useState<string>(() => todayISO());
  const [carrera, setCarrera] = useState<string>("1");
  const [hora, setHora] = useState<string>("12:00");

  // Switches estilo captura (Tabla Fija / Remate / Polla opcional)
  const [validaPolla, setValidaPolla] = useState<boolean>(false);
  const [validaNro, setValidaNro] = useState<string>("1");
  const [validaTablaFija, setValidaTablaFija] = useState<boolean>(true);
  const [validaRemate, setValidaRemate] = useState<boolean>(true);

  // Estado local de disponibilidad por idhip (solo columna Disponible en el grid)
  const [draftDisponible, setDraftDisponible] = useState<Record<string, boolean>>({});

  const { data: hipodromos = [], isLoading } = useQuery({
    queryKey: ["configurar-disponible-hipodromos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip, activo, activo_ok, tipo")
        .order("nomhip", { ascending: true });
      if (error) throw error;

      const list = (data ?? []) as HipodromoRow[];
      const initialMap: Record<string, boolean> = {};
      for (const h of list) {
        initialMap[String(h.idhip).trim()] = isHipDisponible(h);
      }
      setDraftDisponible((prev) => (Object.keys(prev).length === 0 ? initialMap : prev));
      return list;
    },
  });

  const seleccionadosIds = useMemo(
    () =>
      hipodromos
        .map((h) => String(h.idhip).trim())
        .filter((id) => Boolean(draftDisponible[id])),
    [hipodromos, draftDisponible]
  );

  const toggleDisponible = (idhip: string, checked: boolean) => {
    const key = String(idhip).trim();
    setDraftDisponible((prev) => ({ ...prev, [key]: checked }));
  };

  const guardarMutation = useMutation({
    mutationFn: async () => {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user) {
        throw new Error("Usuario no autenticado o sesión expirada");
      }
      const adminUserId = authData.user.id;
      const nroCarrera = Math.max(1, parseInt(carrera, 10) || 1);
      const nroValidaFinal = validaPolla ? Math.max(1, parseInt(validaNro, 10) || 1) : 0;
      const validaRemateValor = validaRemate ? 1 : 0;

      // 1. Actualizar columna activo / activo_ok en hipodromos según el grid
      for (const h of hipodromos) {
        const idClean = String(h.idhip).trim();
        const disponible = Boolean(draftDisponible[idClean]);
        const { error: upHipErr } = await supabase
          .from("hipodromos")
          .update({ activo: disponible, activo_ok: disponible })
          .eq("idhip", h.idhip);
        if (upHipErr) throw upHipErr;
      }

      // 2. Para cada hipódromo marcado como Disponible, sincronizar Tabla Fija y/o Remate
      for (const idClean of seleccionadosIds) {
        const hipObj = hipodromos.find((h) => String(h.idhip).trim() === idClean);
        const trackName = (hipObj?.nomhip || idClean).trim();

        // Buscar programa de la fecha/carrera si existe
        const { data: progRow } = await supabase
          .from("programa")
          .select("idprog")
          .eq("idhip", idClean)
          .eq("fecha", fecha)
          .eq("carrera", nroCarrera)
          .maybeSingle();

        if (progRow?.idprog) {
          await supabase
            .from("programa")
            .update({
              hora,
              valida_polla: validaPolla,
              valida_nro: nroValidaFinal,
              valida_remate: validaRemateValor,
            })
            .eq("idprog", progRow.idprog);
        }

        // Obtener ejemplares base desde detprog (si ya existe programación cargada)
        const { data: detRows } = await supabase
          .from("detprog")
          .select("nroejem, nombreeje, ret_ok")
          .eq("idhip", idClean)
          .eq("fecha", fecha)
          .eq("carrera", nroCarrera);

        const ejemplares = (detRows ?? []).map((d) => ({
          nroejem: String(d.nroejem ?? "").trim(),
          nombreeje: String(d.nombreeje ?? "").trim(),
          retirado: Boolean(d.ret_ok),
        }));

        // TABLA FIJA (races + horses) como en cargar-programa.tsx
        if (validaTablaFija && ejemplares.length > 0) {
          const closeAt = new Date(`${fecha}T${hora || "12:00"}:00-04:00`).toISOString();

          const { data: exRace } = await supabase
            .from("races")
            .select("id")
            .eq("owner_id", adminUserId)
            .eq("track", trackName)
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
              throw new Error(`Tabla Fija (${trackName}) ya tiene jugadas; no se reemplazaron horses`);
            }
          } else {
            const { data: nr, error: rErr } = await supabase
              .from("races")
              .insert({
                owner_id: adminUserId,
                track: trackName,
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

          const horseRows = ejemplares.map((e) => ({
            race_id: raceId,
            number: parseInt(e.nroejem, 10) || 0,
            name: e.nombreeje,
            retired: e.retirado,
          }));
          const { error: hErr } = await supabase.from("horses").insert(horseRows);
          if (hErr) throw hErr;
        }

        // REMATE (remates) como en cargar-programa.tsx
        if (validaRemate && progRow?.idprog && ejemplares.length > 0) {
          await supabase
            .from("remates")
            .delete()
            .eq("admin_id", adminUserId)
            .eq("carrera_id", progRow.idprog);

          const remateRows = ejemplares.map((e) => ({
            carrera_id: progRow.idprog,
            admin_id: adminUserId,
            numero: parseInt(e.nroejem, 10) || 0,
            nombre: e.nombreeje,
            retirado: e.retirado,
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
          if (remErr) throw new Error(`Error al cargar remates (${trackName}): ${remErr.message}`);
        }
      }

      return { total: seleccionadosIds.length };
    },
    onSuccess: ({ total }) => {
      const modos = [
        validaTablaFija ? "Tabla Fija" : null,
        validaRemate ? "Remate" : null,
        validaPolla ? `Polla (${validaNro}ª)` : null,
      ]
        .filter(Boolean)
        .join(" + ");

      toast.success(
        `Disponibilidad guardada (${total} hipódromos activos)${modos ? ` · Sincronizado: ${modos}` : ""}`
      );
      void qc.invalidateQueries({ queryKey: ["configurar-disponible-hipodromos"] });
      void qc.invalidateQueries({ queryKey: ["hipodromos-activos"] });
      void qc.invalidateQueries({ queryKey: ["monitorear-hipodromos"] });
      void qc.invalidateQueries({ queryKey: ["remates"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto max-w-4xl space-y-6 pt-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#00ff66]/30 pb-4">
          <Link
            to="/monitorear"
            className="h-11 px-4 rounded-xl border border-zinc-700 bg-[#060a08] text-zinc-200 hover:text-white hover:border-[#00ff66] font-extrabold text-xs uppercase flex items-center justify-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" /> Volver a Monitorear
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-white flex items-center gap-2">
            <SlidersHorizontal className="h-6 w-6 text-[#00ff66]" /> Configurar Disponible
          </h1>
        </div>

        {/* Controles estilo captura */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-4 space-y-3">
            <div className="text-xs uppercase tracking-widest text-[#00ff66] font-black">
              Configuración de Polla
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="cfg-polla" className="text-sm font-bold text-slate-200 flex items-center gap-2 cursor-pointer">
                <span className="text-amber-400">★</span> Válida para la polla
              </Label>
              <Switch id="cfg-polla" checked={validaPolla} onCheckedChange={setValidaPolla} />
            </div>

            {validaPolla && (
              <div className="pt-2 border-t border-[#00ff66]/20 flex items-center justify-between gap-3">
                <Label htmlFor="cfg-valida-nro" className="text-xs font-bold text-amber-400 uppercase">
                  Nº Válida
                </Label>
                <Input
                  id="cfg-valida-nro"
                  type="number"
                  min="1"
                  max="6"
                  value={validaNro}
                  onChange={(e) => setValidaNro(e.target.value)}
                  className="w-24 h-9 bg-black border-amber-500/60 text-amber-400 font-bold text-center"
                />
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="cfg-tf" className="text-sm font-bold text-slate-200 flex items-center gap-2 cursor-pointer">
                <span className="text-amber-400">★</span> Válida para tabla fija
              </Label>
              <Switch id="cfg-tf" checked={validaTablaFija} onCheckedChange={setValidaTablaFija} />
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#00ff66]/20">
              <Label htmlFor="cfg-remate" className="text-sm font-bold text-slate-200 flex items-center gap-2 cursor-pointer">
                <span className="text-amber-400">★</span> Válida para el remate
              </Label>
              <Switch id="cfg-remate" checked={validaRemate} onCheckedChange={setValidaRemate} />
            </div>
          </div>
        </section>

        {/* Parámetros de jornada para cargar Tabla Fija / Remate desde detprog */}
        <section className="rounded-2xl border border-amber-500/40 bg-[#060a08] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label htmlFor="cfg-fecha" className="text-[11px] uppercase text-amber-400 font-bold">
              Fecha
            </Label>
            <Input
              id="cfg-fecha"
              type="date"
              value={fecha}
              onChange={(e) => setFecha(e.target.value)}
              className="h-10 bg-black border-amber-500/50 text-white"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cfg-carrera" className="text-[11px] uppercase text-amber-400 font-bold">
              Carrera
            </Label>
            <Input
              id="cfg-carrera"
              type="number"
              min="1"
              value={carrera}
              onChange={(e) => setCarrera(e.target.value)}
              className="h-10 bg-black border-amber-500/50 text-[#00ff66] font-bold"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cfg-hora" className="text-[11px] uppercase text-amber-400 font-bold">
              Hora cierre
            </Label>
            <Input
              id="cfg-hora"
              type="time"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
              className="h-10 bg-black border-amber-500/50 text-white"
            />
          </div>
        </section>

        {/* Grid con SOLO la columna Disponible */}
        <section className="rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-4 shadow-[0_0_25px_rgba(0,255,102,0.15)]">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs uppercase font-black text-amber-400 flex items-center gap-1.5">
              <Sparkles className="h-4 w-4" /> Hipódromos ({seleccionadosIds.length} disponibles)
            </span>
          </div>

          {isLoading ? (
            <p className="py-8 text-center text-sm animate-pulse">Cargando hipódromos...</p>
          ) : (
            <Table>
              <TableHeader className="bg-black/80 border-b border-[#00ff66]/40">
                <TableRow>
                  <TableHead className="text-center text-[#00ff66] font-black uppercase">
                    Disponible
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-[#00ff66]/20">
                {hipodromos.map((h) => {
                  const idClean = String(h.idhip).trim();
                  const checked = Boolean(draftDisponible[idClean]);
                  return (
                    <TableRow key={idClean} className="hover:bg-[#00ff66]/5">
                      <TableCell className="py-3">
                        <div className="flex items-center justify-between gap-4 px-2">
                          <span className="font-black text-white text-sm sm:text-base">
                            {h.nomhip?.trim() || idClean}
                          </span>
                          <Switch
                            checked={checked}
                            onCheckedChange={(val) => toggleDisponible(idClean, val)}
                            aria-label={`Disponible ${h.nomhip}`}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </section>

        <Button
          onClick={() => guardarMutation.mutate()}
          disabled={guardarMutation.isPending}
          className="w-full h-13 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase text-sm tracking-wider rounded-xl shadow-[0_0_20px_rgba(0,255,102,0.35)]"
        >
          <Save className="h-5 w-5 mr-2" />
          {guardarMutation.isPending
            ? "Guardando y sincronizando..."
            : "Guardar Disponible y Cargar Modalidades"}
        </Button>
      </div>
    </main>
  );
}
