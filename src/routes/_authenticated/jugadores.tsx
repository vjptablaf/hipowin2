// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Copy, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/jugadores")({
  head: () => ({
    meta: [
      { title: "Mis jugadores — Tabla Fija" },
      {
        name: "description",
        content: "Comparte tu código y revisa el saldo de tus jugadores vinculados.",
      },
      { property: "og:title", content: "Mis jugadores — Tabla Fija" },
      {
        property: "og:description",
        content: "Código de invitación y saldo de cada jugador.",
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
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto w-full max-w-xl space-y-5 pt-4">
        <AppNav title="Mis jugadores" />

        {/* CÓDIGO DE INVITACIÓN */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <span className="text-[#00ff66]">●</span> Tu código de invitación
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Compártelo con tus jugadores para que vean tu pizarra y se vinculen a tu cuenta.
          </p>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="truncate rounded-xl border border-[#00ff66]/50 bg-black px-4 py-3 text-center font-display text-3xl font-black tracking-widest text-[#00ff66] shadow-[0_0_12px_rgba(0,255,102,0.15)]">
              {code}
            </div>
            <Button
              variant="outline"
              className="h-12 px-5 font-bold uppercase tracking-wider border-[#00ff66]/60 bg-[#00ff66]/20 text-[#00ff66] hover:bg-[#00ff66] hover:text-black shadow-[0_0_12px_rgba(0,255,102,0.2)] active:scale-[0.98] transition-all"
              onClick={async () => {
                await navigator.clipboard.writeText(code);
                toast.success("Código copiado al portapapeles");
              }}
            >
              <Copy className="h-4 w-4 mr-1.5" />
              Copiar
            </Button>
          </div>
        </section>

        {/* LISTADO DE JUGADORES VINCULADOS */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <div className="flex items-center justify-between gap-3 border-b border-[#00ff66]/20 pb-3">
            <h2 className="text-lg font-bold text-[#00ff66] flex items-center gap-2">
              <Users className="h-5 w-5" />
              Vinculados ({players.length})
            </h2>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/60 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.1)] transition-all"
              disabled={playersQ.isFetching}
              onClick={async () => {
                await playersQ.refetch();
                toast.success("Lista actualizada");
              }}
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${playersQ.isFetching ? "animate-spin" : ""}`} />
              {playersQ.isFetching ? "Actualizando..." : "Actualizar"}
            </Button>
          </div>

          <ul className="mt-4 space-y-3">
            {players.map((p) => (
              <PlayerCard key={p.id} player={p} />
            ))}
            {players.length === 0 && (
              <li className="rounded-xl border border-dashed border-[#00ff66]/30 bg-black/40 px-4 py-8 text-center text-xs text-slate-400">
                Nadie se ha vinculado todavía con tu código.
              </li>
            )}
          </ul>
        </section>
      </div>
    </main>
  );
}

function PlayerCard({ player }: { player: PlayerRow }) {
  return (
    <li className="rounded-xl border border-[#00ff66]/30 bg-black/80 p-3.5 shadow-[0_0_10px_rgba(0,255,102,0.05)] hover:border-[#00ff66]/60 transition-colors">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-100 text-sm">
            {player.display_name ?? "Sin nombre"}
          </p>
          <p className="truncate text-xs text-slate-400 font-mono mt-0.5">{player.email}</p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-[10px] uppercase font-bold text-slate-400">Saldo</p>
          <p className="font-display font-mono text-base font-black text-[#00ff66] drop-shadow-[0_0_6px_rgba(0,255,102,0.4)]">
            Bs. {bs(Number(player.balance))}
          </p>
        </div>
      </div>
    </li>
  );
}
