/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, RefreshCw, Clock, CheckCircle2, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/retiros")({
  head: () => ({
    meta: [
      { title: "Solicitar Retiro — Tabla Fija" },
      {
        name: "description",
        content: "Solicita el retiro de tus fondos a tu banquero asignado y revisa el historial.",
      },
      { property: "og:title", content: "Solicitar Retiro — Tabla Fija" },
      { property: "og:description", content: "Retira tus fondos de forma rápida y segura." },
    ],
  }),
  component: RetirosPage,
});

type RetiroItem = {
  id: string;
  amount: number;
  banco: string;
  telefono: string;
  cedula: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
};

function RetirosPage() {
  const { data: session, isLoading } = useSession();
  const qc = useQueryClient();

  const [amount, setAmount] = useState("");
  const [banco, setBanco] = useState("");
  const [telefono, setTelefono] = useState("");
  const [cedula, setCedula] = useState("");
  const [loading, setLoading] = useState(false);

  const banqueroId = session?.profile?.banquero_id;
  const saldoActual = Number(session?.profile?.balance || 0);

  // Consultar historial de retiros del jugador
  const retirosQ = useQuery({
    queryKey: ["my-retiros", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("retiros")
        .select("*")
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) {
        console.error("Error al cargar retiros:", error);
        return [] as RetiroItem[];
      }
      return data as RetiroItem[];
    },
  });

  const retiros = retirosQ.data ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!session || !banqueroId) {
      toast.error("No tienes un banquero asignado para procesar retiros.");
      return;
    }

    const montoNum = Number(amount);
    if (!montoNum || montoNum <= 0) {
      toast.error("Ingresa un monto válido.");
      return;
    }

    if (montoNum > saldoActual) {
      toast.error("El monto solicitado supera tu saldo disponible.");
      return;
    }

    if (!banco.trim() || !telefono.trim() || !cedula.trim()) {
      toast.error("Por favor completa todos los datos bancarios.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.from("retiros").insert({
      player_id: session.userId,
      banquero_id: banqueroId,
      amount: montoNum,
      banco: banco.trim(),
      telefono: telefono.trim(),
      cedula: cedula.trim(),
      status: "pending",
    });
    setLoading(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("¡Solicitud de retiro enviada con éxito!");
    setAmount("");
    setBanco("");
    setTelefono("");
    setCedula("");
    
    qc.invalidateQueries({ queryKey: ["my-retiros"] });
  }

  if (isLoading || !session?.profile) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Retiros" />

      {/* Botón de Actualizar Superior */}
      <div className="mb-4 flex justify-end">
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={retirosQ.isFetching}
          onClick={() => retirosQ.refetch()}
        >
          <RefreshCw className={`h-4 w-4 ${retirosQ.isFetching ? "animate-spin" : ""}`} />
          {retirosQ.isFetching ? "Actualizando..." : "Actualizar"}
        </Button>
      </div>

      {/* Saldo disponible */}
      <section className="mb-4 rounded-2xl border bg-card p-4">
        <p className="text-xs uppercase text-muted-foreground">Saldo disponible para retirar</p>
        <p className="font-display text-3xl text-primary mt-1">Bs {bs(saldoActual)}</p>
      </section>

      {!banqueroId && (
        <section className="mb-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
          <p className="text-sm text-destructive font-semibold">
            No tienes ningún banquero asignado. Debes unirte con un código de invitación para poder solicitar retiros.
          </p>
        </section>
      )}

      {/* Formulario de solicitud de retiro */}
      {banqueroId && (
        <form onSubmit={handleSubmit} className="mb-5 space-y-3 rounded-2xl border bg-card p-4">
          <h2 className="text-2xl">Solicitar Retiro</h2>
          <p className="text-xs text-muted-foreground">
            Los fondos serán transferidos por tu banquero una vez aprobada la solicitud.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="monto">Monto a retirar (Bs)</Label>
            <Input
              id="monto"
              type="number"
              step="any"
              min="1"
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="banco">Banco de destino</Label>
              <Input
                id="banco"
                placeholder="Ej. Banesco, Mercantil..."
                value={banco}
                onChange={(e) => setBanco(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="telefono">Teléfono de pago móvil</Label>
              <Input
                id="telefono"
                placeholder="0414..."
                inputMode="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cedula">Cédula de identidad</Label>
            <Input
              id="cedula"
              placeholder="V-12345678"
              inputMode="numeric"
              value={cedula}
              onChange={(e) => setCedula(e.target.value)}
              required
            />
          </div>

          <Button type="submit" className="w-full gap-2" disabled={loading || saldoActual <= 0}>
            <ArrowUpRight className="h-4 w-4" />
            {loading ? "Enviando solicitud..." : "Solicitar Retiro"}
          </Button>
        </form>
      )}

      {/* Historial de retiros */}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-2xl mb-3">Mis Solicitudes de Retiro</h2>

        <ul className="space-y-3 divide-y divide-border">
          {retiros.map((r) => {
            const isPending = r.status === "pending";
            const isApproved = r.status === "approved";
            return (
              <li key={r.id} className="pt-3 first:pt-0">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-sm">
                      Retiro: <span className="text-primary font-bold">Bs {bs(Number(r.amount))}</span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {r.banco} · {r.telefono} · C.I: {r.cedula}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div>
                    {isPending && (
                      <span className="flex items-center gap-1 rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-600">
                        <Clock className="h-3.5 w-3.5" /> Pendiente
                      </span>
                    )}
                    {isApproved && (
                      <span className="flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Aprobado
                      </span>
                    )}
                    {!isPending && !isApproved && (
                      <span className="flex items-center gap-1 rounded-full bg-destructive/10 px-2.5 py-1 text-xs font-bold text-destructive">
                        <XCircle className="h-3.5 w-3.5" /> Rechazado
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
          {retiros.length === 0 && (
            <li className="py-6 text-center text-sm text-muted-foreground">
              No has realizado ninguna solicitud de retiro.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
