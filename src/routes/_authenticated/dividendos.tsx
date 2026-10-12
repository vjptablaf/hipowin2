import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { RotateCcw, Save } from "lucide-react";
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
    // Limpiar filas por defecto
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

      // 2. Reemplazar o actualizar los registros en la tabla "dividendos" para este hipódromo
      // Primero eliminamos los registros existentes para este hipódromo
      const { error: deleteError } = await supabase
        .from("dividendos")
        .delete()
        .eq("idhip", selectedHip);

      if (deleteError) throw deleteError;

      // Luego insertamos las filas válidas (que tengan al menos el campo "desde")
      const validRows = rows
        .filter((r) => r.desde !== "")
        .map((r) => ({
          idhip: selectedHip,
          idage: 1, // agencia por defecto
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

  if (authLoading) return <div className="p-4 text-slate-400 font-mono">Cargando…</div>;
  if (!isAdmin) return <div className="p-4 text-red-400 font-mono">No tienes permiso para ver esta sección.</div>;

  return (
    <div className="container-fluid px-3 pb-28 mb-5 text-slate-100 font-mono" style={{ background: "#0f172a", minHeight: "100vh" }}>
      <style>{`
        :root { 
          --card-dark: #1e293b; --border-dark: #334155;
          --accent-blue: #3b82f6; --accent-gold: #fbbf24; --accent-green: #10b981;
        }
        .config-section {
          background: var(--card-dark); border: 1px solid var(--border-dark);
          border-radius: 8px; padding: 15px; margin-bottom: 15px;
        }
        .section-title {
          font-size: 0.75rem; color: var(--accent-gold); text-transform: uppercase;
          font-weight: 700; letter-spacing: 0.5px; border-bottom: 1px solid var(--border-dark);
          padding-bottom: 5px; margin-bottom: 12px;
        }
        .form-label-custom { font-size: 0.7rem; color: #94a3b8; text-transform: uppercase; font-weight: 600; margin-bottom: 2px; display: block; }
        .form-control-dark {
          background: #0f172a !important; border: 1px solid var(--border-dark) !important; color: white !important;
          font-size: 0.85rem; padding: 0.4rem 0.5rem; text-align: right; width: 100%; border-radius: 4px;
        }
        .form-control-dark:focus {
          border-color: var(--accent-gold) !important; outline: none; box-shadow: 0 0 0 0.15rem rgba(251, 191, 36, 0.25);
        }
        select.form-control-dark { text-align: left; }
        .table-custom { font-size: 0.85rem; width: 100%; border-collapse: collapse; }
        .table-custom th { 
          background: #0f172a !important; color: var(--accent-gold) !important; 
          font-size: 0.7rem; text-transform: uppercase; text-align: center; border: 1px solid var(--border-dark); padding: 6px;
        }
        .table-custom td { background: var(--card-dark) !important; color: white !important; border: 1px solid var(--border-dark); padding: 4px; vertical-align: middle; }
        .footer-actions {
          position: fixed; bottom: 0; left: 0; right: 0; background: #0f172a;
          border-top: 1px solid var(--border-dark); padding: 10px; z-index: 1000;
        }
      `}</style>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!selectedHip) {
            toast.error("Seleccione un hipódromo primero.");
            return;
          }
          saveMutation.mutate();
        }}
        className="pt-3"
      >
        <div className="config-section">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="md:col-span-4">
              <Label className="form-label-custom">Seleccionar Hipódromo</Label>
              <select
                id="f_idhip"
                className="form-control-dark"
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
            <div className="col-span-6 md:col-span-2">
              <Label className="form-label-custom">Costo Boleto</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={costoBoleto}
                onChange={(e) => setCostoBoleto(e.target.value)}
              />
            </div>
            <div className="col-span-6 md:col-span-2">
              <Label className="form-label-custom">Boleto * Caja</Label>
              <Input
                type="number"
                className="form-control-dark"
                value={boletoCaja}
                onChange={(e) => setBoletoCaja(e.target.value)}
              />
            </div>
            <div className="col-span-4 md:col-span-1">
              <Label className="form-label-custom">Empate</Label>
              <Input
                type="number"
                className="form-control-dark"
                value={empate}
                onChange={(e) => setEmpate(e.target.value)}
              />
            </div>
            <div className="col-span-4 md:col-span-1.5">
              <Label className="form-label-custom">Div. Máximo</Label>
              <Input
                type="number"
                step="0.01"
                className="form-control-dark"
                value={divMaximo}
                onChange={(e) => setDivMaximo(e.target.value)}
              />
            </div>
            <div className="col-span-4 md:col-span-1.5">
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

          <div className="grid grid-cols-12 gap-2 mt-3 pt-2 border-t border-slate-700 items-center">
            <div className="col-span-7 md:col-span-8">
              <span className="text-slate-400 leading-tight" style={{ fontSize: "0.65rem", textTransform: "uppercase" }}>
                Mínimo ejemplares a correr para que sea válida y adicional a dar:
              </span>
            </div>
            <div className="col-span-2 md:col-span-2">
              <Label className="form-label-custom text-center">Min/Corren</Label>
              <Input
                type="number"
                className="form-control-dark text-center"
                value={minCorren}
                onChange={(e) => setMinCorren(e.target.value)}
              />
            </div>
            <div className="col-span-3 md:col-span-2">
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

        <div className="config-section">
          <div className="border-b border-slate-700 pb-1 mb-2">
            <span className="section-title mb-0 border-0">Rangos de Dividendos (WIN)</span>
          </div>

          <div className="overflow-x-auto">
            <table className="table-custom text-center align-middle">
              <thead>
                <tr>
                  <th style={{ width: "5%" }}>Nro</th>
                  <th style={{ width: "20%" }}>Desde</th>
                  <th style={{ width: "20%" }}>Hasta</th>
                  <th style={{ width: "20%" }}>Tope Pago (DivFijo)</th>
                  <th style={{ width: "17%" }}>Monto Fijo</th>
                  <th style={{ width: "18%" }}>Adicional %</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={`win-${i}`}>
                    <td className="font-bold text-slate-400">{i + 1}</td>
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

          <div className="text-center mt-3 text-slate-400 text-xs uppercase">
            PASOS A SEGUIR: LLENE LA INFORMACIÓN REQUERIDA Y CONFIGURE HASTA 5 PARÁMETROS SUS DIVIDENDOS
          </div>
        </div>

        <div className="footer-actions flex justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="px-4 text-slate-200 border-slate-600 bg-slate-800 hover:bg-slate-700"
            onClick={() => window.location.reload()}
          >
            <RotateCcw className="w-4 h-4 mr-1" /> LIMPIAR
          </Button>
          <Button type="submit" disabled={saveMutation.isPending} size="sm" className="px-5 font-bold bg-amber-400 text-slate-950 hover:bg-amber-500">
            <Save className="w-4 h-4 mr-1" /> {saveMutation.isPending ? "GUARDANDO..." : "GUARDAR CONFIGURACIÓN"}
          </Button>
        </div>
      </form>
    </div>
  );
}
