import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
import { useSession } from "@/hooks/useSession";
import { bs, newTicketCode, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/pizarra")({
  head: () => ({
    meta: [
      { title: "Pizarra en vivo — Tabla Fija" },
      {
        name: "description",
        content:
          "Mira la tabla fija de tu banquero, calcula cuánto paga cada caballo y revisa tus tickets.",
      },
      { property: "og:title", content: "Pizarra en vivo — Tabla Fija" },
      {
        property: "og:description",
        content: "Multiplicadores fijos, calculadora de pago y el estado de tus tickets.",
      },
    ],
  }),
  component: PizarraPage,
});

function PizarraPage() {
  const { data: session } = useSession();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [amount, setAmount] = useState("100");
  const [jugando, setJugando] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const qc = useQueryClient();

  const racesQ = useQuery({
    queryKey: ["races"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("races")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Race[];
    },
  });

  const allRaces = racesQ.data ?? [];
  const races = fecha ? allRaces.filter((r) => r.race_date === fecha) : allRaces;
  const race = races.find((r) => r.id === raceId) ?? races[0] ?? null;

  const horsesQ = useQuery({
    queryKey: ["horses", race?.id],
    enabled: !!race,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("horses")
        .select("*")
        .eq("race_id", race!.id)
        .order("number");
      if (error) throw error;
      return data as (Horse & { retired?: boolean; blocked?: boolean })[];
    },
  });

  const ticketsQ = useQuery({
    queryKey: ["my-tickets", session?.userId],
    enabled: !!session,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("*")
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Ticket[];
    },
  });

  const horses = horsesQ.data ?? [];
  const tickets = ticketsQ.data ?? [];
  const monto = useMemo(() => Number.parseFloat(amount.replace(",", ".")) || 0, [amount]);
  const sinBanquero = session?.role === "jugador" && !session.profile?.banquero_id;
  const saldo = Number(session?.profile?.balance ?? 0);
  const puedeJugar = session?.role === "jugador" && !!session.profile?.banquero_id;

  // Estado global de carga para el botón de actualizar
  const isRefreshing = racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
      ticketsQ.refetch(),
    ]);
    toast.success("Pizarra actualizada");
  }

  async function jugar(h: Horse & { retired?: boolean; blocked?: boolean }) {
    if (!session || !race) return;

    if (h.retired || h.blocked) {
      toast.error("Este caballo está retirado o bloqueado y no permite jugadas.");
      return;
    }

    if (monto <= 0) {
      toast.error("Escribe cuánto vas a jugar");
      return;
    }
    if (monto > saldo) {
      toast.error("No tienes saldo suficiente");
      return;
    }
    setJugando(h.id);
    const code = newTicketCode();
    const { error } = await supabase.from("tickets").insert({
      race_id: race.id,
      horse_id: h.id,
      code,
      player_name: session.profile?.display_name ?? session.email ?? "Jugador",
      player_id: session.userId,
      banquero_id: session.profile!.banquero_id,
      amount: monto,
      multiplier: Number(h.multiplier),
    });
    setJugando(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Jugada ${code} registrada a ${h.name}`);
    qc.invalidateQueries({ queryKey: ["my-tickets"] });
    qc.invalidateQueries({ queryKey: ["session"] });
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Pizarra" />

      {/* Botón flotante/superior para actualizar datos de inmediato */}
      <div className="mb-4 flex justify-end">
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          disabled={isRefreshing}
          onClick={handleRefresh}
        >
          <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Actualizando..." : "Actualizar"}
        </Button>
      </div>

      {session?.role === "jugador" && !sinBanquero && (
        <section className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-widest text-muted-foreground">Tu saldo</p>
            <p className="font-display text-3xl text-primary">Bs {bs(saldo)}</p>
          </div>
          <p className="max-w-[10rem] shrink-0 text-right text-xs text-muted-foreground">
            Pídele una recarga a tu banquero cuando se te acabe.
          </p>
        </section>
      )}

      {sinBanquero && (
        <section className="rounded-2xl border border-primary/40 bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Todavía no estás con ningún banquero. Pídele su código y vincúlate para ver su tabla.
          </p>
          <Link
            to="/vincular"
            className="mt-3 block rounded-md bg-primary px-4 py-2.5 text-center text-sm font-semibold uppercase text-primary-foreground"
          >
            Vincularme
          </Link>
        </section>
      )}

      {!sinBanquero && <RaceDateFilter value={fecha} onChange={setFecha} count={races.length} />}

      {races.length > 1 && (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
          {races.map((r) => (
            <button
              key={r.id}
              onClick={() => setRaceId(r.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                r.id === race?.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground"
              }`}
            >
              {r.track} · {r.race_number}ª
            </button>
          ))}
        </div>
      )}

      {race ? (
        <section className="rounded-2xl border bg-card p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <h2 className="truncate text-2xl">
              {race.track} — {race.race_number}ª
            </h2>
            <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold uppercase">
              {statusLabel[race.status]}
            </span>
          </div>

          <div className="mt-4 space-y-1.5">
            <Label htmlFor="monto">¿Cuánto vas a jugar? (Bs)</Label>
            <Input
              id="monto"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>

          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
            {horses.map((h) => {
              const ganador = race.winner_horse_id === h.id;
              const isInactivo = h.retired || h.blocked;
              return (
                <li
                  key={h.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3 py-3 ${
                    ganador ? "bg-primary/15" : ""
                  } ${isInactivo ? "opacity-60 bg-destructive/5" : ""}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-secondary font-display">
                      {h.number}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold flex items-center gap-2">
                        {h.name} {ganador && <span className="text-primary">· cruzó la raya</span>}
                        {h.retired && (
                          <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                            RETIRADO
                          </span>
                        )}
                        {h.blocked && (
                          <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                            BLOQUEADO
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {!isInactivo
                          ? `Paga Bs ${bs(monto * Number(h.multiplier))}`
                          : "No disponible para jugar"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 justify-between sm:justify-end">
                    <span className="font-display text-lg text-primary">
                      x{Number(h.multiplier).toFixed(2)}
                    </span>

                    {puedeJugar && race.status === "open" && (
                      <Button
                        size="sm"
                        disabled={jugando !== null || monto <= 0 || monto > saldo || isInactivo}
                        onClick={() => jugar(h)}
                      >
                        {jugando === h.id ? "…" : "Jugar"}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
            {horses.length === 0 && (
              <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                La tabla de esta carrera aún no está cargada.
              </li>
            )}
          </ul>
        </section>
      ) : (
        !sinBanquero && (
          <p className="rounded-2xl border bg-card p-5 text-center text-sm text-muted-foreground">
            Tu banquero todavía no ha montado carreras.
          </p>
        )
      )}

      <section className="mt-5 rounded-2xl border bg-card p-4">
        <h2 className="text-2xl">Mis tickets ({tickets.length})</h2>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
          {tickets.map((t) => (
            <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate font-semibold">{t.code}</p>
                <p className="truncate text-xs text-muted-foreground">
                  Bs {bs(Number(t.amount))} · x{Number(t.multiplier).toFixed(2)}
                </p>
              </div>
              <span
                className={`shrink-0 self-center text-sm font-bold ${
                  t.status === "won"
                    ? "text-primary"
                    : t.status === "lost"
                    ? "text-destructive"
                    : "text-muted-foreground"
                }`}
              >
                {t.status === "won"
                  ? `Bs ${bs(Number(t.payout))}`
                  : t.status === "lost"
                  ? "No pegó"
                  : "En juego"}
              </span>
            </li>
          ))}
          {tickets.length === 0 && (
            <li className="px-3 py-5 text-center text-sm text-muted-foreground">
              Aún no tienes tickets registrados por tu banquero.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
