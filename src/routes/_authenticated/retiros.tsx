/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpRight, RefreshCw, Clock, CheckCircle2, XCircle, Wallet } from "lucide-react";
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

function RetirosPage() {
  const { data: session, isLoading } = useSession();
  const qc = useQueryClient();

  const [amountStr, setAmountStr] = useState("");
  const [banco, setBanco] = useState("");
  const [telefono, setTelefono] = useState("");
  const [cedula, setCedula] = useState("");
  const [loading, setLoading] = useState(false);

  const userId = session?.userId || session?.profile?.id;
  const banqueroId = session?.profile?.banquero_id;

  // Consultar saldo real del jugador en profiles (solo refleja aprobaciones/liquidaciones aplicadas al balance)
  const saldoQ = useQuery({
    queryKey: ["retiros-saldo-aprobado", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data: prof, error: profErr } = await supabase
        .from("profiles")
        .select("balance")
        .eq("id", userId)
        .maybeSingle();

      if (profErr) {
        console.error("Error al consultar saldo del perfil:", profErr);
        return Number(session?.profile?.balance || 0);
      }

      const { data: movs, error: movErr } = await supabase
        .from("movimientos")
        .select("tipo, sub_tipo, monto, estado")
        .eq("player_id", userId);

      if (!movErr && Array.isArray(movs)) {
        const retirosNoAprobados = movs
          .filter((m: any) => {
            const tipo = String(m?.tipo || "").toLowerCase();
            const subTipo = String(m?.sub_tipo || "").toLowerCase();
            const esRet = subTipo === "retiro" || tipo.includes("retiro");
            return esRet && !esEstadoAprobado(m);
          })
          .reduce((acc: number, m: any) => acc + Math.abs(Number(m?.monto || 0)), 0);

        const baseBalance = Number(prof?.balance ?? session?.profile?.balance ?? 0);
        return baseBalance + retirosNoAprobados;
      }

      return Number(prof?.balance ?? session?.profile?.balance ?? 0);
    },
  });

  const saldoActual =
    saldoQ.data !== undefined
      ? Number(saldoQ.data)
      : Number(session?.profile?.balance || 0);

  // Consultar historial de retiros del jugador
  const retirosQ = useQuery({
    queryKey: ["my-retiros", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("retiros")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: false });
      if (error) {
        console.error("Error al cargar retiros:", error);
        return [] as RetiroItem[];
      }
      return data as RetiroItem[];
    },
  });

  const retiros = retirosQ.data ?? [];

  async function handleActualizar() {
    await Promise.all([retirosQ.refetch(), saldoQ.refetch()]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!session || !userId || !banqueroId) {
      toast.error("No tienes un banquero asignado para procesar retiros.");
      return;
    }

    const montoNum = parsearMascaraInput(amountStr);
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
      player_id: userId,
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
    setAmountStr("");
    setBanco("");
    setTelefono("");
    setCedula("");

    qc.invalidateQueries({ queryKey: ["my-retiros"] });
    qc.invalidateQueries({ queryKey: ["retiros-saldo-aprobado"] });
  }

  if (isLoading || !session?.profile) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] bg-black text-amber-400">
        <RefreshCw className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  const estaRefrescando = retirosQ.isFetching || saldoQ.isFetching;

  return (
    <div className="min-h-screen bg-black text-white p-3 sm:p-5">
      <main className="mx-auto w-full max-w-xl px-2 pb-24 pt-2">
        <AppNav title="Retiros" />

        {/* Botón de Actualizar Superior */}
        <div className="mb-4 flex justify-end">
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

        {/* Saldo disponible */}
        <section className="mb-5 rounded-3xl border-2 border-amber-500/50 bg-[#0a0603] p-5 sm:p-6 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
          <p className="text-xs uppercase font-black tracking-wider text-zinc-300">
            Saldo disponible para retirar
          </p>
          <p className="font-display text-3xl sm:text-4xl font-black text-amber-400 mt-1.5 drop-shadow-[0_0_10px_rgba(245,158,11,0.5)]">
            Bs. {bs(saldoActual)}
          </p>
        </section>

        {!banqueroId && (
          <section className="mb-5 rounded-2xl border-2 border-red-500/50 bg-red-950/40 p-4 shadow-[0_0_15px_rgba(239,68,68,0.2)]">
            <p className="text-sm text-red-400 font-bold leading-relaxed text-center">
              No tienes ningún banquero asignado. Debes unirte con un código de invitación para poder solicitar retiros.
            </p>
          </section>
        )}

        {/* Formulario de solicitud de retiro optimizado */}
        {banqueroId && (
          <form
            onSubmit={handleSubmit}
            className="mb-6 space-y-5 rounded-3xl border-2 border-amber-500/60 bg-[#0a0603] p-5 sm:p-7 shadow-[0_0_25px_rgba(245,158,11,0.2)]"
          >
            <div className="border-b border-amber-500/30 pb-3">
              <h2 className="text-xl font-black text-amber-400 uppercase tracking-wide">Solicitar Retiro</h2>
              <p className="text-xs text-zinc-300 font-bold mt-1">
                Los fondos serán transferidos por tu banquero una vez aprobada la solicitud.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="monto" className="text-xs font-black text-amber-400 uppercase tracking-wider block">
                Monto a retirar (Bs.) *
              </Label>
              <div className="relative">
                <Input
                  id="monto"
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="banco" className="text-xs font-black text-amber-400 uppercase tracking-wider block">
                  Banco de destino *
                </Label>
                <Input
                  id="banco"
                  placeholder="Ej. Banesco, Mercantil..."
                  value={banco}
                  onChange={(e) => setBanco(e.target.value)}
                  required
                  className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-base placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="telefono" className="text-xs font-black text-amber-400 uppercase tracking-wider block">
                  Teléfono de pago móvil *
                </Label>
                <Input
                  id="telefono"
                  placeholder="0414..."
                  inputMode="tel"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  required
                  className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-base placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cedula" className="text-xs font-black text-amber-400 uppercase tracking-wider block">
                Cédula de identidad *
              </Label>
              <Input
                id="cedula"
                placeholder="V-12345678"
                inputMode="numeric"
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
                required
                className="h-13 bg-black border-2 border-amber-500/50 text-white font-black text-lg placeholder:text-zinc-600 focus:border-amber-400 focus:ring-1 focus:ring-amber-400 rounded-xl px-4 font-mono tracking-wider"
              />
            </div>

            <Button
              type="submit"
              className="w-full h-15 mt-2 gap-2 bg-amber-500 text-black font-black text-base uppercase tracking-wider hover:bg-amber-400 active:scale-[0.98] transition-all rounded-2xl shadow-[0_0_25px_rgba(245,158,11,0.5)]"
              disabled={loading || saldoActual <= 0}
            >
              <ArrowUpRight className="h-6 w-6 stroke-[2.5]" />
              {loading ? "Enviando solicitud..." : "Solicitar Retiro"}
            </Button>
          </form>
        )}

        {/* Historial de retiros */}
        <section className="rounded-3xl border-2 border-amber-500/40 bg-[#060a08] p-5 sm:p-6 shadow-md">
          <h2 className="text-base sm:text-lg font-black text-amber-400 uppercase tracking-wide mb-4">
            Mis Solicitudes de Retiro
          </h2>

          <ul className="space-y-3 divide-y divide-zinc-800">
            {retiros.map((r) => {
              const isPending = r.status === "pending";
              const isApproved = r.status === "approved";
              return (
                <li key={r.id} className="pt-4 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-black text-white text-lg">
                        Bs. {bs(Number(r.amount))}
                      </p>
                      <p className="text-xs text-zinc-300 font-bold mt-0.5">
                        <span className="uppercase text-amber-400">{r.banco}</span> · <span className="font-mono">{r.telefono}</span> · C.I: <span className="font-mono">{r.cedula}</span>
                      </p>
                      <p className="text-[10px] text-zinc-400 mt-1 font-mono">
                        {new Date(r.created_at).toLocaleString()}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {isPending && (
                        <span className="flex items-center gap-1.5 rounded-full bg-amber-500/15 border-2 border-amber-500/40 px-3.5 py-1.5 text-xs font-black text-amber-400 uppercase">
                          <Clock className="h-4 w-4" /> Pendiente
                        </span>
                      )}
                      {isApproved && (
                        <span className="flex items-center gap-1.5 rounded-full bg-[#00ff66]/15 border-2 border-[#00ff66]/40 px-3.5 py-1.5 text-xs font-black text-[#00ff66] uppercase shadow-[0_0_10px_rgba(0,255,102,0.2)]">
                          <CheckCircle2 className="h-4 w-4" /> Aprobado
                        </span>
                      )}
                      {!isPending && !isApproved && (
                        <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 border-2 border-red-500/40 px-3.5 py-1.5 text-xs font-black text-red-400 uppercase">
                          <XCircle className="h-4 w-4" /> Rechazado
                        </span>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
            {retiros.length === 0 && (
              <li className="py-8 text-center text-xs font-bold text-zinc-400">
                No has realizado ninguna solicitud de retiro.
              </li>
            )}
          </ul>
        </section>
      </main>
    </div>
  );
}
