import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { RefreshCw, ChevronLeft, ChevronRight, AlertCircle, Share2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs, newTicketCode, statusLabel, type Horse, type Race, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/banquero")({
  head: () => ({
    meta: [
      { title: "Venta del Banquero — Tabla Fija" },
      {
        name: "description",
        content:
          "Vende tickets a tus jugadores con saldo, revisa tus ventas y el balance de tu banca.",
      },
      { property: "og:title", content: "Venta del Banquero — Tabla Fija" },
      {
        property: "og:description",
        content: "Vende tickets con saldo, valida a tus jugadores y mira tus ventas.",
      },
    ],
  }),
  component: () => {
    const { data: session, isLoading } = useSession();

    // Evita el error de 'includes' en undefined mientras carga la sesión
    if (isLoading) {
      return (
        <div className="flex items-center justify-center min-h-[50vh]">
          <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }

    return (
      <RoleGate allowedRoles={["banquero", "admin", "superadmin"]}>
        <AppNav />
        <BanqueroPage />
      </RoleGate>
    );
  },
});

type PlayerRow = { id: string; display_name: string | null; email: string | null; balance: number };

function BanqueroPage() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const racesQ = useQuery({
    queryKey: ["races"],
    refetchInterval: 20_000,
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

  const allMySalesQ = useQuery({
    queryKey: ["all-my-sales", session?.userId],
    enabled: !!session,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, multiplier, race_id, horse_id")
        .eq("banquero_id", session!.userId);
      if (error) throw error;
      return data;
    },
  });

  const ticketsQ = useQuery({
    queryKey: ["my-sales", race?.id, session?.userId],
    enabled: !!race && !!session,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("*")
        .eq("race_id", race!.id)
        .eq("banquero_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Ticket[];
    },
  });

  const playersQ = useQuery({
    queryKey: ["my-players", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance")
        .eq("banquero_id", session!.userId)
        .order("display_name");
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const adminProfileQ = useQuery({
    queryKey: ["my-admin-profile", session?.profile?.admin_id],
    enabled: !!session?.profile?.admin_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, phone")
        .eq("id", session!.profile!.admin_id)
        .single();
      if (error) return null;
      return data as { id: string; display_name: string | null; phone: string | null };
    },
  });

  const horses = horsesQ.data ?? [];
  const tickets = ticketsQ.data ?? [];
  const players = playersQ.data ?? [];
  const allMySales = allMySalesQ.data ?? [];
  const adminProfile = adminProfileQ.data ?? null;

  const maxTablasPermitidas = Number(session?.profile?.max_tablas ?? 40);

  const isRefreshing = racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching || playersQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
      race && session ? ticketsQ.refetch() : Promise.resolve(),
      allMySalesQ.refetch(),
      session ? playersQ.refetch() : Promise.resolve(),
      adminProfileQ.refetch(),
    ]);
    toast.success("Panel actualizado");
  }

  const totals = useMemo(() => {
    const vendido = tickets.reduce((s, t) => s + Number(t.amount), 0);
    const pagado = tickets.reduce((s, t) => s + Number(t.payout), 0);
    return { vendido, pagado, neto: vendido - pagado };
  }, [tickets]);

  function refresh() {
    qc.invalidateQueries({ queryKey: ["my-sales"] });
    qc.invalidateQueries({ queryKey: ["all-my-sales"] });
    qc.invalidateQueries({ queryKey: ["my-players"] });
    qc.invalidateQueries({ queryKey: ["session"] });
  }

  const scrollBy = (offset: number) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: offset, behavior: "smooth" });
    }
  };

  const handleSendWhatsApp = () => {
    if (!race) return;

    let text = `*REPORTE DE VENTAS DE BANQUERO*\n`;
    text += `*Banquero:* ${session?.profile?.display_name || "Banquero"}\n`;
    text += `*Carrera:* ${race.track} - ${race.race_number}ª\n`;
    text += `-----------------------------------\n`;
    text += `*RESUMEN*\n`;
    text += `💵 *Vendido:* Bs ${bs(totals.vendido)}\n`;
    text += `🔴 *Pagado:* Bs ${bs(totals.pagado)}\n`;
    text += `📊 *Balance:* Bs ${bs(totals.neto)}\n`;
    text += `-----------------------------------\n`;
    text += `*TICKETS VENDIDOS (${tickets.length})*\n\n`;

    if (tickets.length === 0) {
      text += `_Sin ventas en esta carrera._\n`;
    } else {
      tickets.forEach((t) => {
        const h = horses.find((x) => x.id === t.horse_id);
        const caballoInfo = h ? `#${h.number} ${h.name}` : "—";
        const estado =
          t.status === "won"
            ? `🟢 Ganó: Bs ${bs(Number(t.payout))}`
            : t.status === "lost"
            ? `🔴 No pegó`
            : `🟡 En juego`;

        text += `• *${t.code}* - ${t.player_name}\n`;
        text += `  Caballo: ${caballoInfo}\n`;
        text += `  Tablas: ${Number(t.multiplier)} | Monto: Bs ${bs(Number(t.amount))}\n`;
        text += `  Estado: ${estado}\n\n`;
      });
    }

    const encodedText = encodeURIComponent(text);

    let rawPhone = adminProfile?.phone ? adminProfile.phone.replace(/[^0-9]/g, "") : "";

    if (rawPhone.startsWith("0")) {
      rawPhone = "58" + rawPhone.slice(1);
    } else if (
      rawPhone.length === 10 &&
      (rawPhone.startsWith("414") ||
        rawPhone.startsWith("424") ||
        rawPhone.startsWith("412") ||
        rawPhone.startsWith("416") ||
        rawPhone.startsWith("426"))
    ) {
      rawPhone = "58" + rawPhone;
    }

    const whatsappUrl = rawPhone
      ? `https://api.whatsapp.com/send?phone=${rawPhone}&text=${encodedText}`
      : `https://api.whatsapp.com/send?text=${encodedText}`;

    window.location.href = whatsappUrl;
  };

  return (
    <div className="container mx-auto max-w-4xl p-4 space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <RaceDateFilter fecha={fecha} setFecha={setFecha} />
        <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Actualizando..." : "Actualizar"}
        </Button>
      </div>

      {!session?.profile?.admin_id && (
        <div className="rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-4 text-sm text-yellow-600 dark:text-yellow-400 flex items-center gap-3">
          <AlertCircle className="h-5 w-5 shrink-0" />
          Todavía ningún administrador te tiene aprobado como banquero, por eso no ves carreras.
        </div>
      )}

      {races.length > 0 && (
        <div className="relative flex items-center">
          <Button
            variant="ghost"
            size="icon"
            className="absolute left-0 z-10 bg-background/80 backdrop-blur-sm shadow-sm"
            onClick={() => scrollBy(-200)}
            title="Desplazar a la izquierda"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <div
            ref={scrollContainerRef}
            className="flex gap-2 overflow-x-auto scrollbar-none px-8 py-1 w-full scroll-smooth"
          >
            {races.map((r) => (
              <button
                key={r.id}
                onClick={() => setRaceId(r.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  r.id === race?.id
                    ? "border-primary bg-primary text-primary-foreground shadow"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/50"
                }`}
              >
                {r.track} · {r.race_number}ª {r.valor_ticket ? `(Val: ${bs(r.valor_ticket)})` : ""}
              </button>
            ))}
          </div>

          <Button
            variant="ghost"
            size="icon"
            className="absolute right-0 z-10 bg-background/80 backdrop-blur-sm shadow-sm"
            onClick={() => scrollBy(200)}
            title="Desplazar a la derecha"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {race ? (
        <>
          <div className="rounded-lg border bg-card p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {race.track} — {race.race_number}ª
              </h2>
              <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-muted">
                {statusLabel[race.status]}
              </span>
            </div>

            <div className="text-xs text-muted-foreground">
              {race.valor_ticket ? `Valor predeterminado del ticket: Bs ${bs(race.valor_ticket)}` : ""}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {horses.map((h) => {
                const isInactivo = h.retired || h.blocked;
                const tablasCaballo = allMySales
                  .filter((t) => t.race_id === race.id && t.horse_id === h.id)
                  .reduce((acc, t) => acc + Number(t.multiplier || 0), 0);

                return (
                  <div
                    key={h.id}
                    className={`flex items-center justify-between p-3 rounded-md border text-sm ${
                      isInactivo ? "bg-muted/50 opacity-60" : "bg-background"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-bold w-6 h-6 flex items-center justify-center rounded-full bg-primary/10 text-primary">
                        {h.number}
                      </span>
                      <div>
                        <div className="font-semibold flex items-center gap-2">
                          {h.name}
                          {h.retired && (
                            <span className="text-[10px] bg-destructive/10 text-destructive px-1.5 py-0.5 rounded">
                              RETIRADO
                            </span>
                          )}
                          {h.blocked && (
                            <span className="text-[10px] bg-warning/10 text-warning px-1.5 py-0.5 rounded">
                              BLOQUEADO
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Tablas vendidas: {tablasCaballo} / {maxTablasPermitidas}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono font-medium text-xs">
                      x{Number(h.multiplier).toFixed(2)}
                    </span>
                  </div>
                );
              })}
              {horses.length === 0 && (
                <div className="col-span-2 text-center py-6 text-sm text-muted-foreground">
                  El administrador aún no ha cargado la tabla de esta carrera.
                </div>
              )}
            </div>
          </div>

          {race.status === "open" && horses.length > 0 && (
            <SellForm
              race={race}
              horses={horses}
              players={players}
              onSaved={refresh}
              allMySales={allMySales}
              maxTablasPermitidas={maxTablasPermitidas}
            />
          )}

          <div className="rounded-lg border bg-card p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Mis ventas</h3>
              <Button variant="outline" size="sm" onClick={handleSendWhatsApp} className="gap-2">
                <Share2 className="h-4 w-4 text-green-600" />
                Enviar a Admin
              </Button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center p-3 rounded-lg bg-muted/50 text-sm">
              <div>
                <span className="block text-xs text-muted-foreground">Vendido</span>
                <span className="font-bold">{bs(totals.vendido)}</span>
              </div>
              <div>
                <span className="block text-xs text-muted-foreground">Pagado</span>
                <span className="font-bold">{bs(totals.pagado)}</span>
              </div>
              <div>
                <span className="block text-xs text-muted-foreground">Balance</span>
                <span className={`font-bold ${totals.neto >= 0 ? "text-primary" : "text-destructive"}`}>
                  {bs(totals.neto)}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              {tickets.map((t) => {
                const h = horses.find((x) => x.id === t.horse_id);
                return (
                  <div key={t.id} className="flex items-center justify-between p-3 rounded-md border text-sm">
                    <div>
                      <div className="font-semibold">
                        {t.code} · {t.player_name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {h ? `${h.number} ${h.name}` : "—"} · {Number(t.multiplier)} tablas · Bs {bs(Number(t.amount))}
                      </div>
                    </div>
                    <div className="text-right font-medium">
                      {t.status === "won"
                        ? `Bs ${bs(Number(t.payout))}`
                        : t.status === "lost"
                        ? "No pegó"
                        : "En juego"}
                    </div>
                  </div>
                );
              })}
              {tickets.length === 0 && (
                <div className="text-center py-6 text-sm text-muted-foreground">
                  Todavía no has vendido en esta carrera.
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          Tu administrador todavía no ha montado carreras.
        </div>
      )}
    </div>
  );
}

function SellForm({
  race,
  horses,
  players,
  onSaved,
  allMySales,
  maxTablasPermitidas,
}: {
  race: Race;
  horses: (Horse & { retired?: boolean; blocked?: boolean })[];
  players: PlayerRow[];
  onSaved: () => void;
  allMySales: { id: string; multiplier: number; race_id: string; horse_id: string }[];
  maxTablasPermitidas: number;
}) {
  const firstAvailable = horses.find((h) => !h.retired && !h.blocked);
  const [playerId, setPlayerId] = useState("");
  const [street, setStreet] = useState("");
  const [horseId, setHorseId] = useState(firstAvailable?.id ?? horses[0]?.id ?? "");

  const [quantity, setQuantity] = useState("1");
  const [unitAmount, setUnitAmount] = useState(() => String(race.valor_ticket ?? "300"));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (race.valor_ticket) {
      setUnitAmount(String(race.valor_ticket));
    }
  }, [race.id, race.valor_ticket]);

  const horse = horses.find((h) => h.id === horseId) ?? firstAvailable;
  const numTablas = Number.parseInt(quantity, 10) || 1;
  
  const valorPagoTabla = Number.parseFloat(unitAmount.replace(",", ".")) || 0;
  const montoTotal = numTablas * valorPagoTabla;
  const valorTicketBase = Number(race.valor_ticket) || 100;

  const pagaTotal = numTablas * valorPagoTabla;

  const player = players.find((p) => p.id === playerId) ?? null;
  const saldo = player ? Number(player.balance) : null;
  const sinSaldo = saldo !== null && montoTotal > saldo;
  const isHorseInvalid = !horse || horse.retired || horse.blocked;

  const tablasActualesCaballo = allMySales
    .filter((t) => t.race_id === race.id && t.horse_id === horse?.id)
    .reduce((acc, t) => acc + Number(t.multiplier || 0), 0);

  const excederiaLimite = tablasActualesCaballo + numTablas > maxTablasPermitidas;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!horse) return;

        if (excederiaLimite) {
          toast.error(
            `Límite excedido: Este caballo ya tiene ${tablasActualesCaballo} tablas. Con ${numTablas} más superarías el límite de ${maxTablasPermitidas} por caballo.`
          );
          return;
        }

        if (horse.retired || horse.blocked) {
          toast.error("Acción denegada: Este caballo está retirado o bloqueado y no permite ventas.");
          return;
        }

        if (sinSaldo) {
          toast.error("Ese jugador no tiene saldo suficiente");
          return;
        }

        if (valorPagoTabla < valorTicketBase) {
          toast.error(`El valor por tabla mínimo debe ser de al menos Bs ${bs(valorTicketBase)}`);
          return;
        }

        const { data: auth } = await supabase.auth.getUser();
        setSaving(true);

        const { error } = await supabase.from("tickets").insert({
          race_id: race.id,
          horse_id: horse.id,
          code: newTicketCode(),
          player_name:
            player?.display_name || player?.email || street.trim() || "Jugador de la calle",
          player_id: playerId || null,
          banquero_id: auth.user!.id,
          amount: montoTotal,
          multiplier: numTablas,
        });

        setSaving(false);

        if (error) {
          toast.error(error.message);
          return;
        }

        toast.success(`Se registró el ticket exitosamente (${numTablas} tablas por Bs ${bs(montoTotal)})`);
        setStreet("");
        setPlayerId("");
        setQuantity("1");
        setUnitAmount(String(race.valor_ticket ?? "300"));
        onSaved();
      }}
      className="rounded-lg border bg-card p-5 space-y-4 shadow-sm"
    >
      <h3 className="font-bold text-base">Vender ticket</h3>

      <div className="space-y-2">
        <Label>Jugador</Label>
        <select
          value={playerId}
          onChange={(e) => setPlayerId(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Jugador de la calle (sin cuenta)</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.display_name ?? p.email} — Bs {bs(Number(p.balance))}
            </option>
          ))}
        </select>
        {saldo !== null ? (
          <div className="text-xs text-muted-foreground">
            Saldo disponible: Bs {bs(saldo)}
            {sinSaldo && " · no le alcanza para esta jugada"}
          </div>
        ) : (
          <Input
            placeholder="Nombre del jugador de la calle..."
            value={street}
            onChange={(e) => setStreet(e.target.value)}
          />
        )}
      </div>

      <div className="space-y-2">
        <Label>Caballo</Label>
        <select
          value={horseId}
          onChange={(e) => setHorseId(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {horses.map((h) => {
            const desc = h.retired ? " [RETIRADO]" : h.blocked ? " [BLOQUEADO]" : "";
            return (
              <option key={h.id} value={h.id} disabled={h.retired || h.blocked}>
                {h.number} · {h.name} · x{Number(h.multiplier).toFixed(2)}
                {desc}
              </option>
            );
          })}
        </select>
        {isHorseInvalid && (
          <div className="text-xs text-destructive">
            El caballo seleccionado está retirado o bloqueado. Por favor elija otro.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Cantidad de tablas</Label>
          <Input
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>

        <div className="space-y-2">
          <Label>Valor por tabla (Pago / Bs)</Label>
          <Input
            type="number"
            step="any"
            value={unitAmount}
            onChange={(e) => setUnitAmount(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="rounded-md bg-muted/50 p-3 text-xs space-y-1">
        <div>
          Resumen: {numTablas} tablas x Bs {bs(valorPagoTabla)} = Monto: Bs {bs(montoTotal)}
        </div>
        <div className="font-semibold text-primary">
          Si pega, premio total: Bs {bs(pagaTotal)}
        </div>
        {excederiaLimite && (
          <div className="text-destructive font-medium pt-1">
            ⚠️ Supera el límite permitido por este caballo ({tablasActualesCaballo + numTablas}/{maxTablasPermitidas} tablas)
          </div>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={saving || isHorseInvalid || sinSaldo || excederiaLimite}>
        {excederiaLimite ? "Supera el límite de tablas" : "Registrar jugada"}
      </Button>
    </form>
  );
}
