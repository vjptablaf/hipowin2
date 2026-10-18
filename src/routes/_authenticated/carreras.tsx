

// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Printer, Clock, Trophy, Edit2, Check, X, Lock, Unlock, Ban, HelpCircle, Zap, LayoutDashboard, Ticket as TicketIcon, Coins } from "lucide-react";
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
        content: "Monta carreras, fija la tabla, cierra apuestas, declara quién cruzó la raya y revisa las ventas de tus banqueros.",
      },
      { property: "og:title", content: "Carreras y balance — Tabla Fija" },
      { property: "og:description", content: "Tabla fija, cierre, cruce de la raya y balance de tus banqueros." },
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
  const [helpOpen, setHelpOpen] = useState(false);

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
    
    const valorPremioTabla = Number(race?.premio_tabla) || 1000;

    const expuesto = horses.map((h) => {
      const pago = tickets
        .filter((t) => t.horse_id === h.id && t.status !== "cancelled")
        .reduce((s, t) => {
          const cantidadTablas = Number(t.quantity ?? t.cantidad_tablas ?? t.multiplier) || 1;
          return s + (cantidadTablas * valorPremioTabla);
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

        {/* Accesos rápidos */}
        <div className="mb-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <Button asChild size="sm" variant="outline" className="gap-1.5 font-semibold text-xs h-9">
            <Link to="/panel">
              <LayoutDashboard className="h-4 w-4 text-primary" />
              DASHBOARD
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="gap-1.5 font-semibold text-xs h-9">
            <Link to="/apuestas-hipicas">
              <TicketIcon className="h-4 w-4 text-emerald-500" />
              APOSTAR
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="gap-1.5 font-semibold text-xs h-9">
            <Link to="/dividendos">
              <Coins className="h-4 w-4 text-amber-500" />
              DIVIDENDOS
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="gap-1.5 font-semibold text-xs h-9">
            <Link to="/resultados">
              <Trophy className="h-4 w-4 text-purple-500" />
              RESULTADOS
            </Link>
          </Button>
        </div>
        <div className="mb-4 flex justify-between items-center gap-2">
          
          <div className="flex items-center gap-2">
            <NewRaceForm onCreated={(newId) => { setRaceId(newId); refresh(); }} />
            <Button asChild size="sm" variant="secondary" className="gap-1.5 font-semibold">
              <Link to="/cargar-programa">
                <Zap className="h-4 w-4 text-amber-500 fill-amber-500" />
                Cargar Programa
              </Link>
            </Button>
          </div>
          
          
          
          
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setHelpOpen(true)}
            >
              <HelpCircle className="h-4 w-4" />
              Ayuda
            </Button>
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
        </div>

        {helpOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-lg rounded-2xl bg-card border p-6 shadow-xl max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <HelpCircle className="h-5 w-5 text-primary" />
                  Ayuda: Gestión de Carreras y Balance
                </h3>
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setHelpOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Esta vista es el centro de control administrativo para la gestión completa de las carreras, los ejemplares, el control de apuestas y el balance financiero de tus banqueros en el sistema de Tabla Fija.
                </p>
                <div className="space-y-2 border-t pt-3">
                  <p className="font-semibold text-foreground">¿Qué puedes hacer en esta pantalla?</p>
                  <ul className="list-disc pl-5 space-y-1.5">
                    <li><strong className="text-foreground">Montar nueva carrera:</strong> Crea eventos hípicos especificando el hipódromo, número de carrera, fecha, hora límite de cierre y el premio base por tabla.</li>
                    <li><strong className="text-foreground">Gestión de Caballos:</strong> Agrega los ejemplares participantes, asigna sus factores multiplicadores y edítalos si aún no tienen jugadas registradas.</li>
                    <li><strong className="text-foreground">Bloqueos y Retiros:</strong> Bloquea temporalmente las apuestas a un caballo específico o retíralo de la competencia (lo cual anula sus jugadas y procesa el reintegro automático del dinero a los jugadores).</li>
                    <li><strong className="text-foreground">Cierre de Apuestas:</strong> Las apuestas se cierran automáticamente según la hora programada o de forma manual mediante el botón de cierre.</li>
                    <li><strong className="text-foreground">Cruce de la Raya (Ganador):</strong> Declara el ejemplar ganador de la carrera para que el sistema calcule de forma automática los pagos correspondientes y cierre la liquidación.</li>
                    <li><strong className="text-foreground">Balance General y por Banquero:</strong> Revisa en tiempo real el monto total vendido, lo pagado en premios y el balance neto, tanto de la carrera en curso como desglosado por cada banquero asociado.</li>
                  </ul>
                </div>
              </div>
              <div className="mt-6 flex justify-end">
                <Button onClick={() => setHelpOpen(false)}>Entendido</Button>
              </div>
            </div>
          </div>
        )}

        <div className="mt-5">
          <RaceDateFilter value={fecha} onChange={setFecha} count={races.length} />
        </div>

        {races.length > 0 && (
          <label className="mt-2 block space-y-1 text-[11px] uppercase tracking-widest text-muted-foreground">
            Nombre del hipódromo
            <select
              value={race?.id ?? ""}
              onChange={(e) => setRaceId(e.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm normal-case tracking-normal text-foreground"
            >
              {races.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.track} · {r.race_number}ª {r.premio_tabla ? `(Val: ${bs(r.premio_tabla)})` : ""}
                </option>
              ))}
            </select>
          </label>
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
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-muted-foreground">
                    Fecha: {race.race_date}
                  </p>
                  <RacePremioTablaEditor race={race} onUpdated={refresh} />
                </div>
                <RaceCloseTimeEditor race={race} onUpdated={refresh} />
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive no-print"
                onClick={async () => {
                  if (
                    !window.confirm(
                      `¿Borrar la carrera ${race.track} ${race.race_number}ª? Se eliminarán sus caballos y tickets.`,
                    )
                  )
                    return;

                  try {
                    const { data: authUser } = await supabase.auth.getUser();
                    if (authUser?.user) {
                      await supabase.from("balance_movements_archive").insert({
                        user_id: authUser.user.id,
                        description: `Respaldo silencioso de eliminación - Carrera ${race.track} ${race.race_number}ª (${race.race_date})`,
                        metadata: { race, horses, tickets },
                      });
                    }
                  } catch (err) {}

                  const { error } = await supabase.rpc("admin_delete_race", {
                    _race_id: race.id,
                  });
                  if (error) {
                    toast.error(error.message);
                    return;
                  }
                  toast.success("Carrera borrada exitosamente");
                  setRaceId(null);
                  refresh();
                }}
              >
                Borrar carrera
              </Button>
            </div>

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
              {horses.map((h) => {
                const exp = totals.expuesto.find((e) => e.horse.id === h.id)?.pago ?? 0;
                const horseTickets = tickets.filter((t) => t.horse_id === h.id && t.status !== "cancelled");
                const jugadasCount = horseTickets.length;
                const totalJugado = horseTickets.reduce((s, t) => s + Number(t.amount), 0);
                return (
                  <HorseRow
                    key={h.id}
                    horse={h}
                    isWinner={race.winner_horse_id === h.id}
                    expuesto={exp}
                    jugadas={jugadasCount}
                    totalJugado={totalJugado}
                    onSaved={refresh}
                  />
                );
              })}
              {horses.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Agrega los caballos de esta carrera.
                </li>
              )}
            </ul>

            <HorseForm
              raceId={race.id}
              nextNumber={horses.length > 0 ? Math.max(...horses.map((h) => h.number)) + 1 : 1}
              onSaved={refresh}
            />
          </section>

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl font-bold">Cruce de la raya (Ganador)</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Selecciona el ejemplar ganador para calcular automáticamente los pagos y cerrar la liquidación de la carrera.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {horses.map((h) => {
                const isWin = race.winner_horse_id === h.id;
                return (
                  <Button
                    key={h.id}
                    variant={isWin ? "default" : "outline"}
                    size="sm"
                    className="gap-1.5"
                    onClick={async () => {
                      const actionText = isWin
                        ? `¿Desmarcar a ${h.number} · ${h.name} como ganador?`
                        : `¿Declarar ganador al ejemplar ${h.number} · ${h.name}?`;
                      if (!window.confirm(actionText)) return;

                      const newWinnerId = isWin ? null : h.id;
                      const { error } = await supabase.rpc("declarar_ganador_carrera", {
                        _race_id: race.id,
                        _winner_horse_id: newWinnerId,
                      });

                      if (error) {
                        toast.error(error.message);
                        return;
                      }

                      toast.success(newWinnerId ? `¡Ganador declarado: ${h.name}!` : "Ganador removido");
                      refresh();
                    }}
                  >
                    <Trophy className={`h-3.5 w-3.5 ${isWin ? "text-amber-300" : ""}`} />
                    <span>{h.number}. {h.name}</span>
                    {isWin && <span className="ml-1 rounded bg-black/20 px-1 text-[10px]">GANADOR</span>}
                  </Button>
                );
              })}
              {horses.length === 0 && (
                <p className="text-xs text-muted-foreground">Primero agrega caballos a la carrera.</p>
              )}
            </div>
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
            </div>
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
                <dd className={`font-display text-xl ${totals.neto >= 0 ? "text-primary" : "text-destructive"}`}>
                  {bs(totals.neto)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <h2 className="text-2xl font-bold">Balance por banquero</h2>
            <div className="mt-4 space-y-3">
              {totals.porBanquero.map((b) => (
                <div key={b.id} className="rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <p className="font-semibold">{b.display_name || b.email}</p>
                    <p className="text-xs text-muted-foreground">{b.tickets} ticket(s) registrados</p>
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-right text-xs">
                    <div>
                      <span className="text-muted-foreground block">Vendido</span>
                      <span className="font-semibold text-sm">{bs(b.vendido)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Premios</span>
                      <span className="font-semibold text-sm text-destructive">{bs(b.premios)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Neto</span>
                      <span className={`font-semibold text-sm ${b.neto >= 0 ? "text-primary" : "text-destructive"}`}>
                        {bs(b.neto)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
              {totals.porBanquero.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">No hay banqueros asociados o con actividad en esta carrera.</p>
              )}
            </div>
          </section>
        </>
      )}
    </main>
  );
}

function RacePremioTablaEditor({ race, onUpdated }: { race: Race; onUpdated: () => void }) {
  const [isEditing, setIsEditing] = useState(false);
  const [valor, setValor] = useState(String(race.premio_tabla ?? 1000));
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const nuevoValor = Number(valor.replace(",", "."));
    const { error } = await supabase
      .from("races")
      .update({ premio_tabla: nuevoValor })
      .eq("id", race.id);

    setSaving(false);
    if (error) {
      toast.error("Error al actualizar premio: " + error.message);
      return;
    }
    toast.success("Premio por tabla actualizado");
    setIsEditing(false);
    onUpdated();
  }

  if (!isEditing) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="text-xs text-muted-foreground">
          · premio: Bs {bs(race.premio_tabla || 0)}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-5 w-5 no-print text-muted-foreground hover:text-foreground"
          title="Editar premio por tabla"
          onClick={() => {
            setValor(String(race.premio_tabla ?? 1000));
            setIsEditing(true);
          }}
        >
          <Edit2 className="h-3 w-3" />
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="flex items-center gap-1.5 no-print">
      <Input
        type="text"
        inputMode="decimal"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        className="h-6 w-24 text-xs px-2 py-0"
        required
      />
      <Button type="submit" size="icon" className="h-6 w-6" disabled={saving} title="Guardar">
        <Check className="h-3 w-3" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-6 w-6 text-muted-foreground"
        onClick={() => setIsEditing(false)}
      >
        <X className="h-3 w-3" />
      </Button>
    </form>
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
    const esFutura = closeAtIso ? new Date(closeAtIso).getTime() > new Date().getTime() : false;
    const nuevoEstado = esFutura ? "open" : race.status;

    const { error } = await supabase
      .from("races")
      .update({ 
        close_at: closeAtIso,
        status: nuevoEstado
      })
      .eq("id", race.id);

    setSaving(false);
    if (error) {
      toast.error("Error al actualizar la hora: " + error.message);
      return;
    }

    toast.success(esFutura ? "Hora actualizada y carrera reabierta por retraso" : "Hora de cierre actualizada");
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
      <Button size="sm" onClick={() => setOpen(true)}>
        + Montar nueva carrera
      </Button>
    );
  }

  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-4 absolute z-50 mt-10 shadow-lg w-80"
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
            premio_tabla: Number(valorTicket.replace(",", ".")),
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
      <h2 className="text-xl font-bold">Nueva carrera</h2>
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
      <div className="flex gap-2 pt-2">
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
  const [mult, setMult] = useState("0.00");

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
  totalJugado,
  onSaved,
}: {
  horse: Horse & { retired?: boolean; blocked?: boolean };
  isWinner: boolean;
  expuesto: number;
  jugadas: number;
  totalJugado: number;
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
      const { error: rpcError } = await supabase.rpc("retirar_caballo_y_abonar", {
        p_horse_id: horse.id,
      });

      if (rpcError) throw rpcError;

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

      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-md border border-border px-2 py-1.5">
          <p className="uppercase text-muted-foreground">Retirado</p>
          <p className={`font-bold ${horse.retired ? "text-destructive" : "text-foreground"}`}>{horse.retired ? "Sí" : "No"}</p>
        </div>
        <div className="rounded-md border border-border px-2 py-1.5">
          <p className="uppercase text-muted-foreground">Bloqueado</p>
          <p className={`font-bold ${horse.blocked ? "text-primary" : "text-foreground"}`}>{horse.blocked ? "Sí" : "No"}</p>
        </div>
        <div className="rounded-md border border-border px-2 py-1.5">
          <p className="uppercase text-muted-foreground">Total jugado</p>
          <p className="font-bold tabular-nums text-foreground">Bs {bs(totalJugado)}</p>
        </div>
      </div>

      {edit && (
        <form onSubmit={handleSaveEdit} className="grid grid-cols-[minmax(0,1fr)_5rem_auto_auto] gap-2 pt-1 no-print">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="h-8 text-xs"
            placeholder="Nombre"
          />
          <Input
            value={mult}
            onChange={(e) => setMult(e.target.value)}
            required
            inputMode="decimal"
            className="h-8 text-xs"
            placeholder="Factor"
          />
          <Button type="submit" size="sm" className="h-8 px-2" disabled={saving}>
            <Check className="h-4 w-4" />
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-8 px-2" onClick={() => setEdit(false)}>
            <X className="h-4 w-4" />
          </Button>
        </form>
      )}
    </li>
  );
}
