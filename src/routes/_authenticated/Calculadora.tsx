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
// INTERFACES Y TIPOS
// ==========================================
interface ReglaDividendo {
  id_hipodromo?: string;
  idhip?: string;
  IdHip?: string;
  desde?: number;
  Desde?: number;
  hasta?: number;
  Hasta?: number;
  fijo?: number;
  Fijo?: number;
  adicional?: number;
  Adicional?: number;
  divfijo?: number;
  DivFijo?: number;
  desdep?: number;
  DesdeP?: number;
  hastap?: number;
  HastaP?: number;
  fijop?: number;
  FijoP?: number;
  adicionalp?: number;
  AdicionalP?: number;
  divfijop?: number;
  DivFijoP?: number;
}

interface HipodromoMaestro {
  idhip?: string;
  IdHip?: string;
  tipo?: number;
  Tipo?: number;
  cos_bol?: number;
  CosBol?: number;
  divmax?: number;
  DivMax?: number;
}

interface HipodromoOpcion {
  id: string;
  tipo: number;
  cosbol: number;
  divmax: number;
}

interface CalculadoraProps {
  agencyID?: string | number;
}

export const Calculadora: React.FC<CalculadoraProps> = ({ agencyID = 'N/A' }) => {
  // Estados principales
  const [reglasConfiguradas, setReglasConfiguradas] = useState<ReglaDividendo[]>([]);
  const [listaHipodromosOpts, setListaHipodromosOpts] = useState<HipodromoOpcion[]>([]);
  
  // Campos del formulario
  const [idHip, setIdHip] = useState<string>('');
  const [tipoJugada, setTipoJugada] = useState<'win' | 'place'>('win');
  const [apuesta, setApuesta] = useState<string>('100.00');
  const [divOficial, setDivOficial] = useState<string>('');

  // Estados del resultado y pestaña activa
  const [resTotal, setResTotal] = useState<string>('0.00');
  const [infoRegla, setInfoRegla] = useState<string>('ESPERANDO DATOS...');
  const [mostrarTope, setMostrarTope] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'calculadora' | 'resultados'>('calculadora');

  // Formateador numérico
  const fmat = useMemo(() => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), []);

  // Inicialización: Carga de datos de los endpoints
  useEffect(() => {
    const inicializar = async () => {
      try {
        const [respReglas, respHipos] = await Promise.all([
          fetch('/api/dividendos/get-reglas-usuario'),
          fetch('/api/get-todos-hipodromos')
        ]);

        if (!respReglas.ok || !respHipos.ok) throw new Error("Error consultando endpoints de Go");

        const reglasData: ReglaDividendo[] = await respReglas.json();
        const hiposData: HipodromoMaestro[] = await respHipos.json();

        setReglasConfiguradas(reglasData);

        const maestroHipoMap = new Map<string, { tipo: number; cosbol: number; divmax: number }>();
        hiposData.forEach(h => {
          const id = (h.idhip || h.IdHip || "").toLowerCase().trim();
          if (id) {
            maestroHipoMap.set(id, {
              tipo: parseInt(String(h.tipo !== undefined ? h.tipo : h.Tipo)) || 0,
              cosbol: parseFloat(String(h.cos_bol !== undefined ? h.cos_bol : h.CosBol)) || 100.0,
              divmax: parseFloat(String(h.divmax !== undefined ? h.divmax : h.DivMax)) || 1500.0
            });
          }
        });

        const hiposMap = new Map<string, boolean>();
        const opcionesTemp: HipodromoOpcion[] = [];

        reglasData.forEach(r => {
          const id = (r.id_hipodromo || r.idhip || r.IdHip || "").toLowerCase().trim();
          if (id && !hiposMap.has(id)) {
            hiposMap.set(id, true);
            const confReal = maestroHipoMap.get(id) || { tipo: 0, cosbol: 100.0, divmax: 1500.0 };
            opcionesTemp.push({
              id,
              tipo: confReal.tipo,
              cosbol: confReal.cosbol,
              divmax: confReal.divmax
            });
          }
        });

        setListaHipodromosOpts(opcionesTemp);
      } catch (e) {
        console.error("Error en inicializar:", e);
      }
    };

    inicializar();
  }, []);

  // Configuración activa seleccionada
  const hipoSeleccionadoObj = useMemo(() => {
    return listaHipodromosOpts.find(h => h.id === idHip) || null;
  }, [listaHipodromosOpts, idHip]);

  // Cálculo principal: tipo 1 aplica la regla de rangos y base internacional fija de $2.00.
  useEffect(() => {
    const valApuesta = parseFloat(apuesta) || 0;
    const valDivOficial = parseFloat(divOficial) || 0;

    if (valApuesta <= 0 || valDivOficial <= 0 || !idHip || !hipoSeleccionadoObj) {
      setResTotal("0.00");
      setInfoRegla("ESPERANDO DATOS...");
      setMostrarTope(false);
      return;
    }

    const tipoHipodromo = hipoSeleccionadoObj.tipo;
    const esTipo1 = tipoHipodromo === 1;
    const costoBoleto = esTipo1
      ? 2.0
      : (hipoSeleccionadoObj.cosbol && hipoSeleccionadoObj.cosbol > 0 ? hipoSeleccionadoObj.cosbol : 100.0);
    const reglasHipo = reglasConfiguradas.filter((reg) => {
      const id = (reg.id_hipodromo || reg.idhip || reg.IdHip || "").toLowerCase().trim();
      return id === idHip.toLowerCase().trim();
    });

    const totalBoletos = valApuesta / costoBoleto;
    let reglaAplicada: ReglaDividendo | null = null;
    let nroRangoDetectado = 0;

    for (let i = 0; i < reglasHipo.length; i++) {
      const r = reglasHipo[i];
      const desdeRaw = tipoJugada === "win" ? (r.desde ?? r.Desde) : (r.desdep ?? r.DesdeP);
      const hastaRaw = tipoJugada === "win" ? (r.hasta ?? r.Hasta) : (r.hastap ?? r.HastaP);
      const desde = Number.parseFloat(String(desdeRaw ?? 0)) || 0;
      const hasta = hastaRaw === undefined || hastaRaw === null
        ? Number.POSITIVE_INFINITY
        : Number.parseFloat(String(hastaRaw));

      if (valDivOficial >= desde && valDivOficial <= hasta) {
        reglaAplicada = r;
        nroRangoDetectado = i + 1;
        break;
      }
    }

    let montoTotalFinal = 0;
    let infoText = "";
    let topeAlerta = false;

    if (esTipo1) {
      // Tipo 1: el rango de dividendos determina el dividendo a pagar.
      // Sin un rango coincidente no se aplica un factor inventado ni un cálculo alternativo.
      if (!reglaAplicada) {
        setResTotal("0.00");
        setInfoRegla("TIPO 1: EL DIVIDENDO OFICIAL NO COINCIDE CON NINGÚN RANGO DEL HIPÓDROMO.");
        setMostrarTope(false);
        return;
      }

      const fijo = Number.parseFloat(String(tipoJugada === "win"
        ? (reglaAplicada.fijo ?? reglaAplicada.Fijo ?? 0)
        : (reglaAplicada.fijop ?? reglaAplicada.FijoP ?? 0))) || 0;
      const divFijo = Number.parseFloat(String(tipoJugada === "win"
        ? (reglaAplicada.divfijo ?? reglaAplicada.DivFijo ?? 0)
        : (reglaAplicada.divfijop ?? reglaAplicada.DivFijoP ?? 0))) || 0;
      const adicional = Number.parseFloat(String(tipoJugada === "win"
        ? (reglaAplicada.adicional ?? reglaAplicada.Adicional ?? 0)
        : (reglaAplicada.adicionalp ?? reglaAplicada.AdicionalP ?? 0))) || 0;

      // Mismo orden de resolución de la regla del dividendo: fijo, divfijo, adicional sobre oficial, oficial.
      const dividendoAPagar = fijo > 0
        ? fijo
        : divFijo > 0
          ? divFijo
          : adicional > 0
            ? valDivOficial + adicional
            : valDivOficial;

      montoTotalFinal = (valApuesta / 2.0) * dividendoAPagar;
      infoText = `TIPO 1 INTERNACIONAL / AMERICANO • RANGO ${nroRangoDetectado} • (${fmat.format(valApuesta)} ÷ 2.00) × $${fmat.format(dividendoAPagar)} = Bs. ${fmat.format(montoTotalFinal)}`;
    } else {
      // Se conserva el cálculo existente para los hipódromos tipo 0.
      const divMaxRegistro = hipoSeleccionadoObj.divmax;
      let topeAbsoluto = divMaxRegistro;
      if (reglasHipo.length > 0) {
        const first = reglasHipo[0];
        const tf = tipoJugada === "win"
          ? (first.divfijo ?? first.DivFijo)
          : (first.divfijop ?? first.DivFijoP);
        if (tf !== undefined && Number.parseFloat(String(tf)) > 0) {
          topeAbsoluto = Number.parseFloat(String(tf));
        }
      }

      let montoFinalPorBoleto = valDivOficial;
      if (reglaAplicada) {
        const fijo = Number.parseFloat(String(tipoJugada === "win"
          ? (reglaAplicada.fijo ?? reglaAplicada.Fijo ?? 0)
          : (reglaAplicada.fijop ?? reglaAplicada.FijoP ?? 0))) || 0;
        const adicional = Number.parseFloat(String(tipoJugada === "win"
          ? (reglaAplicada.adicional ?? reglaAplicada.Adicional ?? 0)
          : (reglaAplicada.adicionalp ?? reglaAplicada.AdicionalP ?? 0))) || 0;

        if (fijo > 0 && adicional > 0) montoFinalPorBoleto = fijo + adicional;
        else if (fijo > 0) montoFinalPorBoleto = fijo;
        else if (adicional > 0) montoFinalPorBoleto = valDivOficial + adicional;
      }

      montoFinalPorBoleto = Math.min(montoFinalPorBoleto, topeAbsoluto);
      montoTotalFinal = montoFinalPorBoleto * totalBoletos;
      if (montoTotalFinal > topeAbsoluto) {
        montoTotalFinal = topeAbsoluto;
        topeAlerta = true;
      }
      infoText = reglaAplicada
        ? `TIPO 0 - RANGO ${nroRangoDetectado}: Bs. ${fmat.format(montoFinalPorBoleto)} × ${fmat.format(totalBoletos)} BOLETOS`
        : `TIPO 0 - SIN RANGO: Bs. ${fmat.format(valDivOficial)} × ${fmat.format(totalBoletos)} BOLETOS`;
    }

    setResTotal(fmat.format(montoTotalFinal));
    setInfoRegla(infoText.toUpperCase());
    setMostrarTope(topeAlerta);
  }, [apuesta, divOficial, idHip, tipoJugada, hipoSeleccionadoObj, reglasConfiguradas, fmat]);

  // Manejador de limpieza
  const limpiarFormulario = () => {
    setDivOficial('');
    setApuesta('100.00');
  };

  // Filtrado de filas para la pizarra de bases
  const reglasFiltradasPizarra = useMemo(() => {
    if (!idHip) return [];
    return reglasConfiguradas.filter(r => {
      const id = (r.id_hipodromo || r.idhip || r.IdHip || "").toLowerCase().trim();
      return id === idHip.toLowerCase().trim();
    });
  }, [reglasConfiguradas, idHip]);

  return (
    <div className="calc-container container mt-3" style={{ color: '#f5f5f5', fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif", paddingBottom: '50px', userSelect: 'none' }}>
      
      {/* Cabecera */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <h5 className="fw-bold m-0 text-white"><i className="bi bi-calculator me-2"></i>CALCULADORA</h5>
        <span className="badge bg-success" style={{ fontSize: '0.6rem' }}>ID AGENCIA: {agencyID}</span>
      </div>

      {/* Navegación por pestañas */}
      <ul className="nav nav-pills nav-fill mb-3 shadow-sm" style={{ background: '#1a1a1a', padding: '4px', borderRadius: '10px' }} id="pills-tab">
        <li className="nav-item">
          <button 
            className={`nav-link ${activeTab === 'calculadora' ? 'active' : ''}`} 
            style={{ color: activeTab === 'calculadora' ? '#000' : '#888888', fontWeight: 700, fontSize: '0.75rem', borderRadius: '8px', border: 'none', backgroundColor: activeTab === 'calculadora' ? '#00e676' : 'transparent' }}
            onClick={() => setActiveTab('calculadora')}
          >
            <i className="bi bi-calculator me-1"></i>PAGOS
          </button>
        </li>
        <li className="nav-item">
          <button 
            className={`nav-link ${activeTab === 'resultados' ? 'active' : ''}`} 
            style={{ color: activeTab === 'resultados' ? '#000' : '#888888', fontWeight: 700, fontSize: '0.75rem', borderRadius: '8px', border: 'none', backgroundColor: activeTab === 'resultados' ? '#00e676' : 'transparent' }}
            onClick={() => setActiveTab('resultados')}
          >
            <i className="bi bi-trophy me-1"></i>PIZARRA BASES
          </button>
        </li>
      </ul>

      {/* Contenido de pestañas */}
      <div className="tab-content">
        
        {/* PESTAÑA: PAGOS */}
        <div className={`tab-pane fade ${activeTab === 'calculadora' ? 'show active' : ''}`} id="tab-calculadora">
          <div className="glass-card" style={{ background: '#161616', borderRadius: '12px', padding: '16px', border: '1px solid #222', boxShadow: '0 4px 20px rgba(0,0,0,0.8)' }}>
            
            <div className="mb-3">
              <label className="label-sm" style={{ fontSize: '0.7rem', color: '#888888', textTransform: 'uppercase', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Hipódromo</label>
              <select 
                id="calc_idhip" 
                className="form-select calc-input" 
                value={idHip}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => setIdHip(e.target.value)}
                style={{ background: '#000', border: '1px solid #333', color: '#f5f5f5', fontWeight: 700, fontSize: '1rem', height: '50px', borderRadius: '8px' }}
              >
                <option value="">-- SELECCIONE --</option>
                {listaHipodromosOpts.map(h => (
                  <option key={h.id} value={h.id}>
                    {h.id.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            <div className="row g-2 mb-3">
              <div className="col-6">
                <label className="label-sm" style={{ fontSize: '0.7rem', color: '#888888', textTransform: 'uppercase', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Jugada</label>
                <select 
                  id="calc_tipo" 
                  className="form-select calc-input" 
                  value={tipoJugada}
                  onChange={(e: ChangeEvent<HTMLSelectElement>) => setTipoJugada(e.target.value as 'win' | 'place')}
                  style={{ background: '#000', border: '1px solid #333', color: '#f5f5f5', fontWeight: 700, fontSize: '1rem', height: '50px', borderRadius: '8px' }}
                >
                  <option value="win">WIN (GANADOR)</option>
                  <option value="place">PLACE</option>
                </select>
              </div>
              <div className="col-6">
                <label className="label-sm" style={{ fontSize: '0.7rem', color: '#888888', textTransform: 'uppercase', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Monto Ticket (Bs)</label>
                <input 
                  type="number" 
                  id="calc_apuesta" 
                  className="form-control calc-input" 
                  inputMode="decimal" 
                  placeholder="100.00" 
                  value={apuesta} 
                  onChange={(e) => setApuesta(e.target.value)}
                  style={{ background: '#000', border: '1px solid #333', color: '#f5f5f5', fontWeight: 700, fontSize: '1rem', height: '50px', borderRadius: '8px' }}
                />
              </div>
            </div>

            <div className="mb-3">
              <label className="label-sm" style={{ fontSize: '0.7rem', color: '#888888', textTransform: 'uppercase', fontWeight: 700, marginBottom: '4px', display: 'block' }}>Dividendo Oficial (para buscar rango)</label>
              <input 
                type="number" 
                id="calc_oficial" 
                className="form-control calc-input text-warning" 
                inputMode="decimal" 
                placeholder="0.00" 
                value={divOficial}
                onChange={(e) => setDivOficial(e.target.value)}
                style={{ background: '#000', border: '1px solid #333', color: '#ffc107', fontWeight: 700, fontSize: '1.5rem', height: '50px', borderRadius: '8px' }}
              />
            </div>

            <div className="result-box" style={{ background: 'linear-gradient(145deg, #1a1a1a, #111)', border: '1px solid #00e676', borderRadius: '12px', padding: '15px', textAlign: 'center', marginTop: '15px', position: 'relative', overflow: 'hidden' }}>
              <div 
                id="badge_tope_alerta" 
                className="badge-tope" 
                style={{ position: 'absolute', top: 0, right: 0, background: '#ffc107', color: '#000', fontSize: '0.6rem', padding: '2px 8px', fontWeight: 900, borderBottomLeftRadius: '8px', display: mostrarTope ? 'block' : 'none' }}
              >
                TOPE APLICADO
              </div>
              <span className="label-sm d-block" style={{ fontSize: '0.7rem', color: '#888888', textTransform: 'uppercase', fontWeight: 700, marginBottom: '4px' }}>Total a Pagar</span>
              <span id="res_total" style={{ fontSize: '2.4rem', fontWeight: 900, color: '#00e676', display: 'block', lineHeight: 1, letterSpacing: '-1px' }}>{resTotal}</span>
              <div id="info_regla_aplicada" className="mt-2 small fw-bold text-info" style={{ fontSize: '0.75rem' }}>{infoRegla}</div>
            </div>
            
            <button 
              className="btn w-100 mt-3" 
              onClick={limpiarFormulario}
              style={{ background: '#00e676', color: '#000', fontWeight: 800, border: 'none', borderRadius: '8px', height: '50px' }}
            >
              <i className="bi bi-arrow-clockwise me-2"></i>LIMPIAR CALCULADORA
            </button>
          </div>
        </div>

        {/* PESTAÑA: PIZARRA BASES */}
        <div className={`tab-pane fade ${activeTab === 'resultados' ? 'show active' : ''}`} id="tab-resultados">
          <div className="glass-card p-0 overflow-hidden" style={{ background: '#161616', borderRadius: '12px', border: '1px solid #222', boxShadow: '0 4px 20px rgba(0,0,0,0.8)' }}>
            <div className="p-3 bg-black border-bottom border-secondary d-flex justify-content-between align-items-center">
              <span className="fw-bold text-warning small m-0"><i className="bi bi-grid-3x3-gap me-2"></i>ESTRUCTURA DE RANGOS CONFIGURADOS</span>
              <span className="badge bg-dark text-info" id="pizarra_hipo_actual" style={{ fontSize: '0.7rem' }}>
                {idHip ? `FILTRADO: ${idHip.toUpperCase()}` : 'SELECCIONE UN HIPÓDROMO'}
              </span>
            </div>
            <div className="table-responsive">
              <table className="table table-dark table-hover mb-0 text-center" style={{ fontSize: '0.75rem', verticalAlign: 'middle' }}>
                <thead className="bg-black text-muted" style={{ fontSize: '0.65rem', textTransform: 'uppercase' }}>
                  <tr>
                    <th className="py-2 border-secondary text-start ps-3" style={{ width: '25%' }}>HIPÓDROMO</th>
                    <th className="py-2 border-secondary" style={{ width: '10%' }}>NRO RANGO</th>
                    <th className="py-2 border-secondary" style={{ width: '15%' }}>DESDE</th>
                    <th className="py-2 border-secondary" style={{ width: '15%' }}>HASTA</th>
                    <th className="py-2 border-secondary text-success" style={{ width: '18%' }}>M. FIJO</th>
                    <th className="py-2 border-secondary text-info" style="width: 17%;">ADICIONAL Bs.</th>
                  </tr>
                </thead>
                <tbody id="tablaResultados" className="border-0">
                  {!idHip ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">Seleccione un hipódromo en la pestaña de pagos para ver sus rangos</td>
                    </tr>
                  ) : reglasFiltradasPizarra.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center text-muted py-3">No existen rangos configurados para el hipódromo {idHip.toUpperCase()}</td>
                    </tr>
                  ) : (
                    (() => {
                      let contadorMostradas = 0;
                      const rows = reglasFiltradasPizarra.map((r, index) => {
                        const idHipo = (r.id_hipodromo || r.idhip || r.IdHip || "S/H").toUpperCase();
                        const nroRango = index + 1;
                        const d = parseFloat(String(r.desde || r.Desde)) || 0;
                        const h = parseFloat(String(r.hasta || r.Hasta)) || 0;
                        const f = parseFloat(String(r.fijo || r.Fijo)) || 0;
                        const a = parseFloat(String(r.adicional || r.Adicional)) || 0;

                        if (f > 0 || a > 0) {
                          contadorMostradas++;
                          return (
                            <tr key={index} className="border-bottom border-secondary">
                              <td className="text-start ps-3 fw-bold text-info align-middle" style={{ background: '#111111', fontSize: '0.85rem' }}>{idHipo}</td>
                              <td className="fw-bold bg-black text-warning" style={{ fontSize: '0.85rem' }}>{nroRango}</td>
                              <td>Bs. {fmat.format(d)}</td>
                              <td>Bs. {fmat.format(h)}</td>
                              <td className="text-success fw-bold">{f > 0 ? "Bs. " + fmat.format(f) : "—"}</td>
                              <td className="text-info fw-bold">{a > 0 ? "Bs. " + fmat.format(a) : "—"}</td>
                            </tr>
                          );
                        }
                        return null;
                      });

                      if (contadorMostradas === 0) {
                        return (
                          <tr>
                            <td colSpan={6} className="text-center text-muted py-3">No hay rangos con Monto Fijo o Adicional activos para este hipódromo</td>
                          </tr>
                        );
                      }
                      return rows;
                    })()
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
