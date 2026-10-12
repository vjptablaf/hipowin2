import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Sliders, ClipboardList, Trophy, AlertTriangle, Terminal, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/resultados")({
  component: AdminResultadosPage,
});

// Genera la fecha 'YYYY-MM-DD' estricta para la zona horaria de Caracas, Venezuela
function todayISO() {
  const caracasString = new Date().toLocaleString("en-US", {
    timeZone: "America/Caracas",
  });
  const d = new Date(caracasString);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function AdminResultadosPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  
  // Estados de control
  const [fecha, setFecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string>("");
  const [selectedCarrera, setSelectedCarrera] = useState<string>("");
  const [tasaCambio, setTasaCambio] = useState<string>(() => localStorage.getItem("ultimaTasaPro") || "1.00");
  
  // Estados de la Pizarra (Solo Ganador / Win)
  const [pGanador, setPGanador] = useState("");
  const [divWin1, setDivWin1] = useState("");
  const [textoRaw, setTextoRaw] = useState("");
  
  // Terminal Logs simulados
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);

  // Guardar tasa localmente
  const handleTasaChange = (val: string) => {
    setTasaCambio(val);
    localStorage.setItem("ultimaTasaPro", val);
  };

  // 1. Query: Hipódromos activos en la fecha seleccionada con Fallback dinámico
  const { data: hipodromos = [] } = useQuery({
    queryKey: ["admin-hipodromos", fecha],
    queryFn: async () => {
      const { data: progs } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);
     
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (ids.length === 0) return [];

      const { data } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip")
        .in("idhip", ids)
        .eq("activo", true);

      const mapeados = ids.map((id) => {
        const encontrado = data?.find((h) => h.idhip === id);
        return {
          idhip: id,
          nomhip: encontrado?.nomhip || `Hipódromo (${id})`
        };
      });

      return mapeados;
    },
  });

  // Limpiar selecciones dependientes si cambia la fecha
  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera("");
  }, [fecha]);

  // 2. Query: Carreras asociadas al hipódromo y fecha
  const { data: carreras = [] } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["admin-carreras", selectedHip, fecha],
    queryFn: async () => {
      const { data } = await supabase
        .from("programa")
        .select("carrera")
        .eq("idhip", selectedHip)
        .eq("fecha", fecha)
        .order("carrera", { ascending: true });
     
      return Array.from(new Set((data ?? []).map((c) => String(c.carrera))));
    },
  });

  useEffect(() => {
    setSelectedCarrera("");
  }, [selectedHip]);

  // Lógica de calculadora local de escalas y dividendos unitarios
  const consultarCalculadoraLocal = async (idhip: string, montoInh: number) => {
    if (montoInh <= 0) return 0.00;
    try {
      const { data: hReal } = await supabase.from("hipodromos").select("*").eq("idhip", idhip).maybeSingle();
      if (!hReal) return montoInh;

      const tipoHipodromo = hReal.tipo || 0; 
      const costoBoletoBase = Number(hReal.cos_bol || 100.0);
      const divMaxRegistro = Number(hReal.divmax || 1500.0);

      let topeAbsoluto = divMaxRegistro;
      let dividendoFinalUnitario = montoInh;

      if (tipoHipodromo === 1) {
        dividendoFinalUnitario = (costoBoletoBase / 2) * 1.0;
      } else {
        dividendoFinalUnitario = montoInh;
      }

      if (dividendoFinalUnitario > topeAbsoluto) dividendoFinalUnitario = topeAbsoluto;
      return Number(dividendoFinalUnitario.toFixed(2));
    } catch (e) {
      return montoInh;
    }
  };

  // Mutation: Procesar Ganador y Dividendos (Win)
  const mutationProcesar = useMutation({
    mutationFn: async () => {
      if (!selectedHip || !selectedCarrera || !pGanador) {
        throw new Error("Debe seleccionar Hipódromo, Carrera e ingresar el ejemplar Ganador.");
      }

      setShowLogs(true);
      setLogs((prev) => [...prev, `[${new Date().toLocaleTimeString()}] 🧮 Calculando escalas dinámicas (Win)...`]);

      const finalWin1 = await consultarCalculadoraLocal(selectedHip, parseFloat(divWin1) || 0);

      setLogs((prev) => [
        ...prev,
        `> Dividendo Auditado Win (1°): Bs. ${finalWin1}`,
      ]);

      const pad = (n: string) => n.trim().padStart(2, "0");
      const numCarrera = Number(selectedCarrera);
      const g1 = pad(pGanador);

      const payload = {
        cabgan: g1,
        divgan: finalWin1,
        conf_ok: true,
      };

      setLogs((prev) => [...prev, `> Guardando resultados en el programa...`]);

      const { data: updated, error: errorUpd } = await supabase
        .from("programa")
        .update(payload)
        .eq("fecha", fecha)
        .eq("idhip", selectedHip)
        .eq("carrera", numCarrera)
        .select("idprog");

      if (errorUpd) throw new Error(`Error guardando dividendos: ${errorUpd.message}`);
      if (!updated || updated.length === 0) throw new Error("No se encontró la carrera en el programa.");

      setLogs((prev) => [
        ...prev,
        `> Resultados y dividendos guardados correctamente.`,
        `> PROCESO DE CIERRE DE CARRERA COMPLETADO.`
      ]);

      return payload;
    },
    onSuccess: () => {
      toast.success("¡Carrera procesada con éxito!");
     
      // Limpieza de inputs
      setPGanador("");
      setDivWin1("");
      setTextoRaw("");

      // Revalidación de caché
      qc.invalidateQueries({ queryKey: ["admin-carreras", selectedHip, fecha] });
    },
    onError: (err: any) => {
      console.error("MUTATION ERROR INTERCEPTED:", err);
      setLogs((prev) => [...prev, `❌ CRITICAL ERROR: ${err.message || JSON.stringify(err)}`]);
      toast.error(err.message || "Error al procesar los resultados");
    }
  });

  return (
    <div className="container mx-auto max-w-7xl p-3 sm:p-4 space-y-4 sm:space-y-6">
      {/* Botón Volver al Panel y Cabecera */}
      <div className="flex flex-wrap gap-2 items-center justify-between border-b pb-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() => navigate({ to: "/panel" })}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> VOLVER AL PANEL
        </Button>
        <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
          <Trophy className="h-6 w-6 text-amber-500" /> Resultados de Carreras (Win)
        </h1>
      </div>

      <div className="grid gap-4 sm:gap-6 md:grid-cols-12">
        
        {/* Columna Izquierda: Configuración de Carrera */}
        <div className="md:col-span-5">
          <Card className="shadow-md border-0 rounded-xl">
            <CardHeader className="bg-card pb-2">
              <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2 text-muted-foreground">
                <Sliders className="h-5 w-5 text-emerald-500" />
                Configuración de Carrera
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
             
              <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-50/10 space-y-1.5">
                <Label className="font-bold text-emerald-500 text-xs uppercase tracking-wider flex items-center gap-1">
                  Tasa del Día (BS)
                </Label>
                <Input 
                  type="number" 
                  step="0.01" 
                  value={tasaCambio} 
                  onChange={(e) => handleTasaChange(e.target.value)}
                  className="text-base sm:text-lg font-mono font-bold text-primary"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-sm font-semibold">Fecha</Label>
                <Input 
                  type="date" 
                  value={fecha} 
                  onChange={(e) => setFecha(e.target.value)} 
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-sm font-semibold">Hipódromo</Label>
                <select 
                  value={selectedHip} 
                  onChange={(e) => setSelectedHip(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs sm:text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">Seleccione Hipódromo</option>
                  {hipodromos.map((h) => (
                    <option key={h.idhip} value={h.idhip}>{h.nomhip}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs sm:text-sm font-semibold text-amber-500">Número de Carrera</Label>
                <select 
                  value={selectedCarrera} 
                  disabled={!selectedHip}
                  onChange={(e) => setSelectedCarrera(e.target.value)}
                  className="w-full rounded-md border border-amber-500/40 bg-background px-3 py-2 text-xs sm:text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">-- Seleccione Carrera --</option>
                  {carreras.map((c) => (
                    <option key={c} value={c}>Carrera {c}</option>
                  ))}
                </select>
                <p className="text-[11px] text-amber-600 flex items-start gap-1 mt-1">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  Seleccione la carrera para registrar el ejemplar ganador y su dividendo oficial.
                </p>
              </div>

            </CardContent>
          </Card>
        </div>

        {/* Columna Derecha: Entrada de Resultados y Dividendos */}
        <div className="md:col-span-7">
          <Card className="shadow-md border-0 rounded-xl">
            <CardHeader className="bg-card pb-2">
              <CardTitle className="text-base sm:text-lg font-bold flex items-center gap-2 text-primary">
                <ClipboardList className="h-5 w-5 text-blue-500" />
                Entrada de Resultado (Ganador - Win)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
             
              <div className="p-4 rounded-xl bg-blue-50/5 border border-dashed border-blue-500/40 space-y-4">
                <h6 className="text-blue-500 font-bold text-xs uppercase tracking-wider flex items-center gap-1">
                  <Trophy className="h-4 w-4" /> Pizarra Oficial (Ganador)
                </h6>

                {/* 1er Lugar / Ganador */}
                <div className="grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-4">
                    <span className="w-full inline-block bg-amber-500 text-slate-950 text-xs font-bold text-center py-2 rounded uppercase shadow-sm">Ganador (#)</span>
                  </div>
                  <div className="col-span-5 sm:col-span-3">
                    <Input type="text" maxLength={2} placeholder="00" value={pGanador} onChange={(e) => setPGanador(e.target.value)} className="text-center font-bold border-amber-500 text-base" />
                  </div>
                  <div className="col-span-7 sm:col-span-5">
                    <div className="relative flex items-center">
                      <span className="absolute left-2 text-[10px] text-emerald-500 font-bold">Win Bs</span>
                      <Input type="number" step="0.01" placeholder="0.00" value={divWin1} onChange={(e) => setDivWin1(e.target.value)} className="pl-14 text-right font-mono font-bold text-emerald-500 text-sm h-10" />
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold uppercase text-muted-foreground">Texto Oficial Exóticas (Opcional)</Label>
                <Textarea 
                  rows={3} 
                  placeholder="Pegue aquí bloques adicionales de dividendos si es necesario..." 
                  value={textoRaw}
                  onChange={(e) => setTextoRaw(e.target.value)}
                  className="font-mono text-xs bg-muted/40 resize-none"
                />
              </div>

              <Button 
                onClick={() => mutationProcesar.mutate()} 
                disabled={mutationProcesar.isPending || !selectedCarrera}
                className="w-full font-bold py-5 text-sm sm:text-base bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
              >
                {mutationProcesar.isPending ? "PROCESANDO GANADOR..." : "⚡ PROCESAR GANADOR Y DIVIDENDO"}
              </Button>

              {/* Servidor Console Log Output */}
              {showLogs && (
                <div className="space-y-1.5 mt-4">
                  <Label className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground flex items-center gap-1">
                    <Terminal className="h-3.5 w-3.5 text-emerald-400" /> Log de Operaciones en Servidor:
                  </Label>
                  <div className="font-mono text-xs bg-zinc-950 text-emerald-400 p-4 border border-zinc-800 rounded-lg max-h-[160px] overflow-y-auto space-y-1 shadow-inner">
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
