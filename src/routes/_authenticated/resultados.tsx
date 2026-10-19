/* eslint-disable */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  ArrowLeft,
  Trophy,
  Terminal,
  CheckCircle2,
  RefreshCw,
  Zap,
  Calendar,
  Lock,
  Unlock,
  AlertTriangle,
  Flame,
  LayoutDashboard
} from "lucide-react";

export const Route = createFileRoute("/_authenticated/resultados")({
  head: () => ({
    meta: [
      { title: "Resultados y Liquidación" },
      { name: "description", content: "Carga de resultados y liquidación de apuestas Win." },
    ],
  }),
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

interface DetProgEjemplar {
  nroejem: string;
  nombreeje: string;
  ret_ok: boolean | null;
  divgan: number | null;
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
      const ids = Array.from(new Set((progs ?? []).map((p) => String(p.idhip).trim())));
      if (ids.length === 0) return [];

      const { data, error } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip")
        .in("idhip", ids)
        .eq("activo", true)
        .order("nomhip");

      if (error) throw error;
      return (data ?? []).map((h) => ({
        ...h,
        idhip: String(h.idhip).trim(),
      }));
    },
  });

  // Limpiar selecciones dependientes al cambiar fecha
  useEffect(() => {
    setSelectedHip("");
    setSelectedCarrera("");
    setPGanador("");
    setDivWin1("");
  }, [fecha]);

  // 2. Query: Carreras asociadas al hipódromo y fecha seleccionados
  const { data: carreras = [], isLoading: loadingCarreras } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["admin-carreras-res", selectedHip, fecha],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, conf_ok, bloquea_ok, cabgan, divgan")
        .eq("idhip", selectedHip.trim())
        .eq("fecha", fecha)
        .order("carrera", { ascending: true });

      if (error) throw error;
      return (data ?? []).sort((a, b) => Number(a.carrera) - Number(b.carrera));
    },
  });

  // Carga previa si la carrera ya fue confirmada
  const carreraActual = useMemo(() => {
    return carreras.find((c) => String(c.carrera) === String(selectedCarrera));
  }, [carreras, selectedCarrera]);

  useEffect(() => {
    if (carreraActual && carreraActual.conf_ok) {
      setPGanador(carreraActual.cabgan ? String(carreraActual.cabgan).trim() : "");
      setDivWin1(carreraActual.divgan ? String(carreraActual.divgan) : "");
    } else {
      setPGanador("");
      setDivWin1("");
    }
  }, [selectedCarrera, carreraActual]);

  useEffect(() => {
    setSelectedCarrera("");
  }, [selectedHip]);

  // 3. Query: Ejemplares inscritos de la carrera seleccionada
  const { data: ejemplares = [], isLoading: loadingEjemplares } = useQuery({
    enabled: !!selectedHip && !!selectedCarrera,
    queryKey: ["admin-carraballos-res", selectedHip, fecha, selectedCarrera],
    queryFn: async () => {
      const nCarrera = Number(selectedCarrera);
      const strHip = selectedHip.trim();

      const { data, error } = await supabase
        .from("detprog")
        .select("nroejem, nombreeje, ret_ok, divgan")
        .eq("idhip", strHip)
        .eq("fecha", fecha)
        .eq("carrera", nCarrera);

      if (error) {
        console.error("Error al obtener detprog:", error);
        return [];
      }

      return ((data ?? []) as DetProgEjemplar[]).sort(
        (a, b) => Number(a.nroejem || 0) - Number(b.nroejem || 0)
      );
    },
  });

  // Lógica de cálculo que evalúa la tabla 'dividendos' y aplica el tope 'divmax' de 'hipodromos'
  const consultarCalculadoraPorRangos = async (idhip: string, montoInh: number): Promise<number> => {
    if (montoInh <= 0) return 0.00;
    try {
      const cleanHip = idhip.trim();
      const { data: hipData } = await supabase
        .from("hipodromos")
        .select("divmax")
        .eq("idhip", cleanHip)
        .maybeSingle();

      const divMaxHip = Number(hipData?.divmax ?? 140.00);

      const { data: rangos } = await supabase
        .from("dividendos")
        .select("desde, hasta, fijo, divfijo, adicional")
        .eq("idhip", cleanHip)
        .order("desde", { ascending: true });

      let calculada = montoInh;

      if (rangos && rangos.length > 0) {
        for (const r of rangos) {
          const desde = Number(r.desde ?? 0);
          const hasta = Number(r.hasta ?? 999999);

          if (montoInh >= desde && montoInh <= hasta) {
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

      // Tope de seguridad DIVMAX
      if (divMaxHip > 0 && calculada > divMaxHip) {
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
      const isReversion = !!carreraActual?.conf_ok;
      const cleanHip = selectedHip.trim();
      const numCarrera = Number(selectedCarrera);
      const g1 = pGanador.trim().replace(/^0+/, "") || pGanador.trim();

      if (isReversion) {
        setLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] 🔄 REVERSIÓN DETECTADA: Corrigiendo resultado de la carrera ${numCarrera}...`,
        ]);
      } else {
        setLogs((prev) => [
          ...prev,
          `[${new Date().toLocaleTimeString()}] 🧮 Evaluando dividendo Win en tabla 'dividendos' y tope 'hipodromos.divmax'...`,
        ]);
      }

      const rawDiv = parseFloat(divWin1) || 0;
      const finalWin = await consultarCalculadoraPorRangos(cleanHip, rawDiv);

      setLogs((prev) => [
        ...prev,
        `> Hipódromo: ${cleanHip} | Carrera: ${numCarrera}ª`,
        `> Dividendo Ingresado: Bs. ${rawDiv.toFixed(2)}`,
        `> Dividendo Ajustado Final (Tope DIVMAX): Bs. ${finalWin.toFixed(2)}`,
      ]);

      if (isReversion) {
        // Modo Reversión y Corrección
        setLogs((prev) => [
          ...prev,
          `> Revertiendo pagos anteriores y recalculando ganadores con nuevo ejemplar #${g1}...`,
        ]);

        const { data: resRev, error: errRev } = await supabase.rpc(
          "revertir_y_procesar_premios_win",
          {
            p_idhip: cleanHip,
            p_fecha: fecha,
            p_carrera: numCarrera,
            p_nuevo_cabgan: g1,
            p_nuevo_divgan: finalWin,
          }
        );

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
        setLogs((prev) => [
          ...prev,
          `> Guardando resultado en 'programa' para la carrera ${numCarrera}...`,
        ]);

        const { error: errProgUpdate } = await supabase
          .from("programa")
          .update({
            cabgan: g1,
            divgan: finalWin,
            conf_ok: true,
            bloquea_ok: true,
          })
          .eq("idhip", cleanHip)
          .eq("fecha", fecha)
          .eq("carrera", numCarrera);

        if (errProgUpdate) {
          throw new Error(`Error al actualizar programa: ${errProgUpdate.message}`);
        }

        setLogs((prev) => [
          ...prev,
          `> Liquidando tickets en apuestas_win y abonando premios a billeteras...`,
        ]);

        const { data: resPremios, error: errPremios } = await supabase.rpc(
          "procesar_premios_win",
          {
            p_idhip: cleanHip,
            p_fecha: fecha,
            p_carrera: numCarrera,
            p_cabgan: g1,
            p_divgan: finalWin,
          }
        );

        if (errPremios) {
          setLogs((prev) => [
            ...prev,
            `⚠️ Advertencia liquidando tickets: ${errPremios.message}`,
          ]);
        } else {
          const info = resPremios as { tickets_ganadores: number; total_abonado: number };
          setLogs((prev) => [
            ...prev,
            `> ✅ Tickets ganadores procesados: ${info?.tickets_ganadores ?? 0}`,
            `> 💰 Total abonado en saldos: Bs. ${(info?.total_abonado ?? 0).toFixed(2)}`,
          ]);
        }
      }

      // Sincronizar detprog: bloquear caballos y registrar dividendo del ganador
      try {
        await supabase
          .from("detprog")
          .update({ bloquea_ok: true })
          .eq("idhip", cleanHip)
          .eq("fecha", fecha)
          .eq("carrera", numCarrera);

        await supabase
          .from("detprog")
          .update({ divgan: 0 })
          .eq("idhip", cleanHip)
          .eq("fecha", fecha)
          .eq("carrera", numCarrera);

        await supabase
          .from("detprog")
          .update({ divgan: finalWin })
          .eq("idhip", cleanHip)
          .eq("fecha", fecha)
          .eq("carrera", numCarrera)
          .eq("nroejem", g1);
      } catch (errDet) {
        console.warn("Nota: No se pudo actualizar detprog:", errDet);
      }

      setLogs((prev) => [...prev, `> ✨ Proceso completado exitosamente.`]);

      return {
        carrera: numCarrera,
        ganador: g1,
        dividendo: finalWin,
        esReversion: isReversion,
      };
    },
    onSuccess: (data) => {
      const msg = data.esReversion
        ? `¡Carrera ${data.carrera}ª REVERTIDA y CORREGIDA! Ganador: #${data.ganador}`
        : `¡Carrera ${data.carrera}ª liquidada! Ganador: #${data.ganador} (Bs. ${data.dividendo})`;

      toast.success(msg);

      qc.invalidateQueries({ queryKey: ["admin-carreras-res", selectedHip, fecha] });
      qc.invalidateQueries({ queryKey: ["admin-carraballos-res", selectedHip, fecha, selectedCarrera] });
      qc.invalidateQueries({ queryKey: ["admin-carreras-panel"] });
      qc.invalidateQueries({ queryKey: ["carreras"] });
      qc.invalidateQueries({ queryKey: ["apuestas-carreras-win"] });
      qc.invalidateQueries({ queryKey: ["user-profile-balance"] });
    },
    onError: (err: any) => {
      setLogs((prev) => [...prev, `❌ ERROR: ${err.message || JSON.stringify(err)}`]);
      toast.error(err.message || "Error al procesar los resultados");
    },
  });

  if (authLoading) {
    return (
      <div className="min-h-screen bg-black text-[#00ff66] flex items-center justify-center font-mono">
        <div className="flex items-center gap-2">
          <RefreshCw className="w-5 h-5 animate-spin" /> Cargando sistema de resultados...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-slate-100 pb-28 select-none">
      <style>{`
        :root {
          --neon-green: #00ff66;
          --neon-glow: rgba(0, 255, 102, 0.35);
          --neon-border: rgba(0, 255, 102, 0.45);
        }
        .bg-neon-card {
          background: #080c09;
          border: 1px solid var(--neon-border);
          box-shadow: 0 0 15px rgba(0, 255, 102, 0.1);
        }
        .neon-glow-btn {
          background: #00ff66;
          color: #000000;
          font-weight: 900;
          box-shadow: 0 0 20px rgba(0, 255, 102, 0.5);
          transition: all 0.2s ease;
        }
        .neon-glow-btn:hover:not(:disabled) {
          background: #22c55e;
          box-shadow: 0 0 28px rgba(0, 255, 102, 0.7);
          transform: translateY(-1px);
        }
        .neon-input {
          background: #030504 !important;
          border: 1px solid var(--neon-border) !important;
          color: #00ff66 !important;
        }
        .neon-input:focus {
          border-color: #00ff66 !important;
          box-shadow: 0 0 10px rgba(0, 255, 102, 0.5) !important;
        }
        @media (max-width: 640px) {
          .neon-input {
            font-size: 16px !important;
          }
        }
      `}</style>

      {/* HEADER SUPERIOR CON BOTÓN VOLVER A CARRERAS */}
      <header className="sticky top-0 z-40 bg-black/95 backdrop-blur-md border-b border-emerald-500/30 px-3 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/carreras" })}
            className="h-9 px-3 text-xs font-bold bg-black text-[#00ff66] border border-[#00ff66] hover:bg-emerald-950/60 hover:text-white shadow-[0_0_12px_rgba(0,255,102,0.25)] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4 text-[#00ff66]" />
            VOLVER A CARRERAS
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate({ to: "/panel" })}
              className="h-8 px-2.5 text-[11px] font-semibold bg-zinc-950 text-slate-300 border-zinc-800 hover:text-white hover:border-emerald-500/40"
            >
              <LayoutDashboard className="w-3.5 h-3.5 mr-1 text-emerald-400" />
              PANEL
            </Button>
            <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono font-bold text-[#00ff66] uppercase bg-emerald-950/40 px-2.5 py-1 rounded border border-emerald-500/40">
              <Zap className="w-3.5 h-3.5 text-[#00ff66]" /> RESULTADOS WIN
            </div>
          </div>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL ADAPTADO A PANTALLA COMPLETA */}
      <main className="max-w-4xl mx-auto px-3 sm:px-4 pt-3 space-y-3.5">
        
        {/* TÍTULO Y BADGE EN MÓVIL */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#00ff66] drop-shadow-[0_0_8px_rgba(0,255,102,0.6)]" />
            <h1 className="text-base sm:text-xl font-black uppercase tracking-wider text-white">
              Carga y Liquidación <span className="text-[#00ff66]">Win</span>
            </h1>
          </div>
          <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-500/40 px-2 py-0.5 rounded uppercase">
            Sistema Oficial
          </span>
        </div>

        {/* PARTE 1: SELECTORES RÁPIDOS EN PANTALLA COMPLETA */}
        <div className="bg-neon-card rounded-xl p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#00ff66] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" /> 1. Parámetros de Carrera
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setFecha(todayISO())}
              className="h-6 px-2 text-[10px] font-mono font-bold text-[#00ff66] hover:bg-emerald-950/60 border border-emerald-500/30"
            >
              HOY CARACAS
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Fecha */}
            <div>
              <Label className="text-[11px] uppercase font-bold text-slate-400 mb-1 block">
                Fecha de Reunión
              </Label>
              <Input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="neon-input h-10 text-xs sm:text-sm font-mono"
              />
            </div>

            {/* Hipódromo */}
            <div>
              <Label className="text-[11px] uppercase font-bold text-slate-400 mb-1 block">
                Hipódromo
              </Label>
              <select
                value={selectedHip}
                onChange={(e) => setSelectedHip(e.target.value)}
                className="neon-input h-10 w-full rounded-md px-3 text-xs sm:text-sm font-semibold uppercase focus:outline-none"
              >
                <option value="" className="bg-zinc-950 text-slate-400">
                  {loadingHip
                    ? "Cargando hipódromos…"
                    : hipodromos.length
                    ? "-- SELECCIONA HIPÓDROMO --"
                    : "SIN CARRERAS HOY"}
                </option>
                {hipodromos.map((h) => (
                  <option key={h.idhip} value={h.idhip} className="bg-zinc-950 text-[#00ff66]">
                    {h.nomhip.trim()} ({h.idhip})
                  </option>
                ))}
              </select>
            </div>

            {/* Carrera */}
            <div>
              <Label className="text-[11px] uppercase font-bold text-slate-400 mb-1 block">
                Número de Carrera
              </Label>
              <select
                value={selectedCarrera}
                disabled={!selectedHip}
                onChange={(e) => setSelectedCarrera(e.target.value)}
                className="neon-input h-10 w-full rounded-md px-3 text-xs sm:text-sm font-semibold uppercase focus:outline-none disabled:opacity-40"
              >
                <option value="" className="bg-zinc-950 text-slate-400">
                  {loadingCarreras
                    ? "Cargando carreras…"
                    : !carreras.length
                    ? "Sin carreras disponibles"
                    : "-- SELECCIONA CARRERA --"}
                </option>
                {carreras.map((c) => (
                  <option key={c.idprog} value={c.carrera} className="bg-zinc-950 text-white">
                    {c.carrera}ª Carrera {c.hora ? `(${c.hora})` : ""} {c.conf_ok ? "✓ [CONFIRMADA]" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Estado de la carrera seleccionada */}
          {carreraActual && (
            <div className="pt-2 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 uppercase text-[11px]">Estatus:</span>
                {carreraActual.conf_ok ? (
                  <span className="bg-emerald-950/80 text-[#00ff66] border border-[#00ff66] px-2 py-0.5 rounded font-bold text-[11px] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#00ff66]" /> CONFIRMADA / PAGADA
                  </span>
                ) : carreraActual.bloquea_ok ? (
                  <span className="bg-amber-950/80 text-amber-300 border border-amber-500/50 px-2 py-0.5 rounded font-bold text-[11px] flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" /> BLOQUEADA (Sin ganador)
                  </span>
                ) : (
                  <span className="bg-blue-950/80 text-blue-300 border border-blue-500/50 px-2 py-0.5 rounded font-bold text-[11px] flex items-center gap-1">
                    <Unlock className="w-3.5 h-3.5" /> ABIERTA (En juego)
                  </span>
                )}
              </div>

              {carreraActual.conf_ok && (
                <div className="text-[11px] text-slate-300">
                  Ganador Registrado: <span className="font-bold text-[#00ff66]">#{carreraActual.cabgan}</span> (Bs. {carreraActual.divgan})
                </div>
              )}
            </div>
          )}
        </div>

        {/* PARTE 2: PIZARRA DEL GANADOR Y EJEMPLARES */}
        {selectedCarrera && (
          <div className="bg-neon-card rounded-xl p-3 sm:p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#00ff66] flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-[#00ff66]" /> 2. Pizarra del Ganador (1° Lugar)
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                Carrera {selectedCarrera}ª
              </span>
            </div>

            {/* Selector interactivo de ejemplares en chips táctiles móviles */}
            {ejemplares.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-[10px] uppercase font-bold text-slate-400 block">
                  Toque un ejemplar de la carrera para seleccionarlo:
                </Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-1.5 max-h-48 overflow-y-auto p-1 bg-black/60 rounded-lg border border-emerald-500/20">
                  {ejemplares.map((e) => {
                    const isSelected = pGanador === String(e.nroejem).trim();
                    const isRet = !!e.ret_ok;

                    return (
                      <button
                        key={e.nroejem}
                        type="button"
                        disabled={isRet}
                        onClick={() => setPGanador(String(e.nroejem).trim())}
                        className={`p-2 rounded-md border text-left flex items-center gap-2 transition-all ${
                          isRet
                            ? "bg-zinc-900/60 border-zinc-800 text-zinc-500 line-through cursor-not-allowed opacity-60"
                            : isSelected
                            ? "bg-[#00ff66] text-black border-[#00ff66] font-black shadow-[0_0_12px_rgba(0,255,102,0.6)]"
                            : "bg-zinc-950 text-slate-200 border-zinc-800 hover:border-emerald-500/60 hover:text-[#00ff66]"
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded flex items-center justify-center font-mono font-bold text-xs ${
                            isSelected
                              ? "bg-black text-[#00ff66]"
                              : isRet
                              ? "bg-zinc-800 text-zinc-600"
                              : "bg-emerald-950 text-[#00ff66] border border-emerald-500/40"
                          }`}
                        >
                          {e.nroejem}
                        </span>
                        <div className="truncate text-[11px] font-semibold leading-tight flex-1">
                          {e.nombreeje}
                          {isRet && <span className="block text-[9px] text-rose-400 uppercase">RET</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Inputs de Ganador y Dividendo */}
            <div className="grid grid-cols-12 gap-2.5 bg-black/80 p-3 rounded-lg border border-emerald-500/30">
              <div className="col-span-5 sm:col-span-4 space-y-1">
                <Label className="text-[10px] sm:text-xs font-bold uppercase text-[#00ff66]">
                  N° Ganador
                </Label>
                <Input
                  type="text"
                  maxLength={3}
                  placeholder="Ej: 4"
                  value={pGanador}
                  onChange={(e) => setPGanador(e.target.value)}
                  className="neon-input h-12 text-center font-mono font-black text-xl text-[#00ff66]"
                />
              </div>

              <div className="col-span-7 sm:col-span-8 space-y-1">
                <Label className="text-[10px] sm:text-xs font-bold uppercase text-emerald-400">
                  Dividendo Oficial INH (Bs.)
                </Label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={divWin1}
                  onChange={(e) => setDivWin1(e.target.value)}
                  className="neon-input h-12 text-right font-mono font-bold text-xl text-[#00ff66]"
                />
              </div>
            </div>

            {/* Advertencia o modo si ya estaba confirmada */}
            {carreraActual?.conf_ok && (
              <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-500/50 text-rose-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block uppercase tracking-wide text-rose-300">
                    Modo Reversión y Corrección Activo:
                  </span>
                  Esta carrera ya fue pagada. Al pulsar el botón se descontará el saldo a los ganadores anteriores y se abonará inmediatamente al nuevo ejemplar.
                </div>
              </div>
            )}

            {/* BOTÓN PRINCIPAL DE ACCIÓN */}
            <Button
              size="lg"
              onClick={() => mutationProcesar.mutate()}
              disabled={mutationProcesar.isPending || !selectedCarrera || !pGanador}
              className={`w-full h-13 sm:h-14 font-black text-sm sm:text-base uppercase tracking-wider transition-all ${
                carreraActual?.conf_ok
                  ? "bg-rose-600 hover:bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.4)]"
                  : "neon-glow-btn"
              }`}
            >
              {mutationProcesar.isPending ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2 animate-spin" />
                  {carreraActual?.conf_ok ? "REVIRTIENDO Y CORRIGIENDO..." : "LIQUIDANDO PREMIOS..."}
                </>
              ) : carreraActual?.conf_ok ? (
                <>
                  <RefreshCw className="w-5 h-5 mr-2" />
                  CORREGIR Y REVERTIR PREMIOS
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-5 h-5 mr-2 text-black" />
                  CONFIRMAR RESULTADO Y PAGAR PREMIOS
                </>
              )}
            </Button>
          </div>
        )}

        {/* AUDITORÍA / CONSOLA DE LOGS EN VIVO */}
        {showLogs && (
          <div className="bg-black rounded-xl border border-emerald-500/50 p-3 space-y-2 shadow-[0_0_15px_rgba(0,255,102,0.15)]">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#00ff66] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#00ff66]" /> Auditoría de Liquidación en Tiempo Real
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setLogs([])}
                className="h-5 px-1.5 text-[9px] text-zinc-400 hover:text-white"
              >
                LIMPIAR
              </Button>
            </div>
            <div className="font-mono text-xs bg-black text-[#00ff66] p-2.5 rounded max-h-40 overflow-y-auto space-y-1 border border-zinc-900">
              {logs.map((log, index) => (
                <div key={index} className="leading-relaxed">
                  {log}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* BARRA INFERIOR FIJA MÓVIL */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 bg-black/95 border-t border-emerald-500/40 p-2.5 backdrop-blur-md">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/carreras" })}
            className="h-10 px-4 text-xs font-bold bg-black text-[#00ff66] border border-[#00ff66] hover:bg-emerald-950/60 hover:text-white shadow-[0_0_10px_rgba(0,255,102,0.3)] shrink-0"
          >
            <ArrowLeft className="w-4 h-4 mr-1 text-[#00ff66]" />
            VOLVER A CARRERAS
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/panel" })}
            className="h-10 px-3 text-xs font-semibold bg-zinc-950 text-slate-300 border-zinc-800 hover:text-[#00ff66] hover:border-emerald-500/40 shrink-0"
          >
            PANEL
          </Button>

          {selectedCarrera && (
            <Button
              type="button"
              disabled={mutationProcesar.isPending || !pGanador}
              onClick={() => mutationProcesar.mutate()}
              className="h-10 px-4 text-xs font-black uppercase bg-[#00ff66] text-black hover:bg-emerald-400 shadow-[0_0_15px_rgba(0,255,102,0.4)] shrink-0"
            >
              {mutationProcesar.isPending ? "PROCESANDO…" : "PAGAR WIN"}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}
