// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, ArrowDownLeft, ArrowUpRight, Ticket as TicketIcon, Wallet, History, HelpCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
import { useSession } from "@/hooks/useSession";
import { bs, newTicketCode, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type HorseRow = Horse & {
  retired?: boolean;
  blocked?: boolean;
  amount?: number;
  valor?: number;
  valor_ticket?: number;
  multiplier?: number;
};

type TicketWithHorse = Ticket & {
  horses?: {
    id: string;
    number: number;
    name: string;
    retired?: boolean;
    blocked?: boolean;
  } | null;
};

export const Route = createFileRoute("/_authenticated/pizarra")({
  head: () => ({
    meta: [
      { title: "Pizarra en vivo — Tabla Fija" },
      {
        name: "description",
        content: "Mira la tabla fija de tu banquero, calcula cuánto paga cada caballo y revisa tus tickets.",
      },
      { property: "og:title", content: "Pizarra en vivo — Tabla Fija" },
      { property: "og:description", content: "Multiplicadores fijos, calculadora de pago y el estado de tus tickets." },
    ],
  }),
  component: PizarraPage,
});

function valorDe(h: HorseRow | undefined | null, race: Race | null) {
  return Number(
    h?.amount ?? h?.valor ?? h?.multiplier ?? (race as unknown as { valor_ticket?: number })?.valor_ticket ?? 0,
  );
}

function PizarraPage() {
  const { data: session } = useSession();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const [selectedHorseId, setSelectedHorseId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitAmount, setUnitAmount] = useState("");
  const [saving, setSaving] = useState(false);
  
  const quantityInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const ticketsSectionRef = useRef<HTMLDivElement>(null);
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
      return (data ?? []) as Race[];
    },
  });

  const allRaces = racesQ.data ?? [];
  const races = (fecha ? allRaces.filter((r) => r.race_date === fecha) : allRaces).filter(
    (r) => r.status === "open",
  );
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
      return (data ?? []) as HorseRow[];
    },
  });

  const ticketsQ = useQuery({
    queryKey: ["my-tickets", session?.userId],
    enabled: !!session?.userId,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select(`
          *,
          horses:horse_id (
            id,
            number,
            name,
            retired,
            blocked
          )
        `)
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TicketWithHorse[];
    },
  });

  const horses = horsesQ.data ?? [];
  const tickets = ticketsQ.data ?? [];
  const sinBanquero = session?.role === "jugador" && !session.profile?.banquero_id;
  const saldo = Number(session?.profile?.balance ?? 0);
  const puedeJugar = session?.role === "jugador" && !!session.profile?.banquero_id;
  const maxTablasPermitidas = Number(session?.profile?.max_tablas ?? 40);

  const primerDisponible = horses.find((h) => !h.retired && !h.blocked);
  const horseId = selectedHorseId && horses.some((h) => h.id === selectedHorseId) 
    ? selectedHorseId 
    : primerDisponible?.id || horses[0]?.id || "";
    
  const horse = horses.find((h) => h.id === horseId) ?? primerDisponible ?? null;

  useEffect(() => {
    if (horse) {
      setUnitAmount(String(valorDe(horse, race)));
    }
  }, [horseId, horse, race]);

  useEffect(() => {
    if (!selectedHorseId) return;
    const t = setTimeout(() => {
      quantityInputRef.current?.focus();
      quantityInputRef.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [selectedHorseId]);

  const numTablas = Number.parseInt(quantity, 10) || 1;
  const valorPagoTabla = Number.parseFloat(String(unitAmount).replace(",", ".")) || 0;
  const montoTotal = numTablas * valorPagoTabla;

  const misTablasCaballo = useMemo(
    () =>
      tickets
        .filter((t) => t.race_id === race?.id && t.horse_id === horse?.id && t.status !== "cancelled")
        .reduce((acc, t) => acc + Number(t.multiplier || 0), 0),
    [tickets, race?.id, horse?.id],
  );

  const excederiaLimite = misTablasCaballo + numTablas > maxTablasPermitidas;
  const isHorseInvalid = !horse || !!horse.retired || !!horse.blocked;
  const sinSaldo = montoTotal > saldo;
  const cerrada = !race || race.status !== "open";

  const isRefreshing = racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
      ticketsQ.refetch(),
    ]);
    toast.success("Pizarra actualizada");
  }

  async function registrarJugada() {
    if (!session?.userId || !session.profile?.banquero_id || !race || !horse) return;

    if (horse.retired || horse.blocked) {
      toast.error("Acción denegada: este caballo está retirado o bloqueado y no permite jugadas.");
      return;
    }
    if (excederiaLimite) {
      toast.error(
        `Límite excedido: ya tienes ${misTablasCaballo} tablas en este caballo. Con ${numTablas} más superarías el límite de ${maxTablasPermitidas}.`,
      );
      return;
    }
    if (montoTotal <= 0) {
      toast.error("Escribe cuántas tablas vas a jugar");
      return;
    }
    if (sinSaldo) {
      toast.error("No tienes saldo suficiente");
      return;
    }

    setSaving(true);
    const code = newTicketCode();
    const { error } = await supabase.from("tickets").insert({
      race_id: race.id,
      horse_id: horse.id,
      code,
      player_name: session.profile?.display_name ?? session.email ?? "Jugador",
      player_id: session.userId,
      banquero_id: session.profile.banquero_id,
      amount: montoTotal,
      multiplier: numTablas,
    });
    setSaving(false);

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`Jugada ${code} registrada: ${numTablas} tablas por Bs ${bs(montoTotal)}`);
    setQuantity("1");
    setUnitAmount(String(valorDe(horse, race)));
    qc.invalidateQueries({ queryKey: ["my-tickets"] });
    qc.invalidateQueries({ queryKey: ["session"] });
    quantityInputRef.current?.focus();
    quantityInputRef.current?.select();
  }

  const bloqueado =
    saving || sinSaldo || montoTotal <= 0 || isHorseInvalid || horses.length === 0 || excederiaLimite || cerrada;

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Pizarra" />

      {/* BARRA DE ACCESOS RÁPIDOS CON EL BOTÓN DE MOVIMIENTOS Y AYUDA */}
      <div className="mb-4 grid grid-cols-2 sm:grid-cols-6 gap-2">
        <Button variant="outline" size="sm" className="gap-1.5 h-10 bg-card" asChild>
          <Link to="/depositos">
            <ArrowDownLeft className="h-4 w-4 text-primary" />
            <span>Depósitos</span>
          </Link>
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5 h-10 bg-card" asChild>
          <Link to="/retiros">
            <ArrowUpRight className="h-4 w-4 text-destructive" />
            <span>Retiros</span>
          </Link>
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5 h-10 bg-card" asChild>
          <Link to="/movimientos">
            <History className="h-4 w-4 text-primary" />
            <span>Movimientos</span>
          </Link>
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 h-10 bg-card"
          onClick={() => ticketsSectionRef.current?.scrollIntoView({ behavior: "smooth" })}
        >
          <TicketIcon className="h-4 w-4 text-primary" />
          <span>Jugadas</span>
        </Button>
        <Button variant="secondary" size="sm" className="gap-1.5 h-10 font-bold col-span-2 sm:col-span-1" asChild>
          <div>
            <Wallet className="h-4 w-4 text-primary" />
            <span>Bs {bs(saldo)}</span>
          </div>
        </Button>

        {/* BOTÓN DE AYUDA DETALLADA */}
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 h-10 bg-card col-span-2 sm:col-span-1 border-primary/40 text-primary hover:bg-primary/10">
              <HelpCircle className="h-4 w-4" />
              <span>Ayuda</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-primary" />
                Guía de la Pizarra en Vivo
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Conoce cómo funciona el sistema de apuestas y cómo realizar tus jugadas de forma correcta.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 text-sm mt-2">
              <div className="space-y-1.5">
                <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                  1. Selección de Carrera y Fecha
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Usa el filtro de fechas para ubicar la programación del hipódromo. Selecciona la carrera activa de tu interés para ver la lista de ejemplares disponibles y el precio por cada tabla.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                  2. Registro de Jugadas (Tablas)
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Haz clic sobre el caballo de tu preferencia en la lista o elígelo en el selector del formulario. Ingresa la cantidad de tablas que deseas jugar. El sistema calcula automáticamente el monto total en base al precio de la tabla.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                  3. Restricciones y Saldo
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Verifica contar con saldo suficiente en tu billetera. Ten en cuenta que existe un límite máximo de tablas permitidas por caballo y que las carreras cerradas, bloqueadas o con ejemplares retirados no admiten nuevas jugadas.
                </p>
              </div>

              <div className="space-y-1.5">
                <h4 className="font-semibold text-foreground flex items-center gap-1.5">
                  4. Control de Tickets y Movimientos
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  En la sección inferior <strong>"Mis tickets"</strong> puedes revisar el código único de cada jugada, su estado en tiempo real (en juego, ganados, no pegó o anulados). También puedes acceder al historial completo desde el botón superior de <strong>Movimientos</strong>.
                </p>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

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
            Todavía no estás con ningún banquero. Pídele su código y vincúlate para ver sua tabla.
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

      {races.length > 0 && (
        <label className="mb-4 block space-y-1 text-[11px] uppercase tracking-widest text-muted-foreground">
          Nombre del hipódromo
          <select
            value={race?.id ?? ""}
            onChange={(e) => {
              setRaceId(e.target.value);
              setSelectedHorseId("");
            }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm normal-case tracking-normal text-foreground"
          >
            {races.map((r) => (
              <option key={r.id} value={r.id}>
                {r.track} · {r.race_number}ª
              </option>
            ))}
          </select>
        </label>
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
          
          {/* Premio por cada tabla definido en la carrera (premio_tabla) - Mejorado visualmente */}
          <div className="mt-3 rounded-2xl bg-gradient-to-r from-primary/20 via-primary/10 to-transparent border-2 border-primary/40 p-3.5 flex items-center justify-between shadow-sm">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              🏆 Premio por cada tabla:
            </span>
            <span className="font-display text-xl font-extrabold text-primary tracking-tight">
              Bs {bs(race.premio_tabla || 0)}
            </span>
          </div>


          <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
            {horses.map((h) => {
              const ganador = race.winner_horse_id === h.id;
              const isInactivo = h.retired || h.blocked;
              const seleccionado = h.id === horseId;
              const valCab = valorDe(h, race);
              return (
                <li
                  key={h.id}
                  onClick={() => {
                    if (isInactivo) return;
                    setSelectedHorseId(h.id);
                  }}
                  className={`flex cursor-pointer flex-col justify-between gap-3 px-3.5 py-3.5 sm:flex-row sm:items-center transition-colors ${
                    ganador ? "bg-primary/15" : ""
                  } ${seleccionado ? "ring-2 ring-inset ring-primary bg-primary/5" : ""} ${
                    isInactivo ? "cursor-not-allowed bg-destructive/5 opacity-60" : "hover:bg-muted/50"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-secondary font-display text-base font-bold shadow-xs">
                      {h.number}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate font-semibold text-base">
                        {h.name} {ganador && <span className="text-primary font-bold">· cruzó la raya</span>}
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
                        {!isInactivo ? "Caballo disponible" : "No disponible para jugar"}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    {!isInactivo ? (
                      <div className="inline-flex flex-col sm:flex-row items-start sm:items-center gap-1 sm:gap-2 rounded-xl bg-gradient-to-r from-primary/15 to-primary/5 px-3.5 py-1.5 border border-primary/30 shadow-xs">
                        <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Precio tabla:</span>
                        <span className="font-display text-base font-extrabold text-primary tracking-wide">
                          Bs {bs(valCab)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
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

          {puedeJugar && horses.length > 0 && (
            <form
              ref={formRef}
              className="mt-5 space-y-3 rounded-2xl border bg-background/40 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void registrarJugada();
              }}
            >
              <h3 className="text-xl font-bold">Registrar jugada</h3>

              <div className="space-y-1.5">
                <Label htmlFor="cab" className="font-semibold">Caballo</Label>
                <select
                  id="cab"
                  value={horseId}
                  onChange={(e) => setSelectedHorseId(e.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-medium"
                >
                  {horses.map((h) => {
                    const desc = h.retired ? " [RETIRADO]" : h.blocked ? " [BLOQUEADO]" : "";
                    return (
                      <option key={h.id} value={h.id} disabled={h.retired || h.blocked}>
                        {h.number} · {h.name} · Precio tabla: Bs {bs(valorDe(h, race))}
                        {desc}
                      </option>
                    );
                  })}
                </select>
                {isHorseInvalid && (
                  <p className="text-xs font-semibold text-destructive">
                    El caballo seleccionado está retirado o bloqueado. Por favor elija otro.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="qty" className="font-semibold">Cantidad de tablas</Label>
                  <Input
                    ref={quantityInputRef}
                    id="qty"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (bloqueado) return;
                        formRef.current?.requestSubmit();
                      }
                    }}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="monto" className="font-semibold">Precio de la tabla (Bs)</Label>
                  <Input id="monto" inputMode="decimal" value={unitAmount} readOnly className="font-bold text-primary bg-primary/5" />
                </div>
              </div>

              <div className="space-y-1 rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground border border-border/60">
                <p>
                  Resumen: <strong className="text-foreground">{numTablas} tablas</strong> x{" "}
                  <strong className="text-foreground">Bs {bs(valorPagoTabla)}</strong> ={" "}
                  <strong className="font-bold text-primary">Bs {bs(montoTotal)}</strong>
                </p>
                {excederiaLimite && (
                  <p className="pt-1 font-bold text-destructive">
                    ⚠️ Supera el límite permitido por este caballo ({misTablasCaballo + numTablas}/{maxTablasPermitidas} tablas)
                  </p>
                )}
                {sinSaldo && <p className="font-bold text-destructive">⚠️ No te alcanza el saldo</p>}
              </div>

              <Button type="submit" className="w-full font-bold h-11 text-base shadow-md" disabled={bloqueado}>
                {cerrada
                  ? "Carrera cerrada"
                  : excederiaLimite
                  ? "Supera el límite de tablas"
                  : saving
                  ? "…"
                  : "Registrar jugada"}
              </Button>
            </form>
          )}
        </section>
      ) : (
        !sinBanquero && (
          <p className="rounded-2xl border bg-card p-5 text-center text-sm text-muted-foreground">
            Tu banquero todavía no ha montado carreras.
          </p>
        )
      )}

      <div ref={ticketsSectionRef} />
      <section className="mt-5 rounded-2xl border bg-card p-4">
        <h2 className="text-2xl font-bold">Mis tickets ({tickets.length})</h2>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
          {tickets.map((t) => {
            const h = t.horses;
            const isCancelled = t.status === "cancelled" || h?.retired;

            return (
              <li key={t.id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5 ${isCancelled ? "opacity-60 bg-muted/20" : ""}`}>
                <div className="min-w-0">
                  <p className={`truncate font-semibold ${isCancelled ? "line-through text-muted-foreground" : ""}`}>
                    {t.code}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {h ? `#${h.number} · ${h.name}` : "—"} · {Number(t.multiplier)} tablas · Bs {bs(Number(t.amount))}
                    {isCancelled && <span className="text-destructive font-bold ml-1.5">(ANULADO / RETIRADO)</span>}
                  </p>
                </div>
                <span
                  className={`shrink-0 self-center text-sm font-bold ${
                    isCancelled
                      ? "text-destructive line-through"
                      : t.status === "won"
                      ? "text-primary"
                      : t.status === "lost"
                      ? "text-destructive"
                      : "text-muted-foreground"
                  }`}
                >
                  {isCancelled
                    ? "Anulado"
                    : t.status === "won"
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
              Aún no tienes tickets registrados por tu banquero.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
