/* eslint-disable */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ArrowLeft, Trophy, Terminal, CheckCircle2, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/_authenticated/admin/resultados")({
  component: AdminResultadosPage,
});

// Genera la fecha 'YYYY-MM-DD' estricta para la zona horaria de Caracas, Venezuela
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

function AdminResultadosPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Estados de control
  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<string>("");

  // Estados de la Pizarra de Resultados (Win)
  const [pGanador, setPGanador] = useState("");
  const [divWin1, setDivWin1] = useState("");

  // Terminal Logs
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  // 1. Query: Hipódromos activos en la fecha seleccionada
  const { data: hipodromos = [], isLoading: loadingHip } = useQuery({
    enabled: !authLoading,
    queryKey: ["admin-hipodromos-res", fecha],
    queryFn: async () => {
      const { data: progs, error: errProg } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);

      if (errProg) throw errProg;
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip")
        .in("idhip", ids)
        .eq("activo", true)
        .order("nomhip");

      if (error) throw error;
      return data ?? [];
    },
  });

  // Limpiar selecciones dependientes al cambiar fecha
  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera("");
  }, [fecha]);

  // 2. Query: Carreras asociadas al hipódromo y fecha seleccionados
  const { data: carreras = [], isLoading: loadingCarreras } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["admin-carreras-res", selectedHip, fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, conf_ok, cabgan, divgan")
        .eq("idhip", selectedHip)
        .eq("fecha", fecha)
        .order("carrera", { ascending: true });

      if (error) throw error;
      return data ?? [];
    },
  });

  // Carga previa si la carrera ya fue confirmada
  const carreraActual = carreras.find((c) => String(c.carrera) === selectedCarrera);

  useEffect(() => {
    if (carreraActual && carreraActual.conf_ok) {
      setPGanador(carreraActual.cabgan || "");
      setDivWin1(carreraActual.divgan ? String(carreraActual.divgan) : "");
    } else {
      setPGanador("");
      setDivWin1("");
    }
  }, [selectedCarrera, carreraActual]);

  useEffect(() => {
    setSelectedCarrera("");
  }, [selectedHip]);

  // Lógica de cálculo que evalúa la tabla 'dividendos' y aplica el tope 'divmax' de 'hipodromos'
  const consultarCalculadoraPorRangos = async (idhip: string, montoInh: number): Promise<number> => {
    if (montoInh <= 0) return 0.00;
    try {
      const { data: hipData } = await supabase
        .from("hipodromos")
        .select("divmax")
        .eq("idhip", idhip)
        .maybeSingle();

      const divMaxHip = Number(hipData?.divmax ?? 20.00);

      const { data: rangos } = await supabase
        .from("dividendos")
        .select("desde, hasta, fijo, divfijo, adicional")
        .eq("idhip", idhip)
        .order("desde", { ascending: true });

      let calculada = montoInh;
      let encajaEnRango = false;

      if (rangos && rangos.length > 0) {
        for (const r of rangos) {
          const desde = Number(r.desde ?? 0);
          const hasta = Number(r.hasta ?? 999999);

          if (montoInh >= desde && montoInh <= hasta) {
            encajaEnRango = true;
            if (r.fijo !== null && r.fijo !== undefined && Number(r.fijo) > 0) {
              calculada = Number(r.fijo);
            } else if (r.divfijo !== null && r.divfijo !== undefined && Number(r.divfijo) > 0) {
              calculada = Number(r.divfijo);
            } else if (r.adicional !== null && r.adicional !== undefined && Number(r.adicional) > 0) {
              calculada = montoInh + Number(r.adicional);
            }
            break;
          }
        }
      }

      if (!encajaEnRango || calculada > divMaxHip) {
        calculada = divMaxHip;
      }

      return Number(calculada.toFixed(2));
    } catch (e) {
      console.error("Error evaluando rangos de dividendos:", e);
      return Number(montoInh.toFixed(2));
    }
  };

  // Mutation: Guardar/Revertir Resultados y Liquidación
  const mutationProcesar = useMutation({
    mutationFn: async () => {
      if (!selectedHip || !selectedCarrera || !pGanador) {
        throw new Error("Selecciona Hipódromo, Carrera e ingresa el número del ejemplar Ganador.");
      }

      setShowLogs(true);
      const isReversion = carreraActual?.conf_ok;

      if (isReversion) {
        setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] 🔄 REVERSIÓN DETECTADA: Corrigiendo resultado de la carrera ${selectedCarrera}...`]);
      } else {
        setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] 🧮 Evaluando dividendo Win en 'dividendos' y tope 'hipodromos.divmax'...`]);
      }

      const rawDiv = parseFloat(divWin1) || 0;
      const finalWin = await consultarCalculadoraPorRangos(selectedHip, rawDiv);

      setLogs((prev) => [
        ...prev,
        `> Dividendo Ingresado: Bs. ${rawDiv.toFixed(2)}`,
        `> Dividendo Ajustado Final (Tope DIVMAX): Bs. ${finalWin.toFixed(2)}`,
      ]);

      const numCarrera = Number(selectedCarrera);
      const g1 = pGanador.trim().replace(/^0+/, "") || pGanador.trim();

      if (isReversion) {
        // Modo Reversión y Corrección
        setLogs((prev) => [...prev, `> Revertiendo pagos anteriores y recalculando ganadores con el nuevo ejemplar #${g1}...`]);

        const { data: resRev, error: errRev } = await supabase.rpc("revertir_y_procesar_premios_win", {
          p_idhip: selectedHip,
          p_fecha: fecha,
          p_carrera: numCarrera,
          p_nuevo_cabgan: g1,
          p_nuevo_divgan: finalWin,
        });

        if (errRev) {
          throw new Error(`Error en la reversión: ${errRev.message}`);
        }

        const infoRev = resRev as {
          tickets_revertidos: number;
          total_descontado: number;
          tickets_ganadores: number;
          total_abonado: number;
        };

        setLogs((prev) => [
          ...prev,
          `> 🔻 Tickets erróneos revertidos: ${infoRev?.tickets_revertidos ?? 0} (Bs. ${(infoRev?.total_descontado ?? 0).toFixed(2)} descontados)`,
          `> 🟢 Nuevos tickets ganadores abonados: ${infoRev?.tickets_ganadores ?? 0} (Bs. ${(infoRev?.total_abonado ?? 0).toFixed(2)} abonados)`,
        ]);
      } else {
        // Modo Normal Primera Vez
        setLogs((prev) => [...prev, `> Guardando resultado en 'programa' para la carrera ${numCarrera}...`]);

        const { error: errProgUpdate } = await supabase
          .from("programa")
          .update({
            cabgan: g1,
            divgan: finalWin,
            conf_ok: true,
            bloquea_ok: true,
          })
          .eq("idhip", selectedHip)
          .eq("fecha", fecha)
          .eq("carrera", numCarrera);

        if (errProgUpdate) {
          throw new Error(`Error al actualizar programa: ${errProgUpdate.message}`);
        }

        setLogs((prev) => [...prev, `> Liquidando tickets en apuestas_win y abonando premios a usuarios...`]);

        const { data: resPremios, error: errPremios } = await supabase.rpc("procesar_premios_win", {
          p_idhip: selectedHip,
          p_fecha: fecha,
          p_carrera: numCarrera,
          p_cabgan: g1,
          p_divgan: finalWin,
        });

        if (errPremios) {
          setLogs((prev) => [...prev, `⚠️ Advertencia liquidando tickets: ${errPremios.message}`]);
        } else {
          const info = resPremios as { tickets_ganadores: number; total_abonado: number };
          setLogs((prev) => [
            ...prev,
            `> Tickets ganadores procesados: ${info?.tickets_ganadores ?? 0}`,
            `> Total abonado en saldos: Bs. ${(info?.total_abonado ?? 0).toFixed(2)}`,
          ]);
        }
      }

      setLogs((prev) => [...prev, `> Resultado completado exitosamente.`]);

      return { carrera: numCarrera, ganador: g1, dividendo: finalWin, esReversion: isReversion };
    },
    onSuccess: (data) => {
      const msg = data.esReversion
        ? `¡Carrera ${data.carrera}ª REVERTIDA y CORREGIDA! Nuevo Ganador: #${data.ganador}`
        : `¡Carrera ${data.carrera}ª procesada! Ganador: #${data.ganador} (Bs. ${data.dividendo})`;

      toast.success(msg);

      qc.invalidateQueries({ queryKey: ["admin-carreras-res", selectedHip, fecha] });
      qc.invalidateQueries({ queryKey: ["apuestas-carreras-win"] });
      qc.invalidateQueries({ queryKey: ["user-profile-balance"] });
    },
    onError: (err: any) => {
      setLogs((prev) => [...prev, `❌ ERROR: ${err.message || JSON.stringify(err)}`]);
      toast.error(err.message || "Error al procesar los resultados");
    },
  });

  if (authLoading) return <div className="p-4 text-muted-foreground">Cargando…</div>;

  return (
    <div className="container mx-auto max-w-4xl space-y-5 p-3 sm:p-5">
      {/* NAVEGACIÓN Y CABECERA */}
      <div className="flex flex-wrap items-center justify-between border-b pb-3 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() => navigate({ to: "/panel" })}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> VOLVER AL PANEL
        </Button>
      </div>

      <h1 className="font-display text-2xl font-bold">Carga de Resultados (Win)</h1>

      <div className="grid gap-5 md:grid-cols-12">
        {/* PARÁMETROS DE SELECCIÓN */}
        <div className="md:col-span-5 space-y-4">
          <Card className="shadow-sm border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold">Selección de Carrera</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Fecha</Label>
                <Input
                  type="date"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  className="h-10 text-sm"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Hipódromo</Label>
                <select
                  value={selectedHip}
                  onChange={(e) => setSelectedHip(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">{loadingHip ? "Cargando…" : hipodromos.length ? "Selecciona Hipódromo" : "Sin programa hoy"}</option>
                  {hipodromos.map((h) => (
                    <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Carrera</Label>
                <select
                  value={selectedCarrera}
                  disabled={!selectedHip}
                  onChange={(e) => setSelectedCarrera(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50"
                >
                  <option value="">{loadingCarreras ? "Cargando…" : !carreras.length ? "Sin carreras" : "Selecciona Carrera"}</option>
                  {carreras.map((c) => (
                    <option key={c.idprog} value={c.carrera}>
                      {c.carrera}ª Carrera {c.hora ? `(${c.hora})` : ""} {c.conf_ok ? "✓ [CONFIRMADA]" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* PIZARRA DEL GANADOR */}
        <div className="md:col-span-7 space-y-4">
          <Card className="shadow-sm border border-border">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Trophy className="h-4 w-4 text-amber-500" />
                Pizarra del Ganador (1° Lugar)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-4">
                <div className="grid grid-cols-12 gap-3 items-center">
                  <div className="col-span-12 sm:col-span-5 space-y-1">
                    <Label className="text-xs font-bold uppercase text-amber-500">Ejemplar Ganador (#)</Label>
                    <Input
                      type="text"
                      maxLength={2}
                      placeholder="Ej: 4"
                      value={pGanador}
                      onChange={(e) => setPGanador(e.target.value)}
                      className="h-11 text-center font-mono font-bold text-lg border-amber-500/50"
                    />
                  </div>

                  <div className="col-span-12 sm:col-span-7 space-y-1">
                    <Label className="text-xs font-bold uppercase text-emerald-500">Dividendo Ganador (Bs.)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={divWin1}
                      onChange={(e) => setDivWin1(e.target.value)}
                      className="h-11 text-right font-mono font-bold text-lg text-emerald-400 border-emerald-500/50"
                    />
                  </div>
                </div>
              </div>

              <Button
                size="lg"
                onClick={() => mutationProcesar.mutate()}
                disabled={mutationProcesar.isPending || !selectedCarrera || !pGanador}
                className={`w-full font-bold text-slate-950 shadow-md py-6 ${
                  carreraActual?.conf_ok
                    ? "bg-rose-500 hover:bg-rose-600 text-white"
                    : "bg-amber-500 hover:bg-amber-600 text-slate-950"
                }`}
              >
                {carreraActual?.conf_ok ? (
                  <>
                    <RefreshCw className="w-5 h-5 mr-2 animate-spin-slow" />
                    {mutationProcesar.isPending ? "CORRIGIENDO Y REVIRTIENDO..." : "CORREGIR Y REVERTIR RESULTADO"}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5 mr-2" />
                    {mutationProcesar.isPending ? "PROCESANDO GANADOR..." : "PUBLICAR RESULTADO Y LIQUIDAR PREMIOS"}
                  </>
                )}
              </Button>

              {showLogs && (
                <div className="space-y-1.5 mt-3">
                  <Label className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground flex items-center gap-1">
                    <Terminal className="h-3.5 w-3.5 text-emerald-400" /> Auditoría del Proceso:
                  </Label>
                  <div className="font-mono text-xs bg-zinc-950 text-emerald-400 p-3 border border-zinc-800 rounded-lg max-h-[140px] overflow-y-auto space-y-1">
                    {logs.map((log, index) => (
                      <div key={index}>{log}</div>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
