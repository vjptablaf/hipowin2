import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { RotateCcw, Save, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const Route = createFileRoute("/_authenticated/dividendos")({
  head: () => ({
    meta: [
      { title: "Configurar Dividendos" },
      { name: "description", content: "Dividendos y porcentajes por hipódromo." },
    ],
  }),
  component: ConfigPage,
});

interface Hipodromo {
  idhip: string;
  nomhip: string;
  cos_bol?: number;
  empate?: number;
  divmax?: number;
}

interface ReglaDividendoRow {
  desde: string;
  hasta: string;
  divfijo: string;
  fijo: string;
  adicional: string;
}

function ConfigPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [selectedHip, setSelectedHip] = useState<string>("");

  // Config general de cabecera / hipódromo
  const [costoBoleto, setCostoBoleto] = useState<string>("20.00");
  const [boletoCaja, setBoletoCaja] = useState<string>("100000");
  const [empate, setEmpate] = useState<string>("10");
  const [divMaximo, setDivMaximo] = useState<string>("140.00");
  const [maxFav, setMaxFav] = useState<string>("140.00");
  const [minCorren, setMinCorren] = useState<string>("");
  const [adicionalGen, setAdicionalGen] = useState<string>("");

  // Filas de la tabla WIN (1 a 5)
  const [rows, setRows] = useState<ReglaDividendoRow[]>(
    Array.from({ length: 5 }, () => ({
      desde: "",
      hasta: "",
      divfijo: "",
      fijo: "",
      adicional: "",
    }))
  );

  // Consulta de hipódromos usando Supabase
  const { data: hipodromos = [] } = useQuery({
    queryKey: ["dividendos-hipodromos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hipodromos")
        .select("*")
        .order("nomhip");
      if (error) throw error;
      return data as Hipodromo[];
    },
  });

  const actual = hipodromos.find((h) => h.idhip === selectedHip) ?? null;

  // Sincronizar campos generales al cambiar de hipódromo
  useEffect(() => {
    if (!actual) return;
    setCostoBoleto(String(actual.cos_bol ?? 20.00));
    setEmpate(String(actual.empate ?? 10));
    setDivMaximo(String(actual.divmax ?? 140.00));
  }, [actual]);

  const handleRowChange = (index: number, field: keyof ReglaDividendoRow, value: string) => {
    const updated = [...rows];
    updated[index] = { ...updated[index], [field]: value };
    setRows(updated);
  };

  // Cargar reglas de dividendos directamente desde la tabla "dividendos" en Supabase
  const handleHipodromoChange = async (idhip: string) => {
    setSelectedHip(idhip);
    const emptyRows = Array.from({ length: 5 }, () => ({
      desde: "",
      hasta: "",
      divfijo: "",
      fijo: "",
      adicional: "",
    }));

    if (!idhip) {
      setRows(emptyRows);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("dividendos")
        .select("*")
        .eq("idhip", idhip);

      if (error) throw error;

      if (!data || data.length === 0) {
        setRows(emptyRows);
        return;
      }

      const newRows = [...emptyRows];
      data.forEach((regla: any, idx: number) => {
        if (idx < 5) {
          newRows[idx] = {
            desde: regla.desde?.toString() || "",
            hasta: regla.hasta?.toString() || "",
            divfijo: regla.divfijo?.toString() || "",
            fijo: regla.fijo?.toString() || "",
            adicional: regla.adicional?.toString() || "",
          };
        }
      });
      setRows(newRows);
    } catch (e) {
      console.error(e);
      toast.error("Error al cargar los dividendos del hipódromo.");
    }
  };

  // Mutación para guardar directamente en Supabase
  const saveMutation = useMutation({
    mutationFn: async () => {
      // 1. Actualizar datos generales en la tabla hipodromos
      const { error: hipError } = await supabase
        .from("hipodromos")
        .update({
          cos_bol: parseFloat(costoBoleto) || 0,
          empate: parseFloat(empate) || 0,
          divmax: parseFloat(divMaximo) || 0,
        })
        .eq("idhip", selectedHip);

      if (hipError) throw hipError;

      // 2. Reemplazar registros en la tabla "dividendos"
      const { error: deleteError } = await supabase
        .from("dividendos")
        .delete()
        .eq("idhip", selectedHip);

      if (deleteError) throw deleteError;

      const validRows = rows
        .filter((r) => r.desde !== "")
        .map((r) => ({
          idhip: selectedHip,
          idage: 1,
          desde: parseFloat(r.desde) || 0,
          hasta: parseFloat(r.hasta) || 0,
          divfijo: parseFloat(r.divfijo) || 0,
          fijo: parseFloat(r.fijo) || 0,
          adicional: parseFloat(r.adicional) || 0,
        }));

      if (validRows.length > 0) {
        const { error: insertError } = await supabase
          .from("dividendos")
          .insert(validRows);

        if (insertError) throw insertError;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dividendos-hipodromos"] });
      toast.success("Configuración Guardada: Datos actualizados con éxito en Supabase.");
    },
    onError: (e: Error) => toast.error(e.message || "Error al procesar la solicitud."),
  });

  if (authLoading) return <div className="p-4 text-slate-400 font-mono text-sm">Cargando…</div>;
  if (!isAdmin) return <div className="p-4 text-red-400 font-mono text-sm">No tienes permiso para ver esta sección.</div>;

  return (
    <div className="container-fluid px-2 sm:px-4 pb-28 mb-5 text-slate-100 font-mono" style={{ background: "#0f172a", minHeight: "100vh" }}>
      <style>{`
        :root { 
          --card-dark: #1e293b; --border-dark: #334155;
          --accent-blue: #3b82f6; --accent-gold: #fbbf24; --accent-green: #10b981;
        }
        .config-section {
          background: var(--card-dark); border: 1px solid var(--border-dark);
          border-radius: 8px; padding: 10px; margin-bottom: 12px;
        }
        @media (min-width: 640px) {
          .config-section { padding: 15px; margin-bottom: 15px; }
        }
        .section-title {
          font-size: 0.7rem; color: var(--accent-gold); text-transform: uppercase;
          font-weight: 700; letter-spacing: 0.5px; border-bottom: 1px solid var(--border-dark);
          padding-bottom: 4px; margin-bottom: 10px;
        }
        .form-label-custom { font-size: 0.65rem; color: #94a3b8; text-transform: uppercase; font-weight: 600; margin-bottom: 2px; display: block; }
        .form-control-dark {
          background: #0f172a !important; border: 1px solid var(--border-dark) !important; color: white !important;
          font-size: 0.8rem; padding: 0.35rem 0.4rem; text-align: right; width: 100%; border-radius: 4px;
        }
        .form-control-dark:focus {
          border-color: var(--accent-gold) !important; outline: none; box-shadow: 0 0 0 0.15rem rgba(251, 191, 36, 0.25);
        }
        select.form-control-dark { text-align: left; }
        .table-custom { font-size: 0.78rem; width: 100%; border-collapse: collapse; min-width: 500px; }
        .table-custom th { 
          background: #0f172a !important; color: var(--accent-gold) !important; 
          font-size: 0.65rem; text-transform: uppercase; text-align: center; border: 1px solid var(--border-dark); padding: 5px 3px;
        }
        .table-custom td { background: var(--card-dark) !important; color: white !important; border: 1px solid var(--border-dark); padding: 3px; vertical-align: middle; }
        .footer-actions {
          position: fixed; bottom: 0; left: 0; right: 0; background: #0f172a;
          border-top: 1px solid var(--border-dark); padding: 8px 12px; z-index: 1000;
          box-shadow: 0 -4px 12px rgba(0,0,0,0.4);
        }
        @media (max-width: 640px) {
          .form-control-dark { font-size: 16px !important; }
          .table-custom input.form-control-dark { font-size: 14px !important; padding: 0.25rem 0.2rem !important; }
        }
      `}</style>

      {/* Header con Botón Volver a Carreras - Celular Optimizado */}
      <div className="pt-2 pb-2 flex flex-wrap gap-2 justify-between items-center border-b border-slate-700 mb-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-3 text-xs font-bold border-amber-500/50 bg-slate-800 text-amber-300 hover:bg-slate-700 hover:text-amber-200 shadow-sm"
          onClick={() => navigate({ to: "/carreras" })}
        >
          <ArrowLeft className="w-4 h-4 mr-1 text-amber-400" /> VOLVER A CARRERAS
        </Button>
        <span className="text-xs sm:text-sm text-amber-400 font-bold uppercase tracking-wider">
          Config. Dividendos
        </span>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!selectedHip) {
            toast.error("Seleccione un hipódromo primero.");
            return;
          }
          saveMutation.mutate();
        }}
      >
        <div className="config-section">
          {/* Fila 1: Hipódromo */}
          <div className="mb-2.5">
            <Label className="form-label-custom">Seleccionar Hipódromo</Label>
            <select
              id="f_idhip"
              className="form-control-dark text-xs py-1.5"
              value={selectedHip}
              onChange={(e) => handleHipodromoChange(e.target.value)}
              required
            >
              <option value="">-- Seleccione Hipódromo --</option>
              {hipodromos.map((h) => (
                <option key={h.idhip} value={h.idhip}>
                  {h.nomhip.trim()} ({h.idhip})
                </option>
              ))}
            </select>
          </div>

          {/* Fila 2: Grid Ajustable para Móvil */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            <div>
              <Label className="form-label-custom">Costo Boleto</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={costoBoleto}
                onChange={(e) => setCostoBoleto(e.target.value)}
              />
            </div>
            <div>
              <Label className="form-label-custom">Boleto * Caja</Label>
              <Input
                type="number"
                className="form-control-dark"
                value={boletoCaja}
                onChange={(e) => setBoletoCaja(e.target.value)}
              />
            </div>
            <div>
              <Label className="form-label-custom">Empate</Label>
              <Input
                type="number"
                className="form-control-dark"
                value={empate}
                onChange={(e) => setEmpate(e.target.value)}
              />
            </div>
            <div>
              <Label className="form-label-custom">Div. Máximo</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={divMaximo}
                onChange={(e) => setDivMaximo(e.target.value)}
              />
            </div>
            <div className="col-span-2 sm:col-span-1">
              <Label className="form-label-custom">Max. Fav.</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={maxFav}
                onChange={(e) => setMaxFav(e.target.value)}
              />
            </div>
          </div>

          {/* Fila 3: Parámetros Adicionales */}
          <div className="grid grid-cols-12 gap-2 mt-2.5 pt-2 border-t border-slate-700 items-center">
            <div className="col-span-12 sm:col-span-6">
              <span className="text-slate-400 leading-tight block text-[10px] sm:text-[11px] uppercase">
                Mínimo ejemplares a correr para que sea válida y adicional:
              </span>
            </div>
            <div className="col-span-6 sm:col-span-3">
              <Label className="form-label-custom text-center">Min/Corren</Label>
              <Input
                type="number"
                className="form-control-dark text-center"
                value={minCorren}
                onChange={(e) => setMinCorren(e.target.value)}
              />
            </div>
            <div className="col-span-6 sm:col-span-3">
              <Label className="form-label-custom text-center">Adicional</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={adicionalGen}
                onChange={(e) => setAdicionalGen(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Tabla de Rangos WIN con Scroll Horizontal Móvil */}
        <div className="config-section">
          <div className="border-b border-slate-700 pb-1 mb-2">
            <span className="section-title mb-0 border-0">Rangos de Dividendos (WIN)</span>
          </div>

          <div className="overflow-x-auto -mx-1 px-1">
            <table className="table-custom text-center align-middle">
              <thead>
                <tr>
                  <th style={{ width: "6%" }}>N°</th>
                  <th style={{ width: "19%" }}>Desde</th>
                  <th style={{ width: "19%" }}>Hasta</th>
                  <th style={{ width: "20%" }}>Tope (DivFijo)</th>
                  <th style={{ width: "18%" }}>Monto Fijo</th>
                  <th style={{ width: "18%" }}>Adicional %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={`win-${i}`}>
                    <td className="font-bold text-slate-400 text-[11px]">{i + 1}</td>
                    <td>
                      <Input
                        type="number"
                        step="0.01"
                        className="form-control-dark"
                        value={row.desde}
                        onChange={(e) => handleRowChange(i, "desde", e.target.value)}
                      />
                    </td>
                    <td>
                      <Input
                        type="number"
                        step="0.01"
                        className="form-control-dark"
                        value={row.hasta}
                        onChange={(e) => handleRowChange(i, "hasta", e.target.value)}
                      />
                    </td>
                    <td>
                      <Input
                        type="number"
                        step="0.01"
                        className="form-control-dark border-cyan-500"
                        value={row.divfijo}
                        onChange={(e) => handleRowChange(i, "divfijo", e.target.value)}
                      />
                    </td>
                    <td>
                      <Input
                        type="number"
                        step="0.01"
                        className="form-control-dark"
                        value={row.fijo}
                        onChange={(e) => handleRowChange(i, "fijo", e.target.value)}
                      />
                    </td>
                    <td>
                      <Input
                        type="number"
                        step="0.01"
                        className="form-control-dark"
                        value={row.adicional}
                        onChange={(e) => handleRowChange(i, "adicional", e.target.value)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="text-center mt-2.5 text-slate-400 text-[10px] uppercase">
            LLENE LOS DATOS Y CONFIGURE HASTA 5 RANGOS PARA SUS DIVIDENDOS
          </div>
        </div>

        {/* Acciones Inferiores Fijas - Súper Optimizado para Pantallas Angostas */}
        <div className="footer-actions flex justify-center items-center gap-1.5 sm:gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 px-2.5 sm:px-4 text-xs font-bold text-amber-300 border-amber-500/50 bg-slate-800 hover:bg-slate-700 shrink-0"
            onClick={() => navigate({ to: "/carreras" })}
          >
            <ArrowLeft className="w-4 h-4 mr-1 text-amber-400" /> CARRERAS
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 px-2.5 sm:px-4 text-xs font-semibold text-slate-200 border-slate-600 bg-slate-800 hover:bg-slate-700 shrink-0"
            onClick={() => window.location.reload()}
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1" /> LIMPIAR
          </Button>
          <Button 
            type="submit" 
            disabled={saveMutation.isPending} 
            size="sm" 
            className="h-10 px-3.5 sm:px-6 text-xs font-bold bg-amber-400 text-slate-950 hover:bg-amber-500 shadow-md shrink-0"
          >
            <Save className="w-3.5 h-3.5 mr-1" /> {saveMutation.isPending ? "GUARDANDO..." : "GUARDAR"}
          </Button>
        </div>
      </form>
    </div>
  );
}
