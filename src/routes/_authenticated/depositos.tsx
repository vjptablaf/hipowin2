/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, PlusCircle, Clock, CheckCircle2, XCircle, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/depositos")({
  component: DepositosPage,
});

function DepositosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);

  // Campos del formulario de Pago Móvil
  const [amount, setAmount] = useState("");
  const [bancoOrigen, setBancoOrigen] = useState("");
  const [telefonoOrigen, setTelefonoOrigen] = useState("");
  const [referencia, setReferencia] = useState("");
  const [bancoDestino, setBancoDestino] = useState("");
  const [telefonoDestino, setTelefonoDestino] = useState("");
  const [cedulaDestino, setCedulaDestino] = useState("");

  const banqueroId = session?.profile?.banquero_id;
  const sinBanquero = session?.role === "jugador" && !banqueroId;

  // Consulta de los depósitos del jugador
  const depositosQ = useQuery({
    queryKey: ["mis-depositos", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("depositos")
        .select("*")
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const depositos = depositosQ.data ?? [];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !banqueroId) {
      toast.error("No tienes un banquero asignado para reportar pagos.");
      return;
    }

    const montoNum = Number(amount);
    if (!montoNum || montoNum <= 0) {
      toast.error("Ingresa un monto válido.");
      return;
    }
    if (!referencia.trim() || referencia.length < 4) {
      toast.error("Ingresa los últimos dígitos o referencia completa del pago móvil.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.from("depositos").insert({
      player_id: session.userId,
      banquero_id: banqueroId,
      amount: montoNum,
      banco_origen: bancoOrigen,
      telefono_origen: telefonoOrigen,
      referencia: referencia.trim(),
      banco_destino: bancoDestino || "Principal",
      telefono_destino: telefonoDestino || "N/D",
      cedula_destino: cedulaDestino || "N/D",
      status: "pending",
    });
    setLoading(false);

    if (error) {
      if (error.code === "23505") {
        toast.error("Este número de referencia ya fue reportado anteriormente.");
      } else {
        toast.error(error.message);
      }
      return;
    }

    toast.success("¡Depósito reportado con éxito! Esperando aprobación del banquero.");
    setAmount("");
    setReferencia("");
    setTelefonoOrigen("");
    qc.invalidateQueries({ queryKey: ["mis-depositos"] });
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Reportar Depósito" />

      {/* Barra superior con Volver y Actualizar */}
      <div className="mb-4 flex items-center justify-between">
        <Button variant="ghost" size="sm" asChild className="gap-2 pl-0">
          <Link to="/pizarra">
            <ArrowLeft className="h-4 w-4" /> Volver a la Pizarra
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={depositosQ.isFetching}
          onClick={() => depositosQ.refetch()}
        >
          <RefreshCw className={`h-4 w-4 ${depositosQ.isFetching ? "animate-spin" : ""}`} />
          {depositosQ.isFetching ? "Actualizando..." : "Actualizar"}
        </Button>
      </div>

      {sinBanquero ? (
        <section className="rounded-2xl border border-primary/40 bg-card p-5 text-center">
          <p className="text-sm text-muted-foreground">
            Debes vincularte con un banquero primero para poder reportar pagos y recargar saldo.
          </p>
          <Button asChild className="mt-3">
            <Link to="/vincular">Vincularme con un banquero</Link>
          </Button>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Formulario de Reporte */}
          <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <PlusCircle className="h-5 w-5 text-primary" /> Datos del Pago Móvil
            </h2>
            <p className="text-xs text-muted-foreground">
              Realiza el pago móvil a los datos de tu banquero e introduce la información del comprobante.
            </p>

            <div className="space-y-3">
              <div>
                <Label htmlFor="amount">Monto pagado (Bs)</Label>
                <Input
                  id="amount"
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="bancoOrigen">Tu Banco Emisor</Label>
                  <Input
                    id="bancoOrigen"
                    placeholder="Ej. Banesco, Mercantil..."
                    value={bancoOrigen}
                    onChange={(e) => setBancoOrigen(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="telefonoOrigen">Tu Teléfono</Label>
                  <Input
                    id="telefonoOrigen"
                    placeholder="0412..."
                    value={telefonoOrigen}
                    onChange={(e) => setTelefonoOrigen(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="referencia">Nro. de Referencia (últimos dígitos o completa)</Label>
                <Input
                  id="referencia"
                  placeholder="Ej. 1234"
                  value={referencia}
                  onChange={(e) => setReferencia(e.target.value)}
                  required
                />
              </div>
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Enviando reporte..." : "Reportar Pago Móvil"}
            </Button>
          </form>

          {/* Historial de Depósitos */}
          <section className="rounded-2xl border bg-card p-5 shadow-sm">
            <h3 className="text-lg font-bold mb-3">Mis Depósitos Reportados</h3>
            <div className="divide-y divide-border overflow-hidden rounded-xl border">
              {depositos.map((dep) => {
                const isPending = dep.status === "pending";
                const isApproved = dep.status === "approved";
                return (
                  <div key={dep.id} className="flex items-center justify-between p-3 text-sm">
                    <div>
                      <p className="font-semibold">Bs {bs(dep.amount)}</p>
                      <p className="text-xs text-muted-foreground">
                        Ref: {dep.referencia} · {dep.banco_origen}
                      </p>
                    </div>
                    <div>
                      {isPending && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-500 bg-amber-500/10 px-2.5 py-1 rounded-full">
                          <Clock className="h-3.5 w-3.5" /> Pendiente
                        </span>
                      )}
                      {isApproved && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary bg-primary/10 px-2.5 py-1 rounded-full">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Aprobado
                        </span>
                      )}
                      {!isPending && !isApproved && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-destructive bg-destructive/10 px-2.5 py-1 rounded-full">
                          <XCircle className="h-3.5 w-3.5" /> Rechazado
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {depositos.length === 0 && (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  No has reportado ningún depósito todavía.
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
