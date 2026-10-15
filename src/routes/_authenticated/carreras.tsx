// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Printer, Clock, Trophy, Edit2, Check, X, HelpCircle } from "lucide-react";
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

  const API_URL = import.meta.env.VITE_API_URL || "";

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Antes se usaba: 
  // const { data: auth } = await supabase.auth.getUser();
  // const { data, error } = await supabase.from("races").select("*").eq("owner_id", auth.user!.id)...
  // 
  // CAMBIO APLICADO: 
  // Se reemplazó por un `fetch` directo hacia tu backend en Go (`${API_URL}/api/races`).
  // ==========================================
  const racesQ = useQuery({
    queryKey: ["my-races"],
    refetchInterval: 20_000,
    queryFn: async () => {
      const response = await fetch(`${API_URL}/api/races`);
      if (!response.ok) throw new Error("Error al cargar las carreras");
      return (await response.json()) as Race[];
    },
  });

  const allRaces = racesQ.data ?? [];
  const races = fecha ? allRaces.filter((r) => r.race_date === fecha) : allRaces;
  const race = races.find((r) => r.id === raceId) ?? races[0] ?? null;

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se eliminó la consulta directa a la tabla `horses` mediante el SDK de Supabase:
  // supabase.from("horses").select("*").eq("race_id", race!.id)
  // 
  // CAMBIO APLICADO:
  // Se adaptó a una ruta REST de tu API en Go.
  // ==========================================
  const horsesQ = useQuery({
    queryKey: ["horses", race?.id],
    enabled: !!race,
    refetchInterval: 20_000,
    queryFn: async () => {
      const response = await fetch(`${API_URL}/api/races/${race!.id}/horses`);
      if (!response.ok) throw new Error("Error al cargar los caballos");
      return (await response.json()) as (Horse & { retired?: boolean; blocked?: boolean; amount?: number; valor?: number })[];
    },
  });

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se eliminó la consulta directa a la tabla `tickets` mediante el SDK de Supabase:
  // supabase.from("tickets").select("*").eq("race_id", race!.id)
  // 
  // CAMBIO APLICADO:
  // Se adaptó a la API REST de Go.
  // ==========================================
  const ticketsQ = useQuery({
    queryKey: ["tickets", race?.id],
    enabled: !!race,
    refetchInterval: 20_000,
    queryFn: async () => {
      const response = await fetch(`${API_URL}/api/races/${race!.id}/tickets`);
      if (!response.ok) throw new Error("Error al cargar los tickets");
      return (await response.json()) as Ticket[];
    },
  });

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se eliminó la consulta de perfiles y banqueros con Supabase:
  // supabase.from("profiles").select("id, display_name, email").eq("admin_id", auth.user!.id)
  // 
  // CAMBIO APLICADO:
  // Se consulta a través del endpoint de banqueros en tu API de Go.
  // ==========================================
  const banquerosQ = useQuery({
    queryKey: ["my-banqueros"],
    queryFn: async () => {
      const response = await fetch(`${API_URL}/api/v1/banqueros`);
      if (!response.ok) throw new Error("Error al cargar los banqueros");
      return await response.json();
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
        <div className="mb-4 flex justify-between items-center gap-2">
          <div className="flex items-center gap-2">
            <NewRaceForm onCreated={(newId) => { setRaceId(newId); refresh(); }} />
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

              {/* ========================================== */}
              {/* [LOVABLE / SUPABASE REMOVIDO]: */}
              {/* Se eliminó el respaldo en `balance_movements_archive` y la llamada a RPC `admin_delete_race` usando Supabase. */}
              {/* CAMBIO APLICADO: Se cambió por un método `DELETE` a la API de Go. */}
              {/* ========================================== */}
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
                    const response = await fetch(`${API_URL}/api/races/${race.id}`, {
                      method: "DELETE",
                    });
                    if (!response.ok) {
                      const errData = await response.json();
                      throw new Error(errData.message || "Error al borrar la carrera");
                    }
                    toast.success("Carrera borrada exitosamente");
                    setRaceId(null);
                    refresh();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "No se pudo borrar la carrera");
                  }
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
                  // ==========================================
                  // [LOVABLE / SUPABASE REMOVIDO]:
                  // Se eliminó la llamada RPC `declarar_ganador_carrera` de Supabase.
                  // CAMBIO APLICADO: Se cambió por un POST al endpoint de ganador en Go.
                  // ==========================================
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
                      try {
                        const response = await fetch(`${API_URL}/api/races/${race.id}/winner`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ winner_horse_id: newWinnerId }),
                        });
                        if (!response.ok) throw new Error("Error al declarar ganador");
                        toast.success(newWinnerId ? `¡Ganador declarado: ${h.name}!` : "Ganador removido");
                        refresh();
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Error al actualizar ganador");
                      }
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
                // ==========================================
                // [LOVABLE / SUPABASE REMOVIDO]:
                // Se eliminó el update directo a `.from("races").update({ status: "closed" })` con Supabase.
                // CAMBIO APLICADO: Se cambió por un POST al endpoint de estado en Go.
                // ==========================================
                <Button
                  variant="secondary"
                  onClick={async () => {
                    try {
                      const response = await fetch(`${API_URL}/api/races/${race.id}/status`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: "closed" }),
                      });
                      if (!response.ok) throw new Error("Error al cerrar apuestas");
                      toast.success("Apuestas cerradas");
                      refresh();
                    } catch (err) {
                      toast.error("No se pudo cerrar la carrera");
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
  const API_URL = import.meta.env.VITE_API_URL || "";

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se quitó el update directo con `.from("races").update(...)` de Supabase.
  // CAMBIO APLICADO: Se cambió por un método `PATCH` hacia el API de Go.
  // ==========================================
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const nuevoValor = Number(valor.replace(",", "."));
    try {
      const response = await fetch(`${API_URL}/api/races/${race.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ premio_tabla: nuevoValor }),
      });
      if (!response.ok) throw new Error("Error al actualizar premio");
      toast.success("Premio por tabla actualizado");
      setIsEditing(false);
      onUpdated();
    } catch (err) {
      toast.error("No se pudo actualizar el premio");
    } finally {
      setSaving(false);
    }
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
  const API_URL = import.meta.env.VITE_API_URL || "";

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se quitó el update directo a Supabase para hora de cierre.
  // CAMBIO APLICADO: Se cambió por un método `PATCH` hacia el API en Go.
  // ==========================================
  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    
    const closeAtIso = hora ? new Date(`${race.race_date}T${hora}:00-04:00`).toISOString() : null;
    const esFutura = closeAtIso ? new Date(closeAtIso).getTime() > new Date().getTime() : false;
    const nuevoEstado = esFutura ? "open" : race.status;

    try {
      const response = await fetch(`${API_URL}/api/races/${race.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ close_at: closeAtIso, status: nuevoEstado }),
      });
      if (!response.ok) throw new Error("Error al actualizar la hora");
      toast.success(esFutura ? "Hora actualizada y carrera reabierta por retraso" : "Hora de cierre actualizada");
      setIsEditing(false);
      onUpdated();
    } catch (err) {
      toast.error("No se pudo actualizar la hora de cierre");
    } finally {
      setSaving(false);
    }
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
  const API_URL = import.meta.env.VITE_API_URL || "";

  if (!open) {
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        + Montar nueva carrera
      </Button>
    );
  }

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se eliminó el `.from("races").insert(...)` directo con Supabase SDK.
  // CAMBIO APLICADO: Se cambió por un método `POST` hacia el backend en Go.
  // ==========================================
  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-4 absolute z-50 mt-10 shadow-lg w-80"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);

        const closeAtIso = horaCierre
          ? new Date(`${date}T${horaCierre}:00-04:00`).toISOString()
          : null;

        const userData = JSON.parse(localStorage.getItem("user") || "{}");

        try {
          const response = await fetch(`${API_URL}/api/races`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              owner_id: userData.id,
              track,
              race_number: Number(number),
              race_date: date,
              close_at: closeAtIso,
              premio_tabla: Number(valorTicket.replace(",", ".")),
            }),
          });
          if (!response.ok) throw new Error("Error al crear carrera");
          const data = await response.json();
          toast.success("Carrera montada");
          setOpen(false);
          onCreated(data.id as string);
        } catch (err) {
          toast.error("No se pudo crear la carrera");
        } finally {
          setSaving(false);
        }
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
  const API_URL = import.meta.env.VITE_API_URL || "";

  // ==========================================
  // [LOVABLE / SUPABASE REMOVIDO]:
  // Se quitó el insert directo con `.from("horses").insert(...)` de Supabase.
  // CAMBIO APLICADO: Se cambió por un método `POST` al endpoint de caballos en Go.
  // ==========================================
  return (
    <form
      className="mt-4 grid grid-cols-[3.5rem_minmax(0,1fr)_4.5rem] gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          const response = await fetch(`${API_URL}/api/races/${raceId}/horses`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              number: Number(number),
              name,
              multiplier: Number(mult.replace(",", ".")),
            }),
          });
          if (!response.ok) throw new Error("Error al agregar caballo");
          setName("");
          setNumber(String(Number(number) + 1));
          onSaved();
        } catch (err) {
          toast.error("No se pudo agregar el caballo");
        }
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
