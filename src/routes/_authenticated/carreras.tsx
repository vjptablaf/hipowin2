// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Printer, Clock, Trophy, Edit2, Check, X, Ban, Lock, Unlock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
import { RoleGate } from "@/components/RoleGate";
import { bs, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

function formatCloseAt(closeAt: string | null | undefined): string {
  if (!closeAt) return "No definida";
  try {
    const date = new Date(closeAt);
    return date.toLocaleTimeString("es-VE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return "No definida";
  }
}

export const Route = createFileRoute("/_authenticated/carreras")({
  head: () => ({
    meta: [
      { title: "Carreras y balance — Tabla Fija" },
      {
        name: "description",
        content:
          "Monta carreras, fija la tabla, cierra apuestas, declara quién cruzó la raya y revisa las ventas de tus banqueros.",
      },
      { property: "og:title", content: "Carreras y balance — Tabla Fija" },
      {
        property: "og:description",
        content: "Tabla fija, cierre, cruce de la raya y balance de tus banqueros.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["admin"]}>
      <CarrerasPage />
    </RoleGate>
  ),
});

function CarrerasPage() {
  const qc = useQueryClient();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");

  const racesQ = useQuery({
    queryKey: ["my-races"],
    refetchInterval: 20_000,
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

  const allRaces = racesQ.data ?? [];
  const races = fecha ? allRaces.filter((r) => r.race_date === fecha) : allRaces;
  const race = races.find((r) => r.id === raceId) ?? races[0] ?? null;

  const cerrandoRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const revisar = async () => {
      const ahora = Date.now();
      const vencidas = allRaces.filter(
        (r) =>
          r.status === "open" &&
          r.close_at &&
          new Date(r.close_at).getTime() <= ahora &&
          !cerrandoRef.current.has(r.id),
      );
      if (vencidas.length === 0) return;
      for (const r of vencidas) {
        cerrandoRef.current.add(r.id);
        const { error } = await supabase
          .from("races")
          .update({ status: "closed" })
          .eq("id", r.id)
          .eq("status", "open");
        if (error) {
          cerrandoRef.current.delete(r.id);
          continue;
        }
        toast.info(`Apuestas cerradas automáticamente: ${r.track} ${r.race_number}ª`);
      }
      qc.invalidateQueries({ queryKey: ["my-races"] });
    };
    void revisar();
    const id = setInterval(() => void revisar(), 15_000);
    return () => clearInterval(id);
  }, [allRaces, qc]);

  const horsesQ = useQuery({
    queryKey: ["horses", race?.id],
    enabled: !!race,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("horses")
        .select("*")
        .eq("race_id", race!.id)
        .order("number");
      if (error) throw error;
      return data as (Horse & { retired?: boolean; blocked?: boolean; amount?: number; valor?: number })[];
    },
  });

  const ticketsQ = useQuery({
    queryKey: ["tickets", race?.id],
    enabled: !!race,
    refetchInterval: 20_000,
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

  const banquerosQ = useQuery({
    queryKey: ["my-banqueros"],
    queryFn: async () => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .eq("admin_id", auth.user!.id);
      if (error) throw error;
      return data;
    },
  });

  const horses = horsesQ.data ?? [];
  const tickets = ticketsQ.data ?? [];
  const banqueros = banquerosQ.data ?? [];

  const isRefreshing =
    racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching || banquerosQ.isFetching;

  function refresh() {
    qc.invalidateQueries({ queryKey: ["my-races"] });
    qc.invalidateQueries({ queryKey: ["horses"] });
    qc.invalidateQueries({ queryKey: ["tickets"] });
    qc.invalidateQueries({ queryKey: ["my-banqueros"] });
  }

  async function handleRefresh() {
    await Promise.all([
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
      race ? ticketsQ.refetch() : Promise.resolve(),
      banquerosQ.refetch(),
    ]);
    toast.success("Panel actualizado");
  }

  const totals = useMemo(() => {
    const recaudado = tickets
      .filter((t) => t.status !== "cancelled")
      .reduce((s, t) => s + Number(t.amount), 0);
    const pagado = tickets
      .filter((t) => t.status !== "cancelled")
      .reduce((s, t) => s + Number(t.payout), 0);
    const valorTicketBase = race?.valor_ticket && race.valor_ticket > 0 ? race.valor_ticket : 1000;

    const expuesto = horses.map((h) => {
      const horseMultiplier = Number(h.multiplier) || 1;
      const pago = tickets
        .filter((t) => t.horse_id === h.id && t.status !== "cancelled")
        .reduce((s, t) => {
          const cantidadTablas = Number(t.quantity ?? t.cantidad_tablas ?? t.multiplier) || 1;
          return s + (cantidadTablas * valorTicketBase * horseMultiplier);
        }, 0);
      return { horse: h, pago };
    });

    const porBanquero = banqueros.map((b) => {
      const suyos = tickets.filter((t) => t.banquero_id === b.id && t.status !== "cancelled");
      const vendido = suyos.reduce((s, t) => s + Number(t.amount), 0);
      const premios = suyos.reduce((s, t) => s + Number(t.payout), 0);
      return { ...b, tickets: suyos.length, vendido, premios, neto: vendido - premios };
    });
    return { recaudado, pagado, neto: recaudado - pagado, expuesto, porBanquero };
  }, [tickets, horses, banqueros, race]);

  const handlePrintTicket = (ticket: Ticket) => {
    const horse = horses.find((h) => h.id === ticket.horse_id);
    const cantidadTablas = Number(ticket.multiplier) || 1;
    const valorCaballo = Number(ticket.amount) / cantidadTablas;

    const printWindow = window.open("", "_blank", "width=400,height=600");
    if (!printWindow) {
      toast.error("Permite las ventanas emergentes para imprimir");
      return;
    }

    printWindow.document.write(`
      <html>
        <head>
          <title>Ticket ${ticket.code}</title>
          <style>
            body { font-family: monospace; padding: 10px; width: 280px; font-size: 12px; }
            .text-center { text-align: center; }
            .bold { font-weight: bold; }
            .line { border-bottom: 1px dashed #000; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; margin: 3px 0; }
          </style>
        </head>
        <body>
          <div class="text-center bold" style="font-size: 16px;">TABLA FIJA</div>
          <div class="text-center">${race?.track || "Hipódromo"} — Carrera ${race?.race_number || ""}</div>
          <div class="text-center">Fecha: ${race?.race_date || ""}</div>
          <div class="line"></div>
          <div class="row"><span>TICKET:</span> <span class="bold">${ticket.code}</span></div>
          <div class="row"><span>CLIENTE:</span> <span>${ticket.player_name || "Cliente"}</span></div>
          <div class="line"></div>
          <div class="row"><span>EJEMPLAR:</span> <span class="bold">#${horse?.number || "-"} ${horse?.name || ""}</span></div>
          <div class="row"><span>TABLAS:</span> <span>${cantidadTablas}</span></div>
          <div class="row"><span>VALOR CABALLO:</span> <span>Bs ${bs(valorCaballo)}</span></div>
          <div class="row"><span>MONTO TOTAL:</span> <span class="bold">Bs ${bs(Number(ticket.amount))}</span></div>
          <div class="line"></div>
          <div class="text-center">ESTADO: ${ticket.status.toUpperCase()}</div>
          ${
            ticket.status === "won"
              ? `<div class="text-center bold" style="font-size:14px; margin-top:5px;">PREMIO: Bs ${bs(Number(ticket.payout))}</div>`
              : ""
          }
          <div class="line"></div>
          <div class="text-center" style="margin-top:10px; font-size: 10px;">¡Gracias por su jugada!</div>
        </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  const handlePrintRaceReport = () => {
    window.print();
  };

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20 print:p-0 print:max-w-none">
      <style>{`
        @media print {
          body { background: white !important; color: black !important; }
          .no-print, nav, button, form { display: none !important; }
          .print-only { display: block !important; }
          .border, .rounded-2xl, .rounded-xl { border: 1px solid #ccc !important; box-shadow: none !important; }
        }
      `}</style>

      <div className="no-print">
        <AppNav title="Carreras" />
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

        <NewRaceForm
          onCreated={(id) => {
            setRaceId(id);
            refresh();
          }}
        />

        <div className="mt-5">
          <RaceDateFilter value={fecha} onChange={setFecha} count={races.length} />
        </div>

        {races.length > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1 mt-2">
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
                {r.track} · {r.race_number}ª {r.valor_ticket ? `(Val: ${bs(r.valor_ticket)})` : ""}
              </button>
            ))}
          </div>
        )}
      </div>

      {race && (
        <>
          <section className="mt-4 rounded-2xl border bg-card p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="truncate text-2xl font-bold">
                {race.track} — {race.race_number}ª
              </h2>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="no-print gap-1.5"
                  onClick={handlePrintRaceReport}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir Reporte
                </Button>
                <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold uppercase">
                  {statusLabel[race.status]}
                </span>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 w-full sm:w-auto">
                <p className="text-xs text-muted-foreground">
                  Fecha: {race.race_date} {race.valor_ticket ? `· Valor del ticket: Bs ${bs(race.valor_ticket)}` : ""}
                </p>
                <RaceCloseTimeEditor race={race} onUpdated={refresh} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive no-print"
                onClick={async () => {
                  if (
                    !window.confirm(
                      `¿Borrar la carrera ${race.track} ${race.race_number}ª? Se borran sus caballos y tickets.`,
                    )
                  )
                    return;
                  const { error } = await supabase.rpc("admin_delete_race", {
                    _race_id: race.id,
                  });
                  if (error) {
                    toast.error(error.message);
                    return;
                  }
                  toast.success("Carrera borrada");
                  setRaceId(null);
                  refresh();
                }}
              >
                Borrar carrera
              </Button>
            </div>

            <div className="no-print">
              <HorseForm
                raceId={race.id}
                nextNumber={(horses.at(-1)?.number ?? 0) + 1}
                onSaved={refresh}
              />
            </div>

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
              {horses.map((h) => (
                <HorseRow
                  key={h.id}
                  horse={h}
                  isWinner={race.winner_horse_id === h.id}
                  expuesto={totals.expuesto.find((e) => e.horse.id === h.id)?.pago ?? 0}
                  jugadas={tickets.filter((t) => t.horse_id === h.id && t.status !== "cancelled").length}
                  onSaved={refresh}
                />
              ))}
              {horses.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Agrega los caballos de esta carrera.
                </li>
              )}
            </ul>
          </section>

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl font-bold">Cierre y pago</h2>
            <div className="mt-3 flex flex-wrap gap-2 no-print">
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
                      const valorTicketBase = race.valor_ticket && race.valor_ticket > 0 ? race.valor_ticket : 1000;
                      const winnerTickets = tickets.filter((t) => t.horse_id === h.id && t.status !== "cancelled");
                      const loserTickets = tickets.filter((t) => t.horse_id !== h.id && t.status !== "cancelled");

                      const horseMultiplier = Number(h.multiplier) || 1;
                      for (const t of winnerTickets) {
                        const cantidadTablas = Number(t.multiplier) || 1;
                        const payoutCalculado = cantidadTablas * valorTicketBase * horseMultiplier;

                        await supabase
                          .from("tickets")
                          .update({
                            status: "won",
                            payout: payoutCalculado,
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
                        toast.success(`${h.number} · ${h.name} cruzó la raya`);
                        refresh();
                      }
                    }}
                  >
                    Ganó {h.number} · {h.name}
                  </Button>
                ))}
            </div>

            {race.winner_horse_id && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-primary/10 border border-primary/30 p-3 text-primary font-semibold">
                <Trophy className="h-5 w-5 shrink-0" />
                <span>Ejemplar ganador: #{horses.find(h => h.id === race.winner_horse_id)?.number} {horses.find(h => h.id === race.winner_horse_id)?.name}</span>
              </div>
            )}

            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Vendido</dt>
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
            <h2 className="text-2xl font-bold">Ventas por banquero</h2>
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
              {totals.porBanquero.map((b) => (
                <li key={b.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{b.display_name ?? b.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {b.tickets} tickets · vendió Bs {bs(b.vendido)} · premios Bs {bs(b.premios)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 self-center font-display text-lg ${
                      b.neto >= 0 ? "text-primary" : "text-destructive"
                    }`}
                  >
                    {bs(b.neto)}
                  </span>
                </li>
              ))}
              {totals.porBanquero.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Todavía no tienes banqueros aprobados.
                </li>
              )}
            </ul>
          </section>

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl font-bold">Tickets ({tickets.length})</h2>
            <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
              {tickets.map((t) => {
                const h = horses.find((x) => x.id === t.horse_id);
                const cantidadTablas = Number(t.multiplier) || 1;
                const valorCaballo = Number(t.amount) / cantidadTablas;

                return (
                  <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">
                        {t.code} · {t.player_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {h ? `${h.number} ${h.name}` : "—"} · {cantidadTablas} Tablas x Bs {bs(valorCaballo)}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm font-bold ${
                          t.status === "won"
                            ? "text-primary"
                            : t.status === "lost"
                            ? "text-destructive"
                            : t.status === "cancelled"
                            ? "text-muted-foreground line-through"
                            : "text-muted-foreground"
                        }`}
                      >
                        {t.status === "won"
                          ? `Bs ${bs(Number(t.payout))}`
                          : t.status === "lost"
                          ? "No pegó"
                          : t.status === "cancelled"
                          ? "Retirado"
                          : "En juego"}
                      </span>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 no-print"
                        title="Imprimir ticket individual"
                        onClick={() => handlePrintTicket(t)}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                    </div>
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

function RaceCloseTimeEditor({ race, onUpdated }: { race: Race; onUpdated: () => void }) {
  const [isEditing, setIsEditing] = useState(false);
  const [hora, setHora] = useState(() => {
    if (!race.close_at) return "14:30";
    try {
      const d = new Date(race.close_at);
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return `${hh}:${mm}`;
    } catch {
      return "14:30";
    }
  });
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const closeAtIso = hora ? new Date(`${race.race_date}T${hora}:00-04:00`).toISOString() : null;

    const { error } = await supabase
      .from("races")
      .update({ close_at: closeAtIso })
      .eq("id", race.id);

    setSaving(false);
    if (error) {
      toast.error("Error al actualizar la hora: " + error.message);
      return;
    }

    toast.success("Hora de cierre actualizada por retraso");
    setIsEditing(false);
    onUpdated();
  }

  if (!isEditing) {
    return (
      <div className="flex items-center gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
          <Clock className="h-3.5 w-3.5 shrink-0" />
          <span>Cierre de apuestas: {formatCloseAt(race.close_at)}</span>
        </p>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 no-print text-muted-foreground hover:text-foreground"
          title="Editar hora de cierre (retraso)"
          onClick={() => setIsEditing(true)}
        >
          <Edit2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="flex items-center gap-2 no-print mt-1">
      <Input
        type="time"
        value={hora}
        onChange={(e) => setHora(e.target.value)}
        className="h-7 w-28 text-xs px-2 py-1"
        required
      />
      <Button type="submit" size="icon" className="h-7 w-7" disabled={saving} title="Guardar hora">
        <Check className="h-3.5 w-3.5" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-7 w-7 text-muted-foreground"
        onClick={() => setIsEditing(false)}
      >
        <X className="h-3.5 w-3.5" />
      </Button>
    </form>
  );
}

function NewRaceForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [track, setTrack] = useState("La Rinconada");
  const [number, setNumber] = useState("1");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [horaCierre, setHoraCierre] = useState("14:30");
  const [valorTicket, setValorTicket] = useState("1000.00");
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

        const closeAtIso = horaCierre
          ? new Date(`${date}T${horaCierre}:00-04:00`).toISOString()
          : null;

        const { data, error } = await supabase
          .from("races")
          .insert({
            owner_id: auth.user!.id,
            track,
            race_number: Number(number),
            race_date: date,
            close_at: closeAtIso,
            valor_ticket: Number(valorTicket.replace(",", ".")),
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
      <h2 className="text-2xl font-bold">Nueva carrera</h2>
      <div className="space-y-1.5">
        <Label htmlFor="track">Hipódromo</Label>
        <Input id="track" value={track} onChange={(e) => setTrack(e.target.value)} required />
      </div>
      <div className="grid grid-cols-3 gap-3">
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
        <div className="space-y-1.5 col-span-2">
          <Label htmlFor="valor">Premio por Tabla (Bs)</Label>
          <Input
            id="valor"
            inputMode="decimal"
            value={valorTicket}
            onChange={(e) => setValorTicket(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="date">Fecha</Label>
          <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="horaCierre">Hora de cierre (Vzla)</Label>
          <Input
            id="horaCierre"
            type="time"
            value={horaCierre}
            onChange={(e) => setHoraCierre(e.target.value)}
            required
          />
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
  const [mult, setMult] = useState("1.00");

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

function HorseRow({
  horse,
  isWinner,
  expuesto,
  jugadas,
  onSaved,
}: {
  horse: Horse & { retired?: boolean; blocked?: boolean };
  isWinner: boolean;
  expuesto: number;
  jugadas: number;
  onSaved: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(horse.name);
  const [mult, setMult] = useState(Number(horse.multiplier).toFixed(2));
  const [saving, setSaving] = useState(false);
  const editable = jugadas === 0;

  async function handleRetirar() {
    if (!window.confirm(`¿Seguro que deseas retirar al ejemplar ${horse.number} · ${horse.name}? Se anularán sus jugadas y se reembolsará el dinero a los jugadores.`)) {
      return;
    }

    try {
      // 1. Buscar todos los tickets activos de este caballo que no estén cancelados
      const { data: ticketsAfectados, error: ticketsErr } = await supabase
        .from("tickets")
        .select("id, player_id, amount, status")
        .eq("horse_id", horse.id)
        .neq("status", "cancelled");

      if (ticketsErr) throw ticketsErr;

      // 2. Procesar el reembolso para cada jugador afectado
      if (ticketsAfectados && ticketsAfectados.length > 0) {
        for (const t of ticketsAfectados) {
          if (!t.player_id) continue;

          // Obtener el balance actual del jugador
          const { data: profileData, error: profileErr } = await supabase
            .from("profiles")
            .select("balance")
            .eq("id", t.player_id)
            .single();

          if (profileErr) continue;

          const balanceActual = Number(profileData?.balance) || 0;
          const montoReintegro = Number(t.amount) || 0;
          const nuevoBalance = balanceActual + montoReintegro;

          // Actualizar el balance del jugador con el reintegro
          const { error: updateProfileErr } = await supabase
            .from("profiles")
            .update({ balance: nuevoBalance })
            .eq("id", t.player_id);

          if (updateProfileErr) throw updateProfileErr;
        }

        // 3. Marcar los tickets de este caballo como cancelados
        const { error: cancelTicketsErr } = await supabase
          .from("tickets")
          .update({ status: "cancelled", payout: 0 })
          .eq("horse_id", horse.id)
          .neq("status", "cancelled");

        if (cancelTicketsErr) throw cancelTicketsErr;
      }

      // 4. Marcar el caballo como retirado en la base de datos
      const { error: updateError } = await supabase
        .from("horses")
        .update({ retired: true })
        .eq("id", horse.id);

      if (updateError) throw updateError;

      toast.success("Caballo retirado, jugadas anuladas y reintegro abonado a los jugadores correctamente.");
      onSaved();
    } catch (err: any) {
      toast.error("Error al procesar el reintegro: " + err.message);
    }
  }

  async function handleBloquear() {
    try {
      const nuevoBloqueo = !horse.blocked;
      const { error } = await supabase
        .from("horses")
        .update({ blocked: nuevoBloqueo })
        .eq("id", horse.id);

      if (error) throw error;

      toast.success(nuevoBloqueo ? "Caballo bloqueado" : "Caballo desbloqueado");
      onSaved();
    } catch (err: any) {
      toast.error("Error al cambiar estado del caballo: " + err.message);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await supabase
        .from("horses")
        .update({
          name,
          multiplier: Number(mult.replace(",", ".")),
        })
        .eq("id", horse.id);

      if (error) throw error;
      toast.success("Ejemplar actualizado");
      setEdit(false);
      onSaved();
    } catch (err: any) {
      toast.error("Error al actualizar: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className={`flex flex-col gap-2 px-3 py-2.5 ${horse.retired ? "opacity-60 bg-muted/30" : ""}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0 flex items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-bold">
            {horse.number}
          </span>
          <div className="min-w-0">
            <p className={`truncate font-semibold ${horse.retired ? "line-through text-muted-foreground" : ""}`}>
              {horse.name} {isWinner && "🏆"}
            </p>
            <p className="text-xs text-muted-foreground">
              Factor: {Number(horse.multiplier).toFixed(2)} · Expuesto: Bs {bs(expuesto)} · {jugadas} jugada(s)
              {horse.retired && <span className="text-destructive font-bold ml-1.5">(RETIRADO / REINTEGRO)</span>}
              {horse.blocked && <span className="text-amber-500 font-bold ml-1.5">(BLOQUEADO)</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 no-print">
          {!horse.retired && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-amber-500"
                title={horse.blocked ? "Desbloquear apuestas al caballo" : "Bloquear apuestas al caballo"}
                onClick={handleBloquear}
              >
                {horse.blocked ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                title="Retirar caballo y procesar reintegro"
                onClick={handleRetirar}
              >
                <Ban className="h-4 w-4" />
              </Button>
            </>
          )}
          {editable && !edit && !horse.retired && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-primary"
              title="Editar nombre o factor"
              onClick={() => setEdit(true)}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>

      {edit && (
        <form onSubmit={handleSaveEdit} className="grid grid-cols-[minmax(0,1fr)_5rem_auto_auto] gap-2 pt-1 no-print">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-8 text-xs"
            placeholder="Nombre"
            required
          />
          <Input
            value={mult}
            onChange={(e) => setMult(e.target.value)}
            className="h-8 text-xs"
            inputMode="decimal"
            placeholder="Factor"
            required
          />
          <Button type="submit" size="sm" className="h-8 px-2" disabled={saving} title="Guardar">
            <Check className="h-4 w-4" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-muted-foreground"
            onClick={() => setEdit(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </form>
      )}
    </li>
  );
}
