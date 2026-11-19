/* eslint-disable */
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import React, { useState, useEffect, useMemo, ChangeEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { 
  Calculator, 
  Trophy, 
  ArrowLeft, 
  RotateCcw, 
  RefreshCw, 
  Shield, 
  Landmark, 
  User, 
  AlertCircle, 
  Layers, 
  DollarSign, 
  CheckCircle2,
  Sparkles
} from "lucide-react";
// ==========================================
// INTERFACES Y MODELOS DE BASE DE DATOS
// ==========================================
export interface ReglaDividendo {
  id_div?: string | number;
  idhip?: string;
  IdHip?: string;
  id_hipodromo?: string;
  idage?: string;
  desde?: number | string;
  Desde?: number | string;
  hasta?: number | string;
  Hasta?: number | string;
  fijo?: number | string;
  Fijo?: number | string;
  adicional?: number | string;
  Adicional?: number | string;
  divfijo?: number | string;
  DivFijo?: number | string;
  desdep?: number | string;
  DesdeP?: number | string;
  hastap?: number | string;
  HastaP?: number | string;
  fijop?: number | string;
  FijoP?: number | string;
  adicionalp?: number | string;
  AdicionalP?: number | string;
  divfijop?: number | string;
  DivFijoP?: number | string;
}
export interface HipodromoDB {
  idhip: string;
  nomhip: string;
  tipo?: number;
  cos_bol?: number;
  divmax?: number;
  empate?: number;
  activo_ok?: boolean;
}
export interface HipodromoOpcion {
  id: string;
  nombre: string;
  tipo: number;
  cosbol: number;
  divmax: number;
}
interface CalculadoraProps {
  agencyID?: string | number;
}
// ==========================================
// CONFIGURACIÓN DE RUTA TANSTACK
// ==========================================
export const Route = createFileRoute("/_authenticated/calculadora")({
  head: () => ({
    meta: [
      { title: "Calculadora de Dividendos — Race Day Pro" },
      { name: "description", content: "Cálculo en tiempo real de dividendos según reglas de resultados y pizarra de bases." },
    ],
  }),
  component: CalculadoraPage,
});
export function CalculadoraPage({ agencyID = "N/A" }: CalculadoraProps) {
  const authState = useAuth();
  const user = authState?.user ?? null;
  const isAdmin = Boolean(authState?.isAdmin);
  const navigate = useNavigate();
  const qc = useQueryClient();
  // Estados de navegación y pestañas
  const [activeTab, setActiveTab] = useState<"calculadora" | "resultados">("calculadora");
  // Campos del formulario
  const [idHip, setIdHip] = useState<string>("");
  const [tipoJugada, setTipoJugada] = useState<"win" | "place">("win");
  const [apuesta, setApuesta] = useState<string>("100.00");
  const [divOficial, setDivOficial] = useState<string>("");
  // Estados del cálculo
  const [resTotal, setResTotal] = useState<string>("0.00");
  const [infoRegla, setInfoRegla] = useState<string>("ESPERANDO DATOS...");
  const [mostrarTope, setMostrarTope] = useState<boolean>(false);
  const [detalleCalculo, setDetalleCalculo] = useState<{
    unitarioCalculado: number;
    boletos: number;
    topeUnitario: number;
    reglaNombre: string;
  } | null>(null);
  // Formateadores numéricos
  const fmat = useMemo(() => new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), []);
  const fmatUSD = useMemo(() => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), []);
  // ==========================================
  // DETECCIÓN DE ROL Y RETORNO DINÁMICO
  // ==========================================
  const { data: userRole } = useQuery({
    queryKey: ["user-role-nav", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      try {
        const { data: roleRow, error: roleErr } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .maybeSingle();
        if (!roleErr && roleRow?.role) return String(roleRow.role).toLowerCase();
        const { data: profRow, error: profErr } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle();
        if (!profErr && profRow && (profRow as any).role) return String((profRow as any).role).toLowerCase();
      } catch (err) {
        console.error("Error obteniendo rol de usuario:", err);
      }
      return null;
    },
    enabled: Boolean(user?.id),
  });
  const role = String(
    userRole ||
    (user as any)?.role ||
    (authState as any)?.role ||
    (isAdmin ? "admin" : "jugador")
  ).toLowerCase();
  const getNavBack = () => {
    if (role === "admin" || role === "superadmin") {
      return { to: "/carreras", label: "VOLVER A CARRERAS", icon: Shield, badge: "ADMIN" };
    }
    if (role === "banquero") {
      return { to: "/banquero", label: "VOLVER A BANQUERO", icon: Landmark, badge: "BANQUERO" };
    }
    return { to: "/pizarra", label: "VOLVER A PIZARRA", icon: User, badge: "JUGADOR" };
  };
  const navBack = getNavBack();
  const NavIcon = navBack.icon;
  // ==========================================
  // CONSULTAS A SUPABASE (HIPÓDROMOS Y DIVIDENDOS)
  // ==========================================
  const { data: hipodromos = [], isLoading: loadingHipos, refetch: refetchHipos } = useQuery({
    queryKey: ["calculadora-hipodromos"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("hipodromos")
          .select("idhip, nomhip, tipo, cos_bol, divmax, empate, activo_ok")
          .order("nomhip");
        if (error) {
          console.error("Error consultando hipodromos:", error);
          return [];
        }
        return (data || []) as HipodromoDB[];
      } catch (err) {
        console.error("Excepción consultando hipodromos:", err);
        return [];
      }
    },
  });
  const { data: reglasConfiguradas = [], isLoading: loadingReglas, refetch: refetchReglas } = useQuery({
    queryKey: ["calculadora-reglas-dividendos"],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from("dividendos")
          .select("*")
          .order("desde", { ascending: true });
        if (error) {
          console.error("Error consultando tabla dividendos:", error);
          return [];
        }
        return (data || []) as ReglaDividendo[];
      } catch (err) {
        console.error("Excepción consultando tabla dividendos:", err);
        return [];
      }
    },
  });
  // Lista normalizada de opciones de hipódromos
  const listaHipodromosOpts: HipodromoOpcion[] = useMemo(() => {
    if (!Array.isArray(hipodromos) || hipodromos.length === 0) return [];
    return hipodromos.map((h) => {
      const cosParsed = parseFloat(String(h?.cos_bol ?? ""));
      const divParsed = parseFloat(String(h?.divmax ?? ""));
      const tipoParsed = parseInt(String(h?.tipo ?? 0), 10);
      return {
        id: String(h?.idhip || "").toLowerCase().trim(),
        nombre: String(h?.nomhip || h?.idhip || "HIPÓDROMO"),
        tipo: Number.isNaN(tipoParsed) ? 0 : tipoParsed,
        cosbol: Number.isNaN(cosParsed) || cosParsed <= 0 ? 20.0 : cosParsed,
        divmax: Number.isNaN(divParsed) || divParsed <= 0 ? 140.0 : divParsed,
      };
    }).filter((h) => Boolean(h.id));
  }, [hipodromos]);
  // Selección automática del primer hipódromo si no hay ninguno seleccionado
  useEffect(() => {
    if (!idHip && listaHipodromosOpts.length > 0) {
      setIdHip(listaHipodromosOpts[0].id);
    }
  }, [listaHipodromosOpts, idHip]);
  // Hipódromo activo seleccionado
  const hipoSeleccionadoObj = useMemo(() => {
    if (!idHip) return null;
    return listaHipodromosOpts.find((h) => h.id === idHip.toLowerCase().trim()) || null;
  }, [listaHipodromosOpts, idHip]);
  // ==========================================
  // MOTOR DE CÁLCULO ESTRICTO (REGLAS DE RESULTADOS.TSX)
  // ==========================================
  useEffect(() => {
    const valApuesta = parseFloat(apuesta) || 0;
    const valDivOficial = parseFloat(divOficial) || 0;
    if (!valApuesta || !valDivOficial || !idHip || !hipoSeleccionadoObj) {
      setResTotal("0.00");
      setInfoRegla("ESPERANDO DATOS...");
      setMostrarTope(false);
      setDetalleCalculo(null);
      return;
    }
    const tipoHipodromo = hipoSeleccionadoObj.tipo;
    const esTipo1 = tipoHipodromo === 1;
    const COSTO_BOLETO_BASE = esTipo1 
      ? 2.0 
      : (hipoSeleccionadoObj.cosbol > 0 ? hipoSeleccionadoObj.cosbol : 20.0);
    const MAX_DIV_HIPODROMO = hipoSeleccionadoObj.divmax > 0 ? hipoSeleccionadoObj.divmax : 140.0;
    // Filtrar reglas de la tabla dividendos para este hipódromo
    const reglasHipo = (Array.isArray(reglasConfiguradas) ? reglasConfiguradas : []).filter((reg) => {
      const regId = String(reg?.idhip || reg?.IdHip || reg?.id_hipodromo || "").toLowerCase().trim();
      return regId === idHip.toLowerCase().trim();
    });
    const totalBoletos = valApuesta / COSTO_BOLETO_BASE;
    const divPorBoletoUnitario = valDivOficial;
    // Tope general configurado en hipódromo o primera regla (divfijo)
    let divFijoMax = MAX_DIV_HIPODROMO;
    if (reglasHipo.length > 0) {
      const first = reglasHipo[0];
      const tf = tipoJugada === "win" 
        ? (first?.divfijo ?? first?.DivFijo) 
        : (first?.divfijop ?? first?.DivFijoP);
      if (tf !== undefined && tf !== null && parseFloat(String(tf)) > 0) {
        divFijoMax = parseFloat(String(tf));
      }
    }
    const TOPE_ABSOLUTO = divFijoMax;
    // Evaluación del dividendo según rangos de la tabla dividendos
    let calculadaUnitario = divPorBoletoUnitario;
    let encajaEnRango = false;
    let nroRangoDetectado = 0;
    let reglaNombre = "SIN RANGO DIRECTO";
    if (reglasHipo && reglasHipo.length > 0) {
      for (let i = 0; i < reglasHipo.length; i++) {
        const r = reglasHipo[i];
        let desde = 0;
        let hasta = 999999;
        let fijo = 0;
        let divfijo = 0;
        let adicional = 0;
        if (tipoJugada === "win") {
          desde = parseFloat(String(r?.desde ?? r?.Desde ?? 0)) || 0;
          hasta = parseFloat(String(r?.hasta ?? r?.Hasta ?? 999999)) || 999999;
          fijo = parseFloat(String(r?.fijo ?? r?.Fijo ?? 0)) || 0;
          divfijo = parseFloat(String(r?.divfijo ?? r?.DivFijo ?? 0)) || 0;
          adicional = parseFloat(String(r?.adicional ?? r?.Adicional ?? 0)) || 0;
        } else {
          desde = parseFloat(String(r?.desdep ?? r?.DesdeP ?? 0)) || 0;
          hasta = parseFloat(String(r?.hastap ?? r?.HastaP ?? 999999)) || 999999;
          fijo = parseFloat(String(r?.fijop ?? r?.FijoP ?? 0)) || 0;
          divfijo = parseFloat(String(r?.divfijop ?? r?.DivFijoP ?? 0)) || 0;
          adicional = parseFloat(String(r?.adicionalp ?? r?.AdicionalP ?? 0)) || 0;
        }
        if (divPorBoletoUnitario >= desde && divPorBoletoUnitario <= hasta) {
          encajaEnRango = true;
          nroRangoDetectado = i + 1;
          if (fijo > 0 && adicional > 0) {
            calculadaUnitario = fijo + adicional;
            reglaNombre = `RANGO ${nroRangoDetectado}: FIJO Bs. ${fmat.format(fijo)} + ADIC. Bs. ${fmat.format(adicional)}`;
          } else if (fijo > 0) {
            calculadaUnitario = fijo;
            reglaNombre = `RANGO ${nroRangoDetectado}: MONTO FIJO Bs. ${fmat.format(fijo)}`;
          } else if (divfijo > 0) {
            calculadaUnitario = divfijo;
            reglaNombre = `RANGO ${nroRangoDetectado}: DIV. FIJO Bs. ${fmat.format(divfijo)}`;
          } else if (adicional > 0) {
            calculadaUnitario = divPorBoletoUnitario + adicional;
            reglaNombre = `RANGO ${nroRangoDetectado}: OFICIAL Bs. ${fmat.format(divPorBoletoUnitario)} + ADIC. Bs. ${fmat.format(adicional)}`;
          } else {
            calculadaUnitario = divPorBoletoUnitario;
            reglaNombre = `RANGO ${nroRangoDetectado}: PAGO PROPORCIONAL DIRECTO`;
          }
          break;
        }
      }
    }
    // Si no encaja en rango: se aplica el tope divmax
    if (!encajaEnRango && reglasHipo.length > 0) {
      calculadaUnitario = TOPE_ABSOLUTO;
      reglaNombre = `FUERA DE RANGOS -> APLICADO TOPE MÁXIMO`;
    }
    let topeAlerta = false;
    // Si la cuota unitaria supera el tope del hipódromo
    if (calculadaUnitario > TOPE_ABSOLUTO) {
      calculadaUnitario = TOPE_ABSOLUTO;
      reglaNombre += ` [TOPE MÁXIMO UNITARIO BS. ${fmat.format(TOPE_ABSOLUTO)}]`;
      topeAlerta = true;
    }
    // Cálculo del Total según Tipo de Hipódromo
    let montoTotalFinal = 0;
    let infoText = "";
    if (tipoHipodromo === 1) {
      const dividendoAPagar = calculadaUnitario;
      montoTotalFinal = (valApuesta / 2.0) * dividendoAPagar;
      infoText = `TIPO 1 (${hipoSeleccionadoObj.nombre}): (${fmat.format(valApuesta)} ÷ 2.00) × ${fmat.format(dividendoAPagar)} = Bs. ${fmat.format(montoTotalFinal)}`;
    } else {
      montoTotalFinal = calculadaUnitario * totalBoletos;
      infoText = `${reglaNombre} | ${fmat.format(totalBoletos)} BOLETOS (${fmat.format(valApuesta)} ÷ ${fmat.format(COSTO_BOLETO_BASE)}) × Bs. ${fmat.format(calculadaUnitario)}`;
    }
    // Ajuste y verificación de tope si aplica al total en Tipo 0
    if (tipoHipodromo === 0) {
      const TOPE_TOTAL_MONTO = TOPE_ABSOLUTO * totalBoletos;
      if (montoTotalFinal > TOPE_TOTAL_MONTO) {
        montoTotalFinal = TOPE_TOTAL_MONTO;
        topeAlerta = true;
      }
    }
    if (calculadaUnitario >= TOPE_ABSOLUTO || topeAlerta) {
      topeAlerta = true;
      infoText += ` • TOPE ALCANZADO`;
    }
    setResTotal(fmat.format(montoTotalFinal));
    setInfoRegla(infoText.toUpperCase());
    setMostrarTope(topeAlerta);
    setDetalleCalculo({
      unitarioCalculado: calculadaUnitario,
      boletos: totalBoletos,
      topeUnitario: TOPE_ABSOLUTO,
      reglaNombre,
    });
  }, [apuesta, divOficial, idHip, tipoJugada, hipoSeleccionadoObj, reglasConfiguradas, fmat]);
  // Manejador de limpieza
  const limpiarFormulario = () => {
    setDivOficial("");
    setApuesta("100.00");
  };
  // Filtrado de filas para la pestaña Pizarra Bases
  const reglasFiltradasPizarra = useMemo(() => {
    const lista = Array.isArray(reglasConfiguradas) ? reglasConfiguradas : [];
    if (!idHip) return lista;
    return lista.filter((r) => {
      const regId = String(r?.idhip || r?.IdHip || r?.id_hipodromo || "").toLowerCase().trim();
      return regId === idHip.toLowerCase().trim();
    });
  }, [reglasConfiguradas, idHip]);
  return (
    <div className="min-h-screen bg-black text-[#f5f5f5] font-sans selection:bg-amber-500/20 selection:text-amber-400 pb-16">
      
      {/* ================= BARRA SUPERIOR CON RETORNO POR ROL Y BOTÓN VOLVER A APUESTAS ================= */}
      <header className="sticky top-0 z-30 border-b border-amber-500/30 bg-black/95 backdrop-blur-md px-3 py-3.5 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          
          <div className="flex items-center gap-2 flex-wrap">
            {/* Botón de retorno por rol */}
            <Link
              to={navBack.to}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-black rounded-xl border-2 border-amber-500/60 bg-[#0a0603] text-amber-400 hover:bg-amber-950/40 hover:border-amber-400 active:scale-95 transition-all shadow-[0_0_15px_rgba(245,158,11,0.2)]"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm tracking-wide">{navBack.label}</span>
              <span className="ml-1 text-[11px] px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono font-bold tracking-wider">
                {navBack.badge}
              </span>
            </Link>

            {/* NUEVO BOTÓN VOLVER A APUESTAS */}
            <Link
              to="/apuestas-hipicas"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-black rounded-xl border-2 border-emerald-500/60 bg-emerald-950/40 text-emerald-400 hover:bg-emerald-900/60 hover:border-emerald-400 active:scale-95 transition-all shadow-[0_0_15px_rgba(16,185,129,0.2)]"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm tracking-wide">VOLVER A APUESTAS</span>
            </Link>
          </div>

          {/* Título y badge de agencia */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 text-xs sm:text-sm font-black uppercase">
              <Calculator className="h-4 w-4" />
              <span>CUÁNTO PAGA (CALCULADORA)</span>
            </div>
            {agencyID && agencyID !== "N/A" && (
              <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-xl bg-zinc-900 text-amber-400 border border-amber-500/30">
                AGENCIA: {agencyID}
              </span>
            )}
          </div>
        </div>
      </header>
      {/* ================= CONTENEDOR PRINCIPAL ================= */}
      <main className="max-w-4xl mx-auto px-3 sm:px-6 pt-5 space-y-5">
        
        {/* EXPLICACIÓN GRANDE PARA LOS ABUELITOS */}
        <div className="rounded-2xl border-2 border-amber-500/50 bg-[#0a0603] p-4 text-center shadow-[0_0_20px_rgba(245,158,11,0.15)]">
          <p className="text-sm sm:text-base font-black text-amber-300 uppercase tracking-wide">
            👴 ¡Atención maestro! Ingrese el dividendo oficial de la revista y el monto para ver el pago exacto al instante.
          </p>
        </div>

        {/* NAVEGACIÓN POR PESTAÑAS */}
        <div className="grid grid-cols-2 gap-3 p-2 rounded-2xl bg-[#0a0603] border-2 border-amber-500/40 shadow-[0_0_20px_rgba(0,0,0,0.9)]">
          <button
            type="button"
            onClick={() => setActiveTab("calculadora")}
            className={`flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl text-sm sm:text-base font-black transition-all ${
              activeTab === "calculadora"
                ? "bg-amber-500 text-black shadow-[0_0_25px_rgba(245,158,11,0.6)] scale-[1.01]"
                : "text-zinc-400 hover:text-white hover:bg-zinc-900"
            }`}
          >
            <Calculator className="h-5 w-5" />
            <span>💰 PAGOS Y CÁLCULO</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("resultados")}
            className={`flex items-center justify-center gap-2 py-3.5 px-3 rounded-xl text-sm sm:text-base font-black transition-all ${
              activeTab === "resultados"
                ? "bg-amber-500 text-black shadow-[0_0_25px_rgba(245,158,11,0.6)] scale-[1.01]"
                : "text-zinc-400 hover:text-white hover:bg-zinc-900"
            }`}
          >
            <Trophy className="h-5 w-5" />
            <span>📋 PIZARRA DE BASES</span>
          </button>
        </div>
        {/* ================= CONTENIDO: PESTAÑA PAGOS ================= */}
        {activeTab === "calculadora" && (
          <div className="space-y-5">
            
            {/* Tarjeta de Formulario Principal */}
            <div className="rounded-3xl bg-[#0a0603] border-2 border-amber-500/60 p-5 sm:p-8 shadow-[0_4px_35px_rgba(0,0,0,0.95)] space-y-6">
              
              {/* Selector de Hipódromo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs sm:text-sm font-mono font-black tracking-wider uppercase text-amber-400 flex items-center gap-2">
                    <Layers className="h-4 w-4 text-amber-400" />
                    <span>1. SELECCIONE EL HIPÓDROMO OFICIAL</span>
                  </label>
                  {hipoSeleccionadoObj && (
                    <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/10 px-2.5 py-1 rounded-lg border border-amber-500/30">
                      COSTO: Bs. {fmat.format(hipoSeleccionadoObj.cosbol)} • MÁX: {fmat.format(hipoSeleccionadoObj.divmax)}
                    </span>
                  )}
                </div>
                <select
                  id="calc_idhip"
                  value={idHip}
                  onChange={(e: ChangeEvent<HTMLSelectElement>) => setIdHip(e.target.value)}
                  className="w-full h-15 bg-black text-amber-300 font-black text-base sm:text-lg rounded-2xl border-2 border-amber-500/60 px-4 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 transition-all cursor-pointer shadow-md"
                >
                  <option value="">-- SELECCIONE HIPÓDROMO --</option>
                  {listaHipodromosOpts.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.nombre.toUpperCase()} {h.tipo === 1 ? "🌎 [TIPO 1]" : "🇻🇪 [NACIONAL]"}
                    </option>
                  ))}
                </select>
              </div>
              {/* Fila: Tipo de Jugada y Monto del Ticket */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                
                {/* Tipo de Jugada */}
                <div className="space-y-2">
                  <label className="text-xs sm:text-sm font-mono font-black tracking-wider uppercase text-amber-400 block">
                    2. TIPO DE JUGADA
                  </label>
                  <div className="grid grid-cols-2 gap-2 bg-black p-1.5 rounded-2xl border-2 border-amber-500/40">
                    <button
                      type="button"
                      onClick={() => setTipoJugada("win")}
                      className={`h-12 rounded-xl text-xs sm:text-sm font-black transition-all ${
                        tipoJugada === "win"
                          ? "bg-amber-400 text-black shadow-[0_0_15px_rgba(245,158,11,0.6)]"
                          : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      🏆 WIN (GANADOR)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTipoJugada("place")}
                      className={`h-12 rounded-xl text-xs sm:text-sm font-black transition-all ${
                        tipoJugada === "place"
                          ? "bg-amber-400 text-black shadow-[0_0_15px_rgba(245,158,11,0.6)]"
                          : "text-zinc-300 hover:text-white"
                      }`}
                    >
                      🥈 PLACE (SEGUNDO)
                    </button>
                  </div>
                </div>
                {/* Monto Ticket en Bs. */}
                <div className="space-y-2">
                  <label className="text-xs sm:text-sm font-mono font-black tracking-wider uppercase text-amber-400 block">
                    3. MONTO JUGADO (BS.)
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      id="calc_apuesta"
                      inputMode="decimal"
                      step="any"
                      placeholder="100.00"
                      value={apuesta}
                      onChange={(e) => setApuesta(e.target.value)}
                      className="w-full h-15 bg-black text-amber-300 font-mono font-black text-lg sm:text-xl rounded-2xl border-2 border-amber-500/60 pl-4 pr-14 focus:outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-400/20 transition-all shadow-md"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-mono font-black text-amber-400">
                      Bs.
                    </span>
                  </div>
                </div>
              </div>
              {/* Dividendo Oficial Revista / INH */}
              <div className="space-y-2">
                <label className="text-xs sm:text-sm font-mono font-black tracking-wider uppercase text-amber-400 flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <DollarSign className="h-5 w-5 text-amber-400" />
                    4. DIVIDENDO OFICIAL REVISTA / INH
                  </span>
                  <span className="text-xs text-zinc-300 font-sans font-bold">
                    (Valor que paga la revista)
                  </span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    id="calc_oficial"
                    inputMode="decimal"
                    step="any"
                    placeholder="0.00"
                    value={divOficial}
                    onChange={(e) => setDivOficial(e.target.value)}
                    className="w-full h-16 bg-black text-amber-400 font-mono font-black text-2xl sm:text-3xl rounded-2xl border-2 border-amber-500 pl-5 pr-20 focus:outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-400/25 transition-all shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                  />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono font-black text-black bg-amber-400 px-3 py-1.5 rounded-xl border border-amber-300 shadow">
                    REVISTA
                  </span>
                </div>
              </div>
              {/* ================= CAJA DE RESULTADO FINAL ================= */}
              <div className="relative rounded-3xl bg-gradient-to-b from-[#140c04] to-black border-4 border-amber-400 p-6 sm:p-8 text-center shadow-[0_0_40px_rgba(245,158,11,0.35)] overflow-hidden">
                
                {/* Badge flotante de tope */}
                {mostrarTope && (
                  <div className="absolute top-0 right-0 bg-amber-500 text-black font-black font-mono text-xs tracking-widest px-4 py-1.5 rounded-bl-2xl shadow-lg border-b-2 border-l-2 border-amber-300">
                    ⚠️ TOPE MÁXIMO APLICADO
                  </div>
                )}
                <span className="text-sm font-mono font-black text-amber-300 tracking-widest uppercase block mb-2">
                  🌟 TOTAL EXACTO A PAGAR AL JUGADOR 🌟
                </span>
                <div className="flex items-center justify-center gap-3 my-2">
                  <span className="text-lg font-mono font-black text-amber-400">Bs.</span>
                  <span
                    id="res_total"
                    className="text-5xl sm:text-6xl font-mono font-black text-amber-400 tracking-tight drop-shadow-[0_0_20px_rgba(245,158,11,0.8)]"
                  >
                    {resTotal}
                  </span>
                </div>
                {/* Explicación de la regla aplicada */}
                <div className="mt-4 py-3 px-4 rounded-xl bg-black/80 border-2 border-amber-500/40 text-xs sm:text-sm font-mono font-black text-amber-300 shadow-inner">
                  {infoRegla}
                </div>
                {/* Desglose adicional si hay datos */}
                {detalleCalculo && (
                  <div className="mt-4 pt-4 border-t-2 border-amber-500/30 grid grid-cols-2 sm:grid-cols-3 gap-3 text-left text-xs font-mono">
                    <div className="p-3 rounded-xl bg-black/60 border border-amber-500/30">
                      <span className="text-amber-400/70 block text-[10px] uppercase font-bold">Div. Unitario Ajustado</span>
                      <span className="text-amber-300 font-black text-sm">Bs. {fmat.format(detalleCalculo.unitarioCalculado)}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-black/60 border border-amber-500/30">
                      <span className="text-amber-400/70 block text-[10px] uppercase font-bold">Boletos Equivalentes</span>
                      <span className="text-amber-300 font-black text-sm">{fmat.format(detalleCalculo.boletos)}</span>
                    </div>
                    <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-black/60 border border-amber-500/30">
                      <span className="text-amber-400/70 block text-[10px] uppercase font-bold">Tope Máximo Hipo</span>
                      <span className="text-amber-300 font-black text-sm">Bs. {fmat.format(detalleCalculo.topeUnitario)}</span>
                    </div>
                  </div>
                )}
              </div>
              {/* Botón de Limpiar */}
              <button
                type="button"
                onClick={limpiarFormulario}
                className="w-full h-15 rounded-2xl bg-zinc-950 border-2 border-amber-500/60 text-amber-400 font-black text-sm sm:text-base uppercase tracking-wider hover:bg-amber-950/40 hover:border-amber-400 active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg"
              >
                <RotateCcw className="h-5 w-5" />
                <span>LIMPIAR DATOS DE LA CALCULADORA</span>
              </button>
            </div>
          </div>
        )}
        {/* ================= CONTENIDO: PESTAÑA PIZARRA BASES ================= */}
        {activeTab === "resultados" && (
          <div className="rounded-3xl bg-[#0a0603] border-2 border-amber-500/60 overflow-hidden shadow-[0_4px_35px_rgba(0,0,0,0.95)]">
            
            {/* Cabecera de la pizarra */}
            <div className="p-5 bg-black border-b-2 border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" />
                <span className="text-sm sm:text-base font-black text-amber-400 uppercase tracking-wider font-mono">
                  📋 ESTRUCTURA DE RANGOS Y BASES CONFIGURADAS
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    refetchHipos();
                    refetchReglas();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-amber-500/40 text-xs font-bold text-amber-400 hover:bg-amber-950 flex items-center gap-1.5 transition-all shadow"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Actualizar</span>
                </button>
                <span className="text-xs font-mono font-black px-3 py-1.5 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  {idHip ? `FILTRADO: ${idHip.toUpperCase()}` : "TODOS LOS HIPÓDROMOS"}
                </span>
              </div>
            </div>
            {/* Tabla de Rangos con scroll horizontal táctil */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm font-mono">
                <thead className="bg-zinc-950 text-amber-400 text-xs uppercase border-b-2 border-amber-500/40 tracking-wider">
                  <tr>
                    <th className="py-4 px-4 font-black">Hipódromo</th>
                    <th className="py-4 px-3 text-center font-black">Nro Rango</th>
                    <th className="py-4 px-3 text-right font-black">Desde</th>
                    <th className="py-4 px-3 text-right font-black">Hasta</th>
                    <th className="py-4 px-3 text-right font-black text-amber-300">M. Fijo</th>
                    <th className="py-4 px-3 text-right font-black text-amber-300">Div. Fijo</th>
                    <th className="py-4 px-3 text-right font-black text-amber-300">Adicional</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-xs sm:text-sm">
                  {!idHip ? (
                    <tr>
                      <td colSpan={7} className="text-center text-zinc-400 py-10 font-sans font-bold text-base">
                        👆 Selecciona un hipódromo en la pestaña de pagos para visualizar sus rangos configurados.
                      </td>
                    </tr>
                  ) : reglasFiltradasPizarra.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center text-zinc-400 py-10 font-sans font-bold text-base">
                        No existen rangos ni bases configuradas en la tabla 'dividendos' para {idHip.toUpperCase()}.
                      </td>
                    </tr>
                  ) : (
                    reglasFiltradasPizarra.map((r, index) => {
                      const idHipo = String(r?.idhip || r?.IdHip || r?.id_hipodromo || "S/H").toUpperCase();
                      const nroRango = index + 1;
                      const d = parseFloat(String(r?.desde ?? r?.Desde ?? 0)) || 0;
                      const h = parseFloat(String(r?.hasta ?? r?.Hasta ?? 0)) || 0;
                      const f = parseFloat(String(r?.fijo ?? r?.Fijo ?? 0)) || 0;
                      const df = parseFloat(String(r?.divfijo ?? r?.DivFijo ?? 0)) || 0;
                      const a = parseFloat(String(r?.adicional ?? r?.Adicional ?? 0)) || 0;
                      return (
                        <tr key={r?.id_div ?? index} className="hover:bg-amber-950/20 transition-colors">
                          <td className="py-4 px-4 font-black text-white bg-black/60">
                            {idHipo}
                          </td>
                          <td className="py-4 px-3 text-center font-black text-amber-400">
                            {nroRango}
                          </td>
                          <td className="py-4 px-3 text-right text-zinc-200 font-bold">
                            Bs. {fmat.format(d)}
                          </td>
                          <td className="py-4 px-3 text-right text-zinc-200 font-bold">
                            Bs. {fmat.format(h)}
                          </td>
                          <td className="py-4 px-3 text-right font-black text-amber-300">
                            {f > 0 ? `Bs. ${fmat.format(f)}` : "—"}
                          </td>
                          <td className="py-4 px-3 text-right font-black text-amber-300">
                            {df > 0 ? `Bs. ${fmat.format(df)}` : "—"}
                          </td>
                          <td className="py-4 px-3 text-right font-black text-amber-300">
                            {a > 0 ? `Bs. ${fmat.format(a)}` : "—"}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            {/* Pie de la pizarra con información técnica */}
            <div className="p-4 bg-zinc-950 border-t-2 border-amber-500/40 flex flex-wrap items-center justify-between text-xs text-amber-400/80 font-mono font-bold gap-2">
              <span>⚡ Sincronizado en tiempo real con Supabase (tabla 'dividendos' e 'hipodromos')</span>
              <span>Total rangos listados: {reglasFiltradasPizarra.length}</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
export default CalculadoraPage;
export const Calculadora = CalculadoraPage;
