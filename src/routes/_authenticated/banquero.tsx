/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { RefreshCw, ChevronLeft, ChevronRight, Share2, Bell, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RaceDateFilter } from "@/components/RaceDateFilter";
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
        content: "Vende tickets a tus jugadores con saldo, revisa tus ventas y el balance de tu banca.",
      },
      { property: "og:title", content: "Venta del Banquero — Tabla Fija" },
      { property: "og:description", content: "Vende tickets con saldo, valida a tus jugadores y mira tus ventas." },
    ],
  }),
  component: () => {
    const { data: session, isLoading } = useSession();

    if (isLoading || !session?.profile) {
      return (
        <div className="flex items-center justify-center min-h-[50vh]">
          <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      );
    }

    const role = session.profile.role;
    const allowedRoles = ["banquero", "admin", "superadmin"];
    if (role && !allowedRoles.includes(role)) {
      return (
        <div className="p-6 text-center text-destructive font-semibold">
          Saan nga agbalbaleg ti deretso mo a mangtaksi iti daytoy a paset.
        </div>
      );
    }

    return <BanqueroPage />;
  },
});

type PlayerRow = { id: string; display_name: string | null; email: string | null; balance: number };
type DepositoRequest = {
  id: string;
  player_id: string;
  banquero_id: string;
  amount: number;
  banco_destino: string;
  telefono_destino: string;
  cedula_destino: string;
  banco_origen: string;
  telefono_origen: string;
  referencia: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  profiles?: { display_name: string | null; email: string | null };
};

