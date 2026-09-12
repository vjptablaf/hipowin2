import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/jugadores")({
  head: () => ({
    meta: [
      { title: "Mis jugadores — Tabla Fija" },
      {
        name: "description",
        content: "Comparte tu código de invitación y revisa los jugadores vinculados a tu banca.",
      },
      { property: "og:title", content: "Mis jugadores — Tabla Fija" },
      { property: "og:description", content: "Tu código de invitación y tus jugadores vinculados." },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero"]}>
      <JugadoresPage />
    </RoleGate>
  ),
});

function JugadoresPage() {
  const { data: session } = useSession();

  const playersQ = useQuery({
    queryKey: ["my-players", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, created_at")
        .eq("banquero_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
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
        <h2 className="text-2xl">Vinculados ({players.length})</h2>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
          {players.map((p) => (
            <li key={p.id} className="px-3 py-2.5">
              <p className="truncate font-semibold">{p.display_name ?? "Sin nombre"}</p>
              <p className="truncate text-xs text-muted-foreground">{p.email}</p>
            </li>
          ))}
          {players.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              Nadie se ha vinculado todavía con tu código.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
