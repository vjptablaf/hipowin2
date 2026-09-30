/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RefreshCw, ArrowDownLeft, ArrowUpRight, Ticket as TicketIcon, History, CheckCircle2, XCircle, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/movimientos")({
  head: () => ({
    meta: [
      { title: "Historial de Movimientos — Tabla Fija" },
      {
        name: "description",
        content: "Revisa todos tus depósitos, retiros y jugadas con el estado actual y tu saldo.",
      },
    ],
  }),
  component: MovimientosPage,
});

type Movimiento = {
  id: string;
  tipo: "deposito" | "retiro" | "jugada";
  monto: number;
  descripcion: string;
  estado: "approved" | "pending" | "rejected" | "won" | "lost" | "cancelled";
  fecha: string;
};

function MovimientosPage() {
  const { data: session, isLoading } = useSession();
  const [filtro, setFiltro] = useState<"todos" | "deposito" | "retiro" | "jugada">("todos");

  // Consultar depósitos, retiros y tickets del usuario de forma unificada
  const movimientosQ = useQuery({
    queryKey: ["all-movimientos", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const userId = session!.userId;

      // 1. Depósitos del usuario
      const { data: depositos } = await supabase
        .from("depositos")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: false });

      // 2. Retiros del usuario
      const { data: retiros } = await supabase
        .from("retiros")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: false });

      // 3. Tickets / Jugadas del usuario con su respectivo caballo
      const { data: tickets } = await supabase
        .from("tickets")
        .select("*, horses:horse_id (number, name)")
        .eq("player_id", userId)
        .order("created_at", { ascending: false });

      const lista: Movimiento[] = [];

      // Mapear depósitos
      (depositos ?? []).forEach((d) => {
        lista.push({
          id: `dep-${d.id}`,
          tipo: "deposito",
          monto: Number(d.amount),
          descripcion: `Depósito (Ref: ${d.referencia})`,
          estado: d.status,
          fecha: d.created_at,
        });
      });

      // Mapear retiros
      (retiros ?? []).forEach((r) => {
        lista.push({
          id: `ret-${r.id}`,
          tipo: "retiro",
          monto: Number(r.amount),
          descripcion: `Retiro a ${r.banco} (${r.telefono})`,
          estado: r.status,
          fecha: r.created_at,
        });
      });

      // Mapear jugadas (tickets)
      (tickets ?? []).forEach((t) => {
        const caballoNombre = t.horses ? `#${t.horses.number} ${t.horses.name}` : "Caballo";
        let descEstado = "En juego";
        let montoMov = Number(t.amount);

        if (t.status === "won") {
          descEstado = `Ganado (${caballoNombre})`;
          montoMov = Number(t.payout || t.amount);
        } else if (t.status === "lost") {
          descEstado = `Perdido (${caballoNombre})`;
        } else if (t.status === "cancelled") {
          descEstado = `Anulado (${caballoNombre})`;
        } else {
          descEstado = `Jugada activa (${caballoNombre})`;
        }

        lista.push({
          id: `tic-${t.id}`,
          tipo: "jugada",
          monto: montoMov,
          descripcion: `Ticket ${t.code} · ${descEstado}`,
          estado: t.status,
          fecha: t.created_at,
        });
      });

      // Ordenar por fecha más reciente primero
      return lista.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
    },
  });

  const movimientos = movimientosQ.data ?? [];
  const movimientosFiltrados = filtro === "todos" ? movimientos : movimientos.filter((m) => m.tipo === filtro);
  const saldoActual = Number(session?.profile?.balance || 0);

  if (isLoading || !session?.profile) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Movimientos" />

      {/* Tarjeta de Resumen de Saldo */}
      <section className="mb-4 rounded-2xl border bg-card p-4 flex items-center justify-between shadow-sm">
        <div>
          <p className="text-xs uppercase text-muted-foreground">Saldo actual en cuenta</p>
          <p className="font-display text-3xl text-primary mt-1">Bs {bs(saldoActual)}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={movimientosQ.isFetching}
          onClick={() => movimientosQ.refetch()}
        >
          <RefreshCw className={`h-4 w-4 ${movimientosQ.isFetching ? "animate-spin" : ""}`} />
          Actualizar
        </Button>
      </section>

      {/* Filtros por tipo de movimiento */}
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {(["todos", "deposito", "retiro", "jugada"] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFiltro(f)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold uppercase transition-colors ${
              filtro === f
                ? "border-primary bg-primary text-primary-foreground shadow"
                : "border-border bg-card text-muted-foreground hover:bg-muted/50"
            }`}
          >
            {f === "todos" ? "Todos" : f === "deposito" ? "Depósitos" : f === "retiro" ? "Retiros" : "Jugadas"}
          </button>
        ))}
      </div>

      {/* Tabla e Historial de Movimientos */}
      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        <h2 className="text-xl font-bold mb-3 flex items-center gap-2">
          <History className="h-5 w-5 text-primary" />
          Historial detallado
        </h2>

        <ul className="divide-y divide-border space-y-3">
          {movimientosFiltrados.map((m) => {
            const isDeposito = m.tipo === "deposito";
            const isRetiro = m.tipo === "retiro";
            const isWon = m.estado === "won";
            const isLost = m.estado === "lost" || m.estado === "rejected";
            const isPending = m.estado === "pending";

            return (
              <li key={m.id} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border mt-0.5 ${
                      isDeposito
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600"
                        : isRetiro
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-600"
                        : "bg-primary/10 border-primary/30 text-primary"
                    }`}
                  >
                    {isDeposito ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : isRetiro ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <TicketIcon className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-sm">{m.descripcion}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{new Date(m.fecha).toLocaleString()}</p>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p
                    className={`font-display text-base font-bold ${
                      isDeposito || isWon ? "text-emerald-600" : isRetiro ? "text-amber-600" : "text-foreground"
                    }`}
                  >
                    {isRetiro ? "-" : "+"} Bs {bs(m.monto)}
                  </p>
                  <div className="flex items-center justify-end gap-1 mt-0.5">
                    {isPending && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-500">
                        <Clock className="h-3 w-3" /> Pendiente
                      </span>
                    )}
                    {isWon && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                        <CheckCircle2 className="h-3 w-3" /> Ganado
                      </span>
                    )}
                    {isLost && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-destructive">
                        <XCircle className="h-3 w-3" /> {m.estado === "rejected" ? "Rechazado" : "Perdido"}
                      </span>
                    )}
                    {m.estado === "approved" && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                        <CheckCircle2 className="h-3 w-3" /> Aprobado
                      </span>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
          {movimientosFiltrados.length === 0 && (
            <li className="py-8 text-center text-sm text-muted-foreground">
              No hay movimientos registrados en esta categoría.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
