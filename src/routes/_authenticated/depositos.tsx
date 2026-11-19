/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, PlusCircle, Clock, CheckCircle2, XCircle, RefreshCw, Wallet } from "lucide-react";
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

function esEstadoAprobado(item: any): boolean {
  const est = String(item?.status ?? item?.estado ?? "").toLowerCase().trim();
  return est === "approved";
}

function formatearMascaraInput(val: string): string {
  const limpio = val.replace(/\D/g, "");
  if (!limpio) return "";
  const numero = Number(limpio) / 100;
  return new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numero);
}

function parsearMascaraInput(val: string): number {
  if (!val) return 0;
  const limpio = val.replace(/\./g, "").replace(",", ".");
  const num = Number(limpio);
  return Number.isFinite(num) ? num : 0;
}

function DepositosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const [loading, setLoading] = useState(false);

  // Campos del formulario de Pago Móvil con máscara optimizada
  const [amountStr, setAmountStr] = useState("");
  const [bancoOrigen, setBancoOrigen] = useState("");
  const [telefonoOrigen, setTelefonoOrigen] = useState("");
  const [referencia, setReferencia] = useState("");
  const [bancoDestino, setBancoDestino] = useState("");
  const [telefonoDestino, setTelefonoDestino] = useState("");
  const [cedulaDestino, setCedulaDestino] = useState("");

  const userId = session?.userId || session?.profile?.id;
  const banqueroId = session?.profile?.banquero_id;
  const sinBanquero = session?.role === "jugador" && !banqueroId;

  // Saldo real: solo refleja movimientos/depósitos con estado === "approved"
  const saldoAprobadoQ = useQuery({
    queryKey: ["depositos-saldo-aprobado", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      if (!userId) return 0;
      const { data: prof, error: profErr } = await supabase
        .from("profiles")
        .select("balance")
        .eq("id", userId)
        .maybeSingle();

      if (profErr) {
        console.error("Error consultando saldo del perfil:", profErr);
        return Number(session?.profile?.balance || 0);
      }

      const { data: movs, error: movErr } = await supabase
        .from("movimientos")
        .select("tipo, sub_tipo, monto, estado")
        .eq("player_id", userId);

      if (!movErr && Array.isArray(movs)) {
        const depositosNoAprobados = movs
          .filter((m: any) => {
            const tipo = String(m?.tipo || "").toLowerCase();
            const subTipo = String(m?.sub_tipo || "").toLowerCase();
            const esDep = subTipo === "deposito" || tipo.includes("deposito") || tipo.includes("reembolso");
            return esDep && !esEstadoAprobado(m);
          })
          .reduce((acc: number, m: any) => acc + Math.abs(Number(m?.monto || 0)), 0);

        const baseBalance = Number(prof?.balance ?? session?.profile?.balance ?? 0);
        return Math.max(0, baseBalance - depositosNoAprobados);
      }

      return Number(prof?.balance ?? session?.profile?.balance ?? 0);
    },
  });

  const saldoAprobado =
    saldoAprobadoQ.data !== undefined
      ? Number(saldoAprobadoQ.data)
      : Number(session?.profile?.balance || 0);

  // Consulta de los depósitos del jugador
  const depositosQ = useQuery({
    queryKey: ["mis-depositos", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("depositos")
        .select("*")
        .eq("player_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const depositos = depositosQ.data ?? [];

  async function handleActualizar() {
    await Promise.all([depositosQ.refetch(), saldoAprobadoQ.refetch()]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!session || !userId || !banqueroId) {
      toast.error("No tienes un banquero asignado para reportar pagos.");
      return;
    }

    const montoNum = parsearMascaraInput(amountStr);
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
      player_id: userId,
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
    setAmountStr("");
    setReferencia("");
    setTelefonoOrigen("");
    qc.invalidateQueries({ queryKey: ["mis-depositos"] });
    qc.invalidateQueries({ queryKey: ["depositos-saldo-aprobado"] });
  }

  const estaRefrescando = depositosQ.isFetching || saldoAprobadoQ.isFetching;

  return (
    <div className="min-h-screen bg-black text-white p-3 sm:p-5">
      <main className="mx-auto w-full max-w-xl px-2 pb-24 pt-2">
        <AppNav title="Reportar Depósito" />

        {/* Barra superior con Volver y Actualizar */}
        <div className="mb-5 flex items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            asChild
            className="h-10 px-3.5 text-xs font-black uppercase tracking-wider bg-black text-amber-400 border-2 border-amber-500/60 hover:bg-amber-950/40 shadow-[0_0_12px_rgba(245,158,11,0.2)] rounded-xl transition-all"
          >
            <Link to="/pizarra">
              <ArrowLeft className="h-4 w-4 mr-1.5" /> Volver a la Pizarra
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-10 px-4 border-2 border-amber-500/50 bg-[#0a0603] text-amber-400 hover:bg-amber-950/40 hover:border-amber-400 active:scale-95 transition-all font-black text-xs rounded-xl shadow-[0_0_10px_rgba(245,158,11,0.15)]"
            disabled={estaRefrescando}
            onClick={handleActualizar}
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${estaRefrescando ? "animate-spin" : ""}`} />
            {estaRefrescando ? "Actualizando..." : "Actualizar"}
          </Button>
        </div>

        {sinBanquero ? (
          <section className="rounded-2xl border-2 border-amber-500/50 bg-[#0a0603] p-6 text-center shadow-[0_0_20px_rgba(245,158,11,0.2)]">
            <p className="text-sm font-bold text-zinc-200">
              Debes vincularte con un banquero primero para poder reportar pagos y recargar saldo.
            </p>
            <Button
              asChild
              className="mt-4 w-full h-14 bg-amber-500 text-black font-black text-sm uppercase tracking-wider hover:bg-amber-400 active:scale-[0.98] transition-all rounded-2xl shadow-[0_0_20px_rgba(245,158,11,0.4)]"
            >
              <Link to="/vincular">Vincularme con un banquero</Link>
            </Button>
          </section>
        ) : (
          <div className="space-y-6">
            {/* Formulario de Reporte optimizado para mayores */}
            <form
              onSubmit={handleSubmit}
              className="space-y-5 rounded-3xl border-2 border-amber-500/60 bg-[#0a0603] p-5 sm:p-7 shadow-[0_0_25px_rgba(245,158,11,0.2)]"
            >
              <div className="border-b border-amber-500/30 pb-3">
                <h2 className="text-lg sm:text-xl font-black text-amber-400 flex items-center gap-2 uppercase tracking-wide">
                  <PlusCircle className="h-6 w-6 text-amber-400" /> Datos del Pago Móvil
                </h2>
                <p className="text-xs text-zinc-300 font-bold mt-1">
                  Realiza el pago móvil a los datos de tu banquero e introduce la información del comprobante con claridad.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <Label htmlFor="amount" className="text-xs font-black text-amber-400 uppercase tracking-wider mb-2 block">
                    Monto pagado (Bs.) *
                  </Label>
                  <div className="relative">
                    <Input
                      id="amount"
                      type="text"
                      inputMode="numeric"
                      placeholder="0,00"
                      value={amountStr}
                      onChange={(e) => setAmountStr(formatearMascaraInput(e.target.value))}
                      required
                      className="h-14 bg-black border-2 border-amber-500/80 text-amber-400 font-mono text-xl font-black placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-2xl px-4"
                    />
                    <Wallet className="absolute right-4 top-1/2 -translate-y-1/2 h-5 w-5 text-amber-400 pointer-events-none" />
                  </div>
                  <span className="text-[11px] text-zinc-400 font-bold mt-1 block">
                    Escribe los números y el sistema acomodará los céntimos automáticamente.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <Label htmlFor="bancoOrigen" className="text-xs font-black text-amber-400 uppercase tracking-wider mb-2 block">
                      Tu Banco Emisor *
                    </Label>
                    <Input
                      id="bancoOrigen"
                      placeholder="Ej. Banesco, Mercantil..."
                      value={bancoOrigen}
                      onChange={(e) => setBancoOrigen(e.target.value)}
                      required
                      className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-base placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4"
                    />
                  </div>
                  <div>
                    <Label htmlFor="telefonoOrigen" className="text-xs font-black text-amber-400 uppercase tracking-wider mb-2 block">
                      Tu Teléfono *
                    </Label>
                    <Input
                      id="telefonoOrigen"
                      type="tel"
                      placeholder="0412..."
                      value={telefonoOrigen}
                      onChange={(e) => setTelefonoOrigen(e.target.value)}
                      required
                      className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-base placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="referencia" className="text-xs font-black text-amber-400 uppercase tracking-wider mb-2 block">
                    Nro. de Referencia (últimos 4 dígitos o completa) *
                  </Label>
                  <Input
                    id="referencia"
                    type="text"
                    inputMode="numeric"
                    placeholder="Ej. 1234"
                    value={referencia}
                    onChange={(e) => setReferencia(e.target.value)}
                    required
                    className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-lg placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4 font-mono tracking-wider"
                  />
                </div>
              </div>

              <Button
                type="submit"
                className="w-full h-15 mt-2 bg-amber-500 text-black font-black text-base uppercase tracking-wider hover:bg-amber-400 active:scale-[0.98] transition-all rounded-2xl shadow-[0_0_25px_rgba(245,158,11,0.5)]"
                disabled={loading}
              >
                {loading ? "Enviando reporte..." : "Reportar Pago Móvil"}
              </Button>
            </form>

            {/* Historial de Depósitos */}
            <section className="rounded-3xl border-2 border-amber-500/40 bg-[#060a08] p-5 sm:p-6 shadow-md">
              <h3 className="text-base sm:text-lg font-black text-amber-400 uppercase tracking-wide mb-4">
                Mis Depósitos Reportados
              </h3>
              <div className="divide-y divide-zinc-800 overflow-hidden rounded-2xl border-2 border-zinc-800 bg-black/60">
                {depositos.map((dep) => {
                  const isPending = dep.status === "pending";
                  const isApproved = esEstadoAprobado(dep);
                  return (
                    <div key={dep.id} className="flex items-center justify-between p-4 text-sm hover:bg-zinc-900/60 transition-colors">
                      <div>
                        <p className="font-mono font-black text-white text-lg">Bs. {bs(dep.amount)}</p>
                        <p className="text-xs text-zinc-300 font-bold mt-0.5">
                          Ref: <span className="text-amber-400 font-mono font-black text-sm">{dep.referencia}</span> · <span className="uppercase text-zinc-400">{dep.banco_origen}</span>
                        </p>
                      </div>
                      <div>
                        {isPending && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-400 bg-amber-500/15 border-2 border-amber-500/40 px-3.5 py-1.5 rounded-full uppercase">
                            <Clock className="h-4 w-4" /> Pendiente
                          </span>
                        )}
                        {isApproved && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#00ff66] bg-[#00ff66]/15 border-2 border-[#00ff66]/40 px-3.5 py-1.5 rounded-full uppercase shadow-[0_0_10px_rgba(0,255,102,0.2)]">
                            <CheckCircle2 className="h-4 w-4" /> Aprobado
                          </span>
                        )}
                        {!isPending && !isApproved && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-black text-red-400 bg-red-500/15 border-2 border-red-500/40 px-3.5 py-1.5 rounded-full uppercase">
                            <XCircle className="h-4 w-4" /> Rechazado
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
                {depositos.length === 0 && (
                  <p className="p-8 text-center text-xs font-bold text-zinc-400">
                    No has reportado ningún depósito todavía.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
