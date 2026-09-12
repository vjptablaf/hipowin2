import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { bs, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tabla Fija — Pizarra hípica en vivo" },
      {
        name: "description",
        content:
          "Pizarra de tabla fija oriental: caballos, multiplicadores fijos, calculadora de pago y consulta de tickets.",
      },
      { property: "og:title", content: "Tabla Fija — Pizarra hípica en vivo" },
      {
        property: "og:description",
        content: "Caballos, multiplicadores fijos, calculadora de pago y consulta de tickets.",
      },
    ],
  }),
  component: Board,
});

function Board() {
  const [raceId, setRaceId] = useState<string | null>(null);
  const [bet, setBet] = useState("100");
  const [code, setCode] = useState("");
  const [lookup, setLookup] = useState<string | null>(null);

  const racesQ = useQuery({
    queryKey: ["races"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("races")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data as Race[];
    },
    refetchInterval: 15000,
  });

  const races = racesQ.data ?? [];
  const race = races.find((r) => r.id === raceId) ?? races[0] ?? null;

  const horsesQ = useQuery({
    queryKey: ["horses", race?.id],
    enabled: !!race,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("horses")
        .select("*")
        .eq("race_id", race!.id)
        .order("number");
      if (error) throw error;
      return data as Horse[];
    },
    refetchInterval: 15000,
  });

  const ticketQ = useQuery({
    queryKey: ["ticket", lookup],
    enabled: !!lookup,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("*")
        .eq("code", lookup!.toUpperCase())
        .maybeSingle();
      if (error) throw error;
      return data as Ticket | null;
    },
  });

  const amount = useMemo(() => Number.parseFloat(bet.replace(",", ".")) || 0, [bet]);

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-16">
      <header className="turf-grain -mx-4 mb-5 border-b px-4 pb-5 pt-6">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.25em] text-primary">
              Juego hípico de oriente
            </p>
            <h1 className="truncate text-4xl text-foreground">Tabla Fija</h1>
          </div>
          <Link
            to="/auth"
            className="shrink-0 rounded-md border border-primary/50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-primary"
          >
            Banquero
          </Link>
        </div>
      </header>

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

      {!race ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          Todavía no hay carreras montadas. El banquero debe crear la primera tabla.
        </p>
      ) : (
        <section className="rounded-2xl border bg-card p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="min-w-0">
              <h2 className="truncate text-2xl">
                {race.track} — {race.race_number}ª carrera
              </h2>
              <p className="text-xs text-muted-foreground">{race.race_date}</p>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${
                race.status === "open"
                  ? "bg-turf text-foreground"
                  : race.status === "closed"
                    ? "bg-accent text-accent-foreground"
                    : "bg-primary text-primary-foreground"
              }`}
            >
              {statusLabel[race.status]}
            </span>
          </div>

          <div className="mt-4">
            <label className="text-xs uppercase tracking-wider text-muted-foreground">
              Monto de la jugada (Bs)
            </label>
            <Input
              inputMode="decimal"
              value={bet}
              onChange={(e) => setBet(e.target.value)}
              className="mt-1 text-lg font-semibold"
            />
          </div>

          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
            {(horsesQ.data ?? []).map((h) => {
              const winner = race.winner_horse_id === h.id;
              return (
                <li
                  key={h.id}
                  className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-3 ${
                    winner ? "bg-primary/15" : ""
                  }`}
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-secondary font-display text-lg">
                    {h.number}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {h.name} {winner && <span className="text-primary">· cruzó la raya</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Paga {Number(h.multiplier).toFixed(2)} por 1
                    </p>
                  </div>
                  <span className="shrink-0 text-right font-display text-xl text-primary">
                    {bs(amount * Number(h.multiplier))}
                  </span>
                </li>
              );
            })}
            {horsesQ.data?.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                Tabla sin caballos todavía.
              </li>
            )}
          </ul>
        </section>
      )}

      <section className="mt-5 rounded-2xl border bg-card p-4">
        <h2 className="text-2xl">Consultar ticket</h2>
        <div className="mt-3 flex gap-2">
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Ej: K7M2QX"
            className="uppercase"
          />
          <Button onClick={() => setLookup(code.trim())} disabled={!code.trim()}>
            Buscar
          </Button>
        </div>
        {lookup && !ticketQ.isFetching && (
          <div className="mt-3 rounded-xl border p-3 text-sm">
            {ticketQ.data ? (
              <div className="space-y-1">
                <p className="font-semibold">{ticketQ.data.player_name}</p>
                <p className="text-muted-foreground">
                  Jugó Bs {bs(Number(ticketQ.data.amount))} a {Number(ticketQ.data.multiplier).toFixed(2)}
                </p>
                <p
                  className={
                    ticketQ.data.status === "won"
                      ? "font-bold text-primary"
                      : ticketQ.data.status === "lost"
                        ? "font-bold text-destructive"
                        : "font-bold text-muted-foreground"
                  }
                >
                  {ticketQ.data.status === "won"
                    ? `Ganador · cobra Bs ${bs(Number(ticketQ.data.payout))}`
                    : ticketQ.data.status === "lost"
                      ? "No pegó"
                      : "En juego"}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">No encontramos ese ticket.</p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
