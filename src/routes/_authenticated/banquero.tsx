import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { bs, newTicketCode, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/banquero")({
  head: () => ({
    meta: [
      { title: "Panel del Banquero — Tabla Fija" },
      {
        name: "description",
        content: "Monta carreras, fija multiplicadores, registra tickets y calcula el balance.",
      },
      { property: "og:title", content: "Panel del Banquero — Tabla Fija" },
      {
        property: "og:description",
        content: "Monta carreras, fija multiplicadores, registra tickets y calcula el balance.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero", "admin"]}>
      <BanqueroPage />
    </RoleGate>
  ),
});

function BanqueroPage() {
  const qc = useQueryClient();
  const [raceId, setRaceId] = useState<string | null>(null);

  const racesQ = useQuery({
    queryKey: ["my-races"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("races")
        .select("*")
        .eq("owner_id", auth.user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Race[];
    },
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
  });

  const ticketsQ = useQuery({
    queryKey: ["tickets", race?.id],
    enabled: !!race,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("*")
        .eq("race_id", race!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Ticket[];
    },
  });

  const horses = horsesQ.data ?? [];
  const tickets = ticketsQ.data ?? [];

  const totals = useMemo(() => {
    const recaudado = tickets.reduce((s, t) => s + Number(t.amount), 0);
    const pagado = tickets.reduce((s, t) => s + Number(t.payout), 0);
    const expuesto = horses.map((h) => ({
      horse: h,
      pago: tickets
        .filter((t) => t.horse_id === h.id)
        .reduce((s, t) => s + Number(t.amount) * Number(t.multiplier), 0),
    }));
    return { recaudado, pagado, neto: recaudado - pagado, expuesto };
  }, [tickets, horses]);

  function refresh() {
    qc.invalidateQueries({ queryKey: ["my-races"] });
    qc.invalidateQueries({ queryKey: ["horses"] });
    qc.invalidateQueries({ queryKey: ["tickets"] });
    qc.invalidateQueries({ queryKey: ["races"] });
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Mis carreras" />


      <NewRaceForm onCreated={(id) => { setRaceId(id); refresh(); }} />

      {races.length > 0 && (
        <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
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

      {race && (
        <>
          <section className="mt-4 rounded-2xl border bg-card p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="truncate text-2xl">
                {race.track} — {race.race_number}ª
              </h2>
              <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold uppercase">
                {statusLabel[race.status]}
              </span>
            </div>

            <HorseForm raceId={race.id} nextNumber={(horses.at(-1)?.number ?? 0) + 1} onSaved={refresh} />

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
              {horses.map((h) => (
                <li key={h.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-secondary font-display">
                    {h.number}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{h.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Expuesto: Bs {bs(totals.expuesto.find((e) => e.horse.id === h.id)?.pago ?? 0)}
                    </p>
                  </div>
                  <span className="shrink-0 font-display text-lg text-primary">
                    x{Number(h.multiplier).toFixed(2)}
                  </span>
                </li>
              ))}
              {horses.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Agrega los caballos de esta carrera.
                </li>
              )}
            </ul>
          </section>

          {race.status === "open" && horses.length > 0 && (
            <TicketForm race={race} horses={horses} onSaved={refresh} />
          )}

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl">Cierre y pago</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {race.status === "open" && (
                <Button
                  variant="secondary"
                  onClick={async () => {
                    const { error } = await supabase
                      .from("races")
                      .update({ status: "closed" })
                      .eq("id", race.id);
                    if (error) toast.error(error.message);
                    else {
                      toast.success("Apuestas cerradas");
                      refresh();
                    }
                  }}
                >
                  Cerrar apuestas
                </Button>
              )}
              {race.status !== "settled" &&
                horses.map((h) => (
                  <Button
                    key={h.id}
                    variant="outline"
                    onClick={async () => {
                      const winnerTickets = tickets.filter((t) => t.horse_id === h.id);
                      const loserTickets = tickets.filter((t) => t.horse_id !== h.id);
                      for (const t of winnerTickets) {
                        await supabase
                          .from("tickets")
                          .update({
                            status: "won",
                            payout: Number(t.amount) * Number(t.multiplier),
                          })
                          .eq("id", t.id);
                      }
                      for (const t of loserTickets) {
                        await supabase
                          .from("tickets")
                          .update({ status: "lost", payout: 0 })
                          .eq("id", t.id);
                      }
                      const { error } = await supabase
                        .from("races")
                        .update({ status: "settled", winner_horse_id: h.id })
                        .eq("id", race.id);
                      if (error) toast.error(error.message);
                      else {
                        toast.success(`${h.name} cruzó la raya`);
                        refresh();
                      }
                    }}
                  >
                    Ganó {h.number} · {h.name}
                  </Button>
                ))}
            </div>

            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Recaudado</dt>
                <dd className="font-display text-xl">{bs(totals.recaudado)}</dd>
              </div>
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Pagado</dt>
                <dd className="font-display text-xl text-destructive">{bs(totals.pagado)}</dd>
              </div>
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Balance</dt>
                <dd
                  className={`font-display text-xl ${totals.neto >= 0 ? "text-primary" : "text-destructive"}`}
                >
                  {bs(totals.neto)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl">Tickets ({tickets.length})</h2>
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
              {tickets.map((t) => {
                const h = horses.find((x) => x.id === t.horse_id);
                return (
                  <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {t.code} · {t.player_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {h ? `${h.number} ${h.name}` : "—"} · Bs {bs(Number(t.amount))} x
                        {Number(t.multiplier).toFixed(2)}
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
                );
              })}
              {tickets.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Sin tickets registrados.
                </li>
              )}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

function NewRaceForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState("La Rinconada");
  const [number, setNumber] = useState("1");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  if (!open) {
    return (
      <Button className="w-full" onClick={() => setOpen(true)}>
        + Montar nueva carrera
      </Button>
    );
  }

  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const { data: auth } = await supabase.auth.getUser();
        const { data, error } = await supabase
          .from("races")
          .insert({
            owner_id: auth.user!.id,
            track,
            race_number: Number(number),
            race_date: date,
          })
          .select()
          .single();
        setSaving(false);
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Carrera montada");
        setOpen(false);
        onCreated(data.id as string);
      }}
    >
      <h2 className="text-2xl">Nueva carrera</h2>
      <div className="space-y-1.5">
        <Label htmlFor="track">Hipódromo</Label>
        <Input id="track" value={track} onChange={(e) => setTrack(e.target.value)} required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="num">Nº carrera</Label>
          <Input
            id="num"
            type="number"
            min={1}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="date">Fecha</Label>
          <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={saving} className="flex-1">
          Guardar
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}

function HorseForm({
  raceId,
  nextNumber,
  onSaved,
}: {
  raceId: string;
  nextNumber: number;
  onSaved: () => void;
}) {
  const [name, setName] = useState("");
  const [number, setNumber] = useState(String(nextNumber));
  const [mult, setMult] = useState("2.00");

  return (
    <form
      className="mt-4 grid grid-cols-[3.5rem_minmax(0,1fr)_4.5rem] gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await supabase.from("horses").insert({
          race_id: raceId,
          number: Number(number),
          name,
          multiplier: Number(mult.replace(",", ".")),
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        setName("");
        setNumber(String(Number(number) + 1));
        onSaved();
      }}
    >
      <Input
        aria-label="Número"
        type="number"
        min={1}
        value={number}
        onChange={(e) => setNumber(e.target.value)}
        required
      />
      <Input
        aria-label="Caballo"
        placeholder="Nombre del caballo"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <Input
        aria-label="Multiplicador"
        inputMode="decimal"
        value={mult}
        onChange={(e) => setMult(e.target.value)}
        required
      />
      <Button type="submit" className="col-span-3">
        Agregar caballo a la tabla
      </Button>
    </form>
  );
}

function TicketForm({
  race,
  horses,
  onSaved,
}: {
  race: Race;
  horses: Horse[];
  onSaved: () => void;
}) {
  const [player, setPlayer] = useState("");
  const [playerId, setPlayerId] = useState("");
  const [horseId, setHorseId] = useState(horses[0]?.id ?? "");
  const [amount, setAmount] = useState("100");

  const playersQ = useQuery({
    queryKey: ["my-players-select"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .eq("banquero_id", auth.user!.id)
        .order("display_name");
      if (error) throw error;
      return data;
    },
  });
  const players = playersQ.data ?? [];

  const horse = horses.find((h) => h.id === horseId) ?? horses[0];
  const value = (Number.parseFloat(amount.replace(",", ".")) || 0) * Number(horse?.multiplier ?? 0);

  return (
    <form
      className="mt-5 space-y-3 rounded-2xl border bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const code = newTicketCode();
        const { error } = await supabase.from("tickets").insert({
          race_id: race.id,
          horse_id: horse!.id,
          code,
          player_name:
            player ||
            players.find((p) => p.id === playerId)?.display_name ||
            players.find((p) => p.id === playerId)?.email ||
            "Jugador",
          player_id: playerId || null,
          amount: Number(amount.replace(",", ".")),
          multiplier: Number(horse!.multiplier),
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success(`Ticket ${code} registrado`);
        setPlayer("");
        setPlayerId("");
        onSaved();
      }}
    >
      <h2 className="text-2xl">Registrar ticket</h2>
      {players.length > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="playerId">Jugador vinculado</Label>
          <select
            id="playerId"
            value={playerId}
            onChange={(e) => {
              setPlayerId(e.target.value);
              const p = players.find((x) => x.id === e.target.value);
              setPlayer(p ? (p.display_name ?? p.email ?? "") : "");
            }}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">Jugador de la calle (sin cuenta)</option>
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name ?? p.email}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="player">Nombre en el ticket</Label>
        <Input id="player" value={player} onChange={(e) => setPlayer(e.target.value)} required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="horse">Caballo</Label>
          <select
            id="horse"
            value={horseId}
            onChange={(e) => setHorseId(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {horses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.number} · {h.name} (x{Number(h.multiplier).toFixed(2)})
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="amt">Monto (Bs)</Label>
          <Input
            id="amt"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">
        Si pega, paga <span className="font-display text-lg text-primary">Bs {bs(value)}</span>
      </p>
      <Button type="submit" className="w-full">
        Registrar ticket
      </Button>
    </form>
  );
}