function BanqueroPage() {
  const qc = useQueryClient();
  const { data: session } = useSession();
  const [raceId, setRaceId] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  
  const [selectedHorseId, setSelectedHorseId] = useState<string>("");
  const quantityInputRef = useRef<HTMLInputElement>(null);

  const requestsQ = useQuery({
    queryKey: ["banquero-depositos", session?.userId],
    enabled: !!session?.userId,
    refetchInterval: 10_000,
    queryFn: async () => {
      const { data: depositos, error } = await supabase
        .from("depositos")
        .select("*")
        .eq("banquero_id", session!.userId)
        .eq("status", "pending")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Biddut iti panangala kadagiti deposito:", error);
        return [] as DepositoRequest[];
      }

      if (!depositos || depositos.length === 0) return [];

      const playerIds = [...new Set(depositos.map((d) => d.player_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", playerIds);

      return depositos.map((dep) => {
        const prof = profiles?.find((p) => p.id === dep.player_id);
        return {
          ...dep,
          profiles: {
            display_name: prof?.display_name || null,
            email: prof?.email || null,
          },
        };
      });
    },
  });

  const pendingRequests = requestsQ.data ?? [];

  async function handleApproveReject(id: string, action: "approved" | "rejected", playerId: string, amount: number) {
    try {
      const { error: txError } = await supabase
        .from("depositos")
        .update({ status: action })
        .eq("id", id);

      if (txError) throw txError;

      if (action === "approved") {
        const { data: playerProfile, error: pError } = await supabase
          .from("profiles")
          .select("balance")
          .eq("id", playerId)
          .single();

        if (pError) throw pError;

        const currentBalance = Number(playerProfile?.balance || 0);
        const newBalance = currentBalance + Number(amount);

        const { error: balError } = await supabase
          .from("profiles")
          .update({ balance: newBalance })
          .eq("id", playerId);

        if (balError) throw balError;
      }

      toast.success(action === "approved" ? "Naaprobaren ti deposito ken naidulinen ti saldo" : "NaREHUSAR ti deposito");
      qc.invalidateQueries({ queryKey: ["banquero-depositos"] });
      qc.invalidateQueries({ queryKey: ["my-players"] });
    } catch (err: any) {
      toast.error("Biddut iti pannakaaramid ti transaksion: " + (err.message || "Saan nga am-ammo"));
    }
  }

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

  useEffect(() => {
    setSelectedHorseId("");
  }, [race?.id]);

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
      return data as (Horse & { retired?: boolean; blocked?: boolean; amount?: number; valor?: number; valor_ticket?: number })[];
    },
  });

  const allMySalesQ = useQuery({
    queryKey: ["all-my-sales", session?.userId],
    enabled: !!session,
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select("id, multiplier, race_id, horse_id, status")
        .eq("banquero_id", session!.userId)
        .neq("status", "cancelled");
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
  const isRefreshing = racesQ.isFetching || horsesQ.isFetching || ticketsQ.isFetching || playersQ.isFetching || requestsQ.isFetching;

  async function handleRefresh() {
    await Promise.all([
      racesQ.refetch(),
      race ? horsesQ.refetch() : Promise.resolve(),
      race && session ? ticketsQ.refetch() : Promise.resolve(),
      allMySalesQ.refetch(),
      session ? playersQ.refetch() : Promise.resolve(),
      adminProfileQ.refetch(),
      requestsQ.refetch(),
    ]);
    toast.success("Naaktualisaren ti panel");
  }

  const totals = useMemo(() => {
    const vigentes = tickets.filter((t) => {
      const h = horses.find((x) => x.id === t.horse_id);
      return t.status !== "cancelled" && !h?.retired;
    });
    const vendido = vigentes.reduce((s, t) => s + Number(t.amount), 0);
    const pagado = vigentes.reduce((s, t) => s + Number(t.payout || 0), 0);
    return { vendido, pagado, neto: vendido - pagado };
  }, [tickets, horses]);

  const scrollBy = (offset: number) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: offset, behavior: "smooth" });
    }
  };

  const handleSelectHorseFromList = (horseId: string, isInactive: boolean) => {
    if (isInactive) {
      toast.error("Daytoy a kabalio ket naarkos wenno nabalda.");
      return;
    }
    setSelectedHorseId(horseId);
    
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (quantityInputRef.current) {
          quantityInputRef.current.focus();
          quantityInputRef.current.select();
        }
      });
    });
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
    text += `*TICKETS (${tickets.length})*\n\n`;

    if (tickets.length === 0) {
      text += `_Awan paggatang iti daytoy a karera._\n`;
    } else {
      tickets.forEach((t) => {
        const h = horses.find((x) => x.id === t.horse_id);
        const isCancelled = t.status === "cancelled" || h?.retired;
        const caballoInfo = h ? `#${h.number} ${h.name}` : "—";
        const estado = isCancelled
          ? `❌ Naka-anular`
          : t.status === "won"
          ? `🟢 Nangabak: Bs ${bs(Number(t.payout || 0))}`
          : t.status === "lost"
          ? `🔴 Saan a nangabak`
          : `🟡 Agay-ayam pay`;

        text += `• *${t.code}* - ${t.player_name}\n`;
        text += `  Kabalio: ${caballoInfo}\n`;
        text += `  Tablas: ${Number(t.multiplier)} | Gատ: Bs ${bs(Number(t.amount))}\n`;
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
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Aggatang / Aglakako" />

      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="rounded-xl border bg-card px-3 py-1.5 text-xs flex items-center gap-2">
          <span className="text-muted-foreground">Panel ti Banquero</span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Agpabaro..." : "Agpabaro"}
          </Button>
        </div>
      </div>

      {/* SEKSION DAGITI DEPOSITO NGA AGPAIDEP */}
      <section id="pending-requests-section" className="mb-5 rounded-2xl border bg-card p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" />
            Dagiti Deposito Dagiti Manangibaba
          </h2>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${pendingRequests.length > 0 ? "bg-destructive text-destructive-foreground animate-pulse" : "bg-secondary text-secondary-foreground"}`}>
            {pendingRequests.length} agpayso
          </span>
        </div>

        {pendingRequests.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-3 bg-muted/30 rounded-xl border border-dashed">
            Awan ti kiddaw a deposito a nakatalaaw ita.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((req) => {
              const playerName = req.profiles?.display_name || req.profiles?.email || "Manangibaba";
              return (
                <div key={req.id} className="flex flex-col gap-2 rounded-xl border bg-muted/20 p-3 shadow-xs">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm">
                      {playerName} — <span className="text-primary font-bold">Deposito</span>
                    </p>
                    <span className="font-display text-base text-primary font-bold">
                      Bs {bs(Number(req.amount))}
                    </span>
                  </div>

                  <div className="text-xs text-muted-foreground grid grid-cols-2 gap-1 bg-background/60 p-2 rounded-lg border">
                    <p><strong>Ref:</strong> {req.referencia}</p>
                    <p><strong>Bco. Destino:</strong> {req.banco_destino}</p>
                    <p><strong>Bco. Origen:</strong> {req.banco_origen}</p>
                    <p><strong>Telf. Origen:</strong> {req.telefono_origen}</p>
                  </div>

                  <div className="flex items-center gap-2 justify-end pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 border-destructive text-destructive hover:bg-destructive hover:text-white"
                      onClick={() => handleApproveReject(req.id, "rejected", req.player_id, Number(req.amount))}
                    >
                      <X className="h-4 w-4" /> Ikonsehal / Rehusar
                    </Button>
                    <Button
                      size="sm"
                      className="gap-1 bg-primary text-primary-foreground hover:bg-primary/90"
                      onClick={() => handleApproveReject(req.id, "approved", req.player_id, Number(req.amount))}
                    >
                      <Check className="h-4 w-4" /> Aprobar ken I-dulin
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {!session?.profile?.admin_id && (
        <section className="mb-4 rounded-2xl border border-primary/40 bg-card p-4">
          <p className="text-sm text-muted-foreground">
            Awan pay ti administrador a nangaprobar kenka kas banquero, isu nga awan pay ti makitam a karera.
          </p>
        </section>
      )}

      <RaceDateFilter value={fecha} onChange={setFecha} count={races.length} />

      {races.length > 0 && (
        <div className="mb-4 flex items-center gap-1 rounded-md border bg-card p-1.5 shadow-sm">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 rounded bg-muted/50 hover:bg-muted"
            onClick={() => scrollBy(-200)}
            title="I-sukat ti kannigid"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>

          <div
            ref={scrollContainerRef}
            className="flex flex-1 gap-2 overflow-x-auto scroll-smooth px-1 py-1 [scrollbar-width:thin]"
            style={{ scrollbarColor: "hsl(var(--muted-foreground) / 0.5) transparent" }}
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
            className="h-8 w-8 shrink-0 rounded bg-muted/50 hover:bg-muted"
            onClick={() => scrollBy(200)}
            title="I-sukat ti kannawan"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {race ? (
        <>
          <section className="rounded-2xl border bg-card p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <h2 className="truncate text-2xl">
                {race.track} — {race.race_number}ª
              </h2>
              <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-[11px] font-bold uppercase">
                {statusLabel[race.status]}
              </span>
            </div>

            <p className="mt-1 text-xs text-muted-foreground">
              {race.valor_ticket ? `Presio ti ticket: Bs ${bs(race.valor_ticket)}` : ""}
              {" · I-click ti kabalio tapno piliem a dagus"}
            </p>

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
              {horses.map((h) => {
                const isInactivo = h.retired || h.blocked;
                const tablasCaballo = allMySales
                  .filter((t) => t.race_id === race.id && t.horse_id === h.id)
                  .reduce((acc, t) => acc + Number(t.multiplier || 0), 0);

                const caballoLleno = tablasCaballo >= maxTablasPermitidas;
                const valCaballo = Number(h.amount ?? h.valor ?? h.multiplier ?? 0);

                return (
                  <li
                    key={h.id}
                    onClick={() => handleSelectHorseFromList(h.id, Boolean(isInactivo))}
                    className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors hover:bg-muted/40 ${
                      isInactivo ? "opacity-60 bg-destructive/5 cursor-not-allowed" : ""
                    }`}
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-secondary font-display">
                      {h.number}
                    </span>

                    <div className="min-w-0">
                      <p className="truncate font-semibold flex items-center gap-2">
                        {h.name}
                        {h.retired && (
                          <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                            NAARKOS
                          </span>
                        )}
                        {h.blocked && (
                          <span className="rounded bg-destructive px-1.5 py-0.5 text-[10px] font-bold text-destructive-foreground">
                            NAKORPAT
                          </span>
                        )}
                      </p>
                      <p className={`text-[11px] font-medium ${caballoLleno ? "text-destructive" : "text-muted-foreground"}`}>
                        Naigatang: {tablasCaballo} / {maxTablasPermitidas} · Val: Bs {bs(valCaballo)}
                      </p>
                    </div>
                    <span className="shrink-0 font-display text-lg text-primary">
                      x{bs(valCaballo)}
                    </span>
                  </li>
                );
              })}
              {horses.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Awan pay ti tabla daytoy a karera.
                </li>
              )}
            </ul>
          </section>

          {race.status === "open" && horses.length > 0 && (
            <SellForm
              race={race}
              horses={horses}
              players={players}
              onSaved={() => {
                qc.invalidateQueries({ queryKey: ["my-sales"] });
                qc.invalidateQueries({ queryKey: ["all-my-sales"] });
                qc.invalidateQueries({ queryKey: ["my-players"] });
                qc.invalidateQueries({ queryKey: ["session"] });
                qc.invalidateQueries({ queryKey: ["horses"] });
              }}
              allMySales={allMySales}
              maxTablasPermitidas={maxTablasPermitidas}
              selectedHorseId={selectedHorseId}
              setSelectedHorseId={setSelectedHorseId}
              quantityInputRef={quantityInputRef}
            />
          )}

          <section className="mt-5 rounded-2xl border bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl">Dagiti Inlakok</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2 border-emerald-600 text-emerald-600 hover:bg-emerald-600 hover:text-white"
                onClick={handleSendWhatsApp}
              >
                <Share2 className="h-4 w-4" />
                Ibaon iti Admin
              </Button>
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Naibalda</dt>
                <dd className="font-display text-xl">{bs(totals.vendido)}</dd>
              </div>
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Nabayar</dt>
                <dd className="font-display text-xl text-destructive">{bs(totals.pagado)}</dd>
              </div>
              <div className="rounded-xl border p-3">
                <dt className="text-[11px] uppercase text-muted-foreground">Balansi</dt>
                <dd
                  className={`font-display text-xl ${totals.neto >= 0 ? "text-primary" : "text-destructive"}`}
                >
                  {bs(totals.neto)}
                </dd>
              </div>
            </dl>

            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border">
              {tickets.map((t) => {
                const h = horses.find((x) => x.id === t.horse_id);
                const isCancelled = t.status === "cancelled" || h?.retired;
                return (
                  <li key={t.id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-3 px-3 py-2.5 ${isCancelled ? "opacity-60 bg-muted/20" : ""}`}>
                    <div className="min-w-0">
                      <p className={`truncate font-semibold ${isCancelled ? "line-through text-muted-foreground" : ""}`}>
                        {t.code} · {t.player_name}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {h ? `${h.number} ${h.name}` : "—"} · {Number(t.multiplier)} tablas · Bs {bs(Number(t.amount))}
                        {isCancelled && <span className="text-destructive font-bold ml-1.5">(NAANULAR / NAARKOS)</span>}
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
                        ? "Naanular"
                        : t.status === "won"
                        ? `Bs ${bs(Number(t.payout || 0))}`
                        : t.status === "lost"
                        ? "Saan a nagballigi"
                        : "Agay-ayam pay"}
                    </span>
                  </li>
                );
              })}
              {tickets.length === 0 && (
                <li className="px-3 py-5 text-center text-sm text-muted-foreground">
                  Awan pay ti nailakom daytoy a karera.
                </li>
              )}
            </ul>
          </section>
        </>
      ) : (
        <p className="rounded-2xl border bg-card p-5 text-center text-sm text-muted-foreground">
          Awan pay ti insagana ti administrador a karera.
        </p>
      )}
    </main>
  );
}

function SellForm({
  race,
  horses,
  players,
  onSaved,
  allMySales,
  maxTablasPermitidas,
  selectedHorseId,
  setSelectedHorseId,
  quantityInputRef,
}: {
  race: Race;
  horses: (Horse & { retired?: boolean; blocked?: boolean; amount?: number; valor?: number; valor_ticket?: number })[];
  players: PlayerRow[];
  onSaved: () => void;
  allMySales: { id: string; multiplier: number; race_id: string; horse_id: string }[];
  maxTablasPermitidas: number;
  selectedHorseId: string;
  setSelectedHorseId: (id: string) => void;
  quantityInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const firstAvailable = horses.find((h) => !h.retired && !h.blocked);
  const [playerId, setPlayerId] = useState("");
  const [street, setStreet] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  const currentSelectedHorse = horses.find((h) => h.id === selectedHorseId);
  const effectiveHorse =
    currentSelectedHorse && !currentSelectedHorse.retired && !currentSelectedHorse.blocked
      ? currentSelectedHorse
      : firstAvailable;

  const horseId = effectiveHorse?.id || "";

  const [quantity, setQuantity] = useState("1");
  const [unitAmount, setUnitAmount] = useState(() => {
    const defaultHorse = effectiveHorse ?? horses[0];
    return String(defaultHorse?.amount ?? defaultHorse?.valor ?? defaultHorse?.multiplier ?? race.valor_ticket ?? "300");
  });
  const [saving, setSaving] = useState(false);

  const horse = effectiveHorse;

  useEffect(() => {
    if (horse) {
      const valCaballo = Number(horse.amount ?? horse.valor ?? horse.multiplier ?? race.valor_ticket ?? 300);
      setUnitAmount(String(valCaballo));
    }
  }, [horseId, horse, race.valor_ticket]);

  useEffect(() => {
    if (!selectedHorseId) return;
    const t = setTimeout(() => {
      quantityInputRef.current?.focus();
      quantityInputRef.current?.select();
    }, 0);
    return () => clearTimeout(t);
  }, [selectedHorseId, quantityInputRef]);

  const numTablas = Number.parseInt(quantity, 10) || 1;
  const valorPagoTabla = Number.parseFloat(unitAmount.replace(",", ".")) || 0;
  
  const montoTotal = numTablas * valorPagoTabla; 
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
      ref={formRef}
      className="mt-5 space-y-3 rounded-2xl border bg-card p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!horse) return;

        if (horse.retired || horse.blocked) {
          toast.error("Saan a mabalin: Naarkos wenno nakorpat daytoy a kabalio.");
          return;
        }

        if (excederiaLimite) {
          toast.error(
            `Nalabsen ti limitasion: Addan ${tablasActualesCaballo} a tabla iti daytoy a kabalio. No adda pay ${numTablas}, lumabeska iti limitasion a ${maxTablasPermitidas}.`
          );
          return;
        }

        if (sinSaldo) {
          toast.error("awan ti umdas a saldo ti manangibaba");
          return;
        }

        const { data: auth } = await supabase.auth.getUser();
        setSaving(true);

        const { error } = await supabase.from("tickets").insert({
          race_id: race.id,
          horse_id: horse.id,
          code: newTicketCode(),
          player_name:
            player?.display_name || player?.email || street.trim() || "Manangibaba iti kalsada",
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

        toast.success(`Nailista a nasayaat ti ticket (${numTablas} tablas iti Bs ${bs(montoTotal)})`);
        setStreet("");
        setPlayerId("");
        setQuantity("1");
        const defaultVal = Number(horse?.amount ?? horse?.valor ?? horse?.multiplier ?? race.valor_ticket ?? 300);
        setUnitAmount(String(defaultVal));
        onSaved();
      }}
    >
      <h2 className="text-2xl">Agilako iti Ticket</h2>

      <div className="space-y-1.5">
        <Label htmlFor="jug">Manangibaba / Manangisurat</Label>
        <select
          id="jug"
          value={playerId}
          onChange={(e) => setPlayerId(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">Piliem ti Manangibaba</option>
          {players.map((p) => (
            <option key={p.id} value={p.id}>
              {p.display_name ?? p.email} — Bs {bs(Number(p.balance))}
            </option>
          ))}
        </select>
        {saldo !== null ? (
          <p className={`text-xs ${sinSaldo ? "text-destructive" : "text-muted-foreground"}`}>
            Saldo nga adda: Bs {bs(saldo)}
            {sinSaldo && " · kurang ti kuartana para iti daytoy aayaman"}
          </p>
        ) : (
          <Input
            aria-label="Nagan ti tao iti kalsada"
            placeholder="Nagan (opcional)"
            value={street}
            onChange={(e) => setStreet(e.target.value)}
          />
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cab">Kabalio</Label>
        <select
          id="cab"
          value={horseId}
          onChange={(e) => setSelectedHorseId(e.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {horses.map((h) => {
            const desc = h.retired ? " [NAARKOS]" : h.blocked ? " [NAKORPAT]" : "";
            const valCab = Number(h.amount ?? h.valor ?? h.multiplier ?? 0);
            return (
              <option key={h.id} value={h.id} disabled={h.retired || h.blocked}>
                {h.number} · {h.name} · Val: Bs {bs(valCab)}
                {desc}
              </option>
            );
          })}
        </select>
        {isHorseInvalid && (
          <p className="text-xs font-semibold text-destructive">
            Naarkos wenno nakorpat ti pinilim a kabalio. Mangpili ka manen.
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1.5">
          <Label htmlFor="qty">Bilang ti Tabla</Label>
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
                if (
                  saving ||
                  sinSaldo ||
                  montoTotal <= 0 ||
                  isHorseInvalid ||
                  horses.length === 0 ||
                  excederiaLimite
                ) {
                  return;
                }
                formRef.current?.requestSubmit();
              }
            }}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="monto">Balor ti Kabalio (Bs)</Label>
          <Input
            id="monto"
            inputMode="decimal"
            value={unitAmount}
            onChange={(e) => setUnitAmount(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="rounded-md bg-muted/50 p-2.5 text-xs text-muted-foreground space-y-1">
        <p>
          Kompendio: <strong className="text-foreground">{numTablas} tablas</strong> x{" "}
          <strong className="text-foreground">Bs {bs(valorPagoTabla)}</strong> ={" "}
          <strong className="text-primary font-bold">Bs {bs(montoTotal)}</strong>
        </p>
        <p>No nangabak, magun-od: Bs {bs(pagaTotal)}</p>
        {excederiaLimite && (
          <p className="text-destructive font-bold pt-1">
            ⚠️ Lumabes iti limitasion ({tablasActualesCaballo + numTablas}/{maxTablasPermitidas} tablas)
          </p>
        )}
      </div>

      <Button
        type="submit"
        className="w-full"
        disabled={
          saving || sinSaldo || montoTotal <= 0 || isHorseInvalid || horses.length === 0 || excederiaLimite
        }
      >
        {excederiaLimite ? "Lumabes iti limitasion" : "Rehistro ti Aayam"}
      </Button>
    </form>
  );
}
