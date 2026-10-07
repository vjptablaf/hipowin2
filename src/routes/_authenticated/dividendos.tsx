import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Save } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dividendos")({
  head: () => ({
    meta: [
      { title: "Configurar Dividendos" },
      { name: "description", content: "Dividendos y porcentajes por hipódromo." },
    ],
  }),
  component: DividendosPage,
});

type Hipodromo = {
  idhip: string;
  nomhip: string;
  porc_retener: number;
  porc_primer_lugar: number;
  porc_segundo_lugar: number;
  porc_tercer_lugar: number;
  porc_acumulado: number;
  divmax: number;
  cos_bol: number;
  empate: number;
  tipo: number;
};

type CampoNum =
  | "porc_retener"
  | "porc_primer_lugar"
  | "porc_segundo_lugar"
  | "porc_tercer_lugar"
  | "porc_acumulado"
  | "divmax"
  | "cos_bol"
  | "empate"
  | "tipo";

const CAMPOS: { key: CampoNum; label: string; step?: string }[] = [
  { key: "porc_retener", label: "% Retener", step: "0.01" },
  { key: "porc_primer_lugar", label: "% 1er lugar", step: "0.01" },
  { key: "porc_segundo_lugar", label: "% 2do lugar", step: "0.01" },
  { key: "porc_tercer_lugar", label: "% 3er lugar", step: "0.01" },
  { key: "porc_acumulado", label: "% Acumulado", step: "0.01" },
  { key: "divmax", label: "Dividendo máximo", step: "0.01" },
  { key: "cos_bol", label: "Costo en Bs", step: "0.01" },
  { key: "empate", label: "Empate", step: "0.01" },
  { key: "tipo", label: "Tipo" },
];

function DividendosPage() {
  const { isAdmin, loading } = useAuth();
  const qc = useQueryClient();
  const [selectedHip, setSelectedHip] = useState<string>("");

  const { data: hipodromos = [] } = useQuery({
    queryKey: ["dividendos-hipodromos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("hipodromos")
        .select(
          "idhip, nomhip, porc_retener, porc_primer_lugar, porc_segundo_lugar, porc_tercer_lugar, porc_acumulado, divmax, cos_bol, empate, tipo",
        )
        .order("nomhip");
      if (error) throw error;
      return data as Hipodromo[];
    },
  });

  const actual = hipodromos.find((h) => h.idhip === selectedHip) ?? null;

  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!actual) return;
    const o: Record<string, string> = {};
    CAMPOS.forEach((c) => {
      o[c.key] = String(actual[c.key] ?? 0);
    });
    setValues(o);
  }, [actual?.idhip, actual]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveMutation = useMutation({
    mutationFn: async () => {
      const update: Partial<Hipodromo> = {};
      CAMPOS.forEach((c) => {
        update[c.key] = Number(values[c.key] || 0);
      });
      const { error } = await supabase
        .from("hipodromos")
        .update(update)
        .eq("idhip", selectedHip);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dividendos-hipodromos"] });
      toast.success("Dividendos guardados");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (loading) return <div className="p-4 text-muted-foreground">Cargando…</div>;
  if (!isAdmin) return <div className="p-4 text-destructive">No tienes permiso para ver esta sección.</div>;

  return (
    <div className="container mx-auto max-w-3xl space-y-4 p-4">
      <div>
        <h1 className="text-2xl font-bold">Configuración de dividendos</h1>
        <p className="text-sm text-muted-foreground">
          Define los porcentajes y dividendos por hipódromo.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Seleccionar hipódromo</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {hipodromos.map((h) => (
              <Button
                key={h.idhip}
                variant={selectedHip === h.idhip ? "default" : "outline"}
                onClick={() => setSelectedHip(h.idhip)}
              >
                {h.nomhip.trim()}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {actual && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">{actual.nomhip.trim()} ({actual.idhip})</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid grid-cols-2 gap-3 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate();
              }}
            >
              {CAMPOS.map((c) => (
                <div key={c.key} className="space-y-1">
                  <Label htmlFor={`div-${c.key}`} className="text-xs">
                    {c.label}
                  </Label>
                  <Input
                    id={`div-${c.key}`}
                    type="number"
                    step={c.step ?? "1"}
                    value={values[c.key] ?? ""}
                    onChange={(e) =>
                      setValues((p) => ({ ...p, [c.key]: e.target.value }))
                    }
                  />
                </div>
              ))}
              <div className="col-span-2 sm:col-span-3">
                <Button type="submit" disabled={saveMutation.isPending} className="w-full sm:w-auto">
                  <Save className="mr-2 h-4 w-4" />
                  {saveMutation.isPending ? "Guardando…" : "Guardar dividendos"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
