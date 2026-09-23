// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/_authenticated/jugadores")({
  head: () => ({
    meta: [
      { title: "Mis jugadores — Tabla Fija" },
      {
        name: "description",
        content: "Comparte tu código, carga saldo a tus jugadores y revisa sus movimientos.",
      },
      { property: "og:title", content: "Mis jugadores — Tabla Fija" },
      {
        property: "og:description",
        content: "Código de invitación, saldo de cada jugador y recargas.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero"]}>
      <JugadoresPage />
    </RoleGate>
  ),
});

type PlayerRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  balance: number;
  created_at: string;
};

function JugadoresPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  const playersQ = useQuery({
    queryKey: ["my-players", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance, created_at")
        .eq("banquero_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const code = session?.profile?.invite_code ?? "—";
  const players = playersQ.data ?? [];

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Mis jugadores" />

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-2xl">Tu código de invitación</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Compártelo con tus jugadores para que vean tu pizarra.
        </p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <span className="truncate font-display text-4xl tracking-widest text-primary">{code}</span>
          <Button
            variant="outline"
            className="shrink-0"
            onClick={async () => {
              await navigator.clipboard.writeText(code);
              toast.success("Código copiado");
            }}
          >
            Copiar
          </Button>
        </div>
      </section>

      <section className="mt-5 rounded-2xl border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl">Vinculados ({players.length})</h2>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={playersQ.isFetching}
            onClick={async () => {
              await playersQ.refetch();
              toast.success("Lista actualizada");
            }}
          >
            <RefreshCw className={`h-4 w-4 ${playersQ.isFetching ? "animate-spin" : ""}`} />
            {playersQ.isFetching ? "Actualizando..." : "Actualizar"}
          </Button>
        </div>

        <ul className="mt-3 space-y-3">
          {players.map((p) => (
            <PlayerCard
              key={p.id}
              player={p}
              onChanged={async () => {
                await qc.invalidateQueries({ queryKey: ["my-players"] });
                await playersQ.refetch();
              }}
            />
          ))}
          {players.length === 0 && (
            <li className="rounded-xl border px-3 py-6 text-center text-sm text-muted-foreground">
              Nadie se ha vinculado todavía con tu código.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}

function PlayerCard({ player, onChanged }: { player: PlayerRow; onChanged: () => Promise<void> }) {
  const [monto, setMonto] = useState("");
  const [saving, setSaving] = useState(false);

  async function mover(signo: 1 | -1) {
    const n = Number.parseFloat(monto.replace(",", ".")) || 0;
    if (n <= 0) {
      toast.error("Escribe un monto válido");
      return;
    }
    setSaving(true);
    const { error } = await supabase.rpc("set_player_balance", {
      _player: player.id,
      _delta: signo * n,
      _reason: signo > 0 ? "recarga del banquero" : "retiro del banquero",
    });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(signo > 0 ? "Saldo abonado correctamente" : "Saldo descontado correctamente");
    setMonto("");
    await onChanged();
  }

  return (
    <li className="rounded-xl border p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{player.display_name ?? "Sin nombre"}</p>
          <p className="truncate text-xs text-muted-foreground">{player.email}</p>
        </div>
        <span className="shrink-0 font-display text-xl text-primary">
          Bs {bs(Number(player.balance))}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
        <Input
          aria-label={`Monto para ${player.display_name ?? "el jugador"}`}
          inputMode="decimal"
          placeholder="Monto"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
        />
        <Button type="button" disabled={saving} onClick={() => mover(1)}>
          Abonar
        </Button>
        <Button type="button" variant="outline" disabled={saving} onClick={() => mover(-1)}>
          Quitar
        </Button>
      </div>
    </li>
  );
}
