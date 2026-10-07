import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Award } from "lucide-react";

export const Route = createFileRoute("/_authenticated/apuestas-hipicas")({
  head: () => ({
    meta: [
      { title: "Apostar — Programa Hípico" },
      { name: "description", content: "Jugadas sobre el programa hípico del día." },
    ],
  }),
  component: ApuestasHipicasPage,
});

function todayISO() {
  const c = new Date().toLocaleString("en-US", { timeZone: "America/Caracas" });
  const d = new Date(c);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type ProgramaRow = {
  idprog: number;
  idhip: string;
  carrera: number;
  hora: string | null;
};

type Ejemplar = {
  nroejem: string;
  nombreeje: string | null;
  ret_ok: boolean;
  bloquea_ok: boolean;
  divgan: number;
  divplace: number;
  divshow: number;
};

type TipoApuesta = "gan" | "place" | "show";

const TIPO_LABEL: Record<TipoApuesta, string> = {
  gan: "Ganador (GAN)",
  place: "Place (2º)",
  show: "Show (3º)",
};

const TIPO_DIV: Record<TipoApuesta, (e: Ejemplar) => number> = {
  gan: (e) => Number(e.divgan ?? 0),
  place: (e) => Number(e.divplace ?? 0),
  show: (e) => Number(e.divshow ?? 0),
};

function ApuestasHipicasPage() {
  const { isAdmin, loading: authLoading } = useAuth();
  const [fecha] = useState(() => todayISO());
  const [selectedHip, setSelectedHip] = useState<string | null>(null);
  const [selectedCarrera, setSelectedCarrera] = useState<ProgramaRow | null>(null);
  const [selectedEjemplar, setSelectedEjemplar] = useState<Ejemplar | null>(null);
  const [tipo, setTipo] = useState<TipoApuesta>("gan");
  const [monto, setMonto] = useState("");

  // 1. Hipódromos con programa hoy
  const { data: hipodromos = [] } = useQuery({
    queryKey: ["apuestas-hipodromos", fecha],
    queryFn: async () => {
      const { data: progs } = await supabase
        .from("programa")
        .select("idhip")
        .eq("fecha", fecha);
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (ids.length === 0) return [] as { idhip: string; nomhip: string }[];
      const { data } = await supabase
        .from("hipodromos")
        .select("idhip, nomhip")
        .in("idhip", ids);
      return (data ?? []) as { idhip: string; nomhip: string }[];
    },
  });

  // 2. Carreras del día para el hipódromo
  const { data: carreras = [] } = useQuery({
    enabled: !!selectedHip,
    queryKey: ["apuestas-carreras", selectedHip, fecha],
    queryFn: async () => {
      const { data } = await supabase
        .from("programa")
        .select("idprog, idhip, carrera, hora")
        .eq("idhip", selectedHip!)
        .eq("fecha", fecha)
        .order("carrera", { ascending: true });
      return (data ?? []) as ProgramaRow[];
    },
  });

  // 3. Ejemplares de la carrera
  const { data: ejemplares = [] } = useQuery({
    enabled: !!selectedCarrera,
    queryKey: ["apuestas-ejemplares", selectedCarrera?.idprog],
    queryFn: async () => {
      const { data } = await supabase
        .from("detprog")
        .select("nroejem, nombreeje, ret_ok, bloquea_ok, divgan, divplace, divshow")
        .eq("idprog", selectedCarrera!.idprog);
      return ((data ?? []) as Ejemplar[]).sort(
        (a, b) => Number(a.nroejem) - Number(b.nroejem),
      );
    },
  });

  const div = selectedEjemplar ? TIPO_DIV[tipo](selectedEjemplar) : 0;
  const montoNum = Number(monto || 0);
  const pagoPotencial = montoNum > 0 && div > 0 ? montoNum * div : 0;

  if (authLoading) return <div className="p-4 text-muted-foreground">Cargando…</div>;
  if (!isAdmin) return <div className="p-4 text-destructive">Acceso restringido.</div>;

  return (
    <div className="container mx-auto max-w-3xl space-y-6 p-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Award className="h-6 w-6 text-primary" /> Apostar — Programa Hípico
        </h1>
        <p className="text-sm text-muted-foreground">
          Elige la carrera del programa de hoy y calcula tu jugada ({fecha}).
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">1. Seleccionar Hipódromo</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {hipodromos.length === 0 && (
              <span className="text-sm text-muted-foreground">
                No hay programa para hoy ({fecha}).
              </span>
            )}
            {hipodromos.map((h) => (
              <Button
                key={h.idhip}
                variant={selectedHip === h.idhip ? "default" : "outline"}
                onClick={() => {
                  setSelectedHip(h.idhip);
                  setSelectedCarrera(null);
                  setSelectedEjemplar(null);
                }}
              >
                {h.nomhip}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {selectedHip && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">2. Seleccionar Carrera</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {carreras.map((c) => (
                <Button
                  key={c.idprog}
                  variant={selectedCarrera?.idprog === c.idprog ? "default" : "outline"}
                  onClick={() => {
                    setSelectedCarrera(c);
                    setSelectedEjemplar(null);
                  }}
                >
                  {c.carrera}ª {c.hora ? `· ${c.hora}` : ""}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {selectedCarrera && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              3. Ejemplares — Carrera {selectedCarrera.carrera}ª
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {ejemplares.map((e) => {
                const activo = !e.ret_ok && !e.bloquea_ok;
                return (
                  <button
                    key={e.nroejem}
                    disabled={!activo}
                    onClick={() => setSelectedEjemplar(e)}
                    className={`flex flex-col items-center justify-center rounded-xl border p-3 transition-all ${
                      selectedEjemplar?.nroejem === e.nroejem
                        ? "border-primary bg-primary/10"
                        : activo
                          ? "border-border bg-card"
                          : "border-destructive/30 bg-destructive/10 opacity-60"
                    }`}
                  >
                    <span className="font-mono text-xl font-bold">{e.nroejem}</span>
                    <span className="mt-1 w-full truncate text-center text-xs font-medium">
                      {e.nombreeje || "Sin nombre"}
                    </span>
                    <span className="mt-1 text-[10px] font-semibold uppercase text-muted-foreground">
                      GAN {Number(e.divgan ?? 0).toFixed(2)}
                    </span>
                    {!activo && (
                      <span className="text-[10px] font-bold uppercase text-destructive">
                        {e.ret_ok ? "Retirado" : "Bloqueado"}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {selectedEjemplar && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              4. Tu jugada — Nº {selectedEjemplar.nroejem}{" "}
              {selectedEjemplar.nombreeje}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label>Tipo de apuesta</Label>
              <div className="flex flex-wrap gap-2">
                {(["gan", "place", "show"] as TipoApuesta[]).map((t) => (
                  <Button
                    key={t}
                    size="sm"
                    variant={tipo === t ? "default" : "outline"}
                    onClick={() => setTipo(t)}
                  >
                    {TIPO_LABEL[t]}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="monto-apuesta">Monto de la jugada (Bs)</Label>
              <Input
                id="monto-apuesta"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder="0,00"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
              />
            </div>

            <div className="rounded-lg border bg-muted/40 p-4 text-center">
              <p className="text-xs uppercase tracking-widest text-muted-foreground">
                Pago potencial
              </p>
              <p className="mt-1 font-display text-4xl font-bold text-primary">
                Bs {pagoPotencial.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {montoNum.toLocaleString("es-VE", { minimumFractionDigits: 2 })} × dividend{" "}
                {div.toFixed(2)} ({TIPO_LABEL[tipo]})
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
