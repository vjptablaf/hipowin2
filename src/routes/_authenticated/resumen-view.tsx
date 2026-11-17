/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Eye } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/resumen-view")({
  component: () => <ResumenView mode="banquero" />,
});

type Mode = "admin" | "banquero";
type Entity = { id: string; name: string };
type TicketRow = {
  id: string; code: string; player_name: string; amount: number; payout: number;
  status: string; created_at: string; banquero_id: string | null; player_id: string | null; race_id: string;
};
type AuditRow = Record<string, any>;
type MoveRow = AuditRow & { id: string; player_id: string; amount: number; reason: string; created_at: string };
type CashRow = {
  id: string; player_id: string; amount: number; status: string | null;
  created_at: string; kind: "Depósito" | "Retiro";
  banco_destino?: string | null; telefono_destino?: string | null; cedula_destino?: string | null;
  banco_origen?: string | null; telefono_origen?: string | null; referencia?: string | null;
  banco?: string | null; telefono?: string | null; cedula?: string | null;
  comentario_banquero?: string | null;
  approved_at?: string | null; approved_by?: string | null;
};

function datosMovimiento(c: CashRow) {
  return {
    banco: c.kind === "Depósito" ? c.banco_origen : c.banco,
    telefono: c.kind === "Depósito" ? c.telefono_origen : c.telefono,
    cedula: c.kind === "Depósito" ? c.cedula_destino : c.cedula,
    referencia: c.referencia ?? null,
    enviado: c.created_at,
    aprobado: c.approved_at ?? null,
  };
}

function fechaHora(iso: string | null) {
  if (!iso) return "No registrada";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "No registrada";
  return new Intl.DateTimeFormat("es-VE", {
    timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).format(date);
}

function fechaCaracas(iso: string) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  return ["year", "month", "day"].map(t => parts.find(p => p.type === t)?.value ?? "").join("-");
}
const today = () => fechaCaracas(new Date().toISOString());
const daysAgo = (n: number) => fechaCaracas(new Date(Date.now() - n * 864e5).toISOString());
const inRange = (iso: string, from: string, to: string) => {
  const d = fechaCaracas(iso);
  return !!d && (!from || d >= from) && (!to || d <= to);
};

async function consultarPaginas(crearConsulta: () => any) {
  const rows: AuditRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await crearConsulta().range(offset, offset + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 500) return rows;
  }
}

async function consultarJugadores(tabla: string, columna: string, ids: string[]) {
  const rows: AuditRow[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    rows.push(...await consultarPaginas(() => supabase.from(tabla as "movimientos").select("*").in(columna, chunk).order("created_at").order("id")));
  }
  return rows;
}

function unificarHistorial(data: { ledger: AuditRow[]; moves: AuditRow[]; apuestas: AuditRow[]; tickets: AuditRow[]; cash: CashRow[]; detalles: AuditRow[]; remates: AuditRow[]; programas: AuditRow[] }) {
  const rows: AuditRow[] = [];
  const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const cancelled = (v: unknown) => ["cancelled", "cancelado", "anulado", "void", "rejected", "rechazado"].includes(norm(v));
  const won = (v: unknown) => ["won", "ganador", "ganada", "ganado", "cobrado"].includes(norm(v));
  const approved = (v: unknown) => ["approved", "aprobado", "completado"].includes(norm(v));
  const sources = new Map([...data.apuestas, ...data.tickets, ...data.cash, ...data.detalles].map(r => [String(r.id), r]));
  const linkedDetails = new Set(data.ledger.map(m => String(m.referencia_id ?? "")));
  const cashIds = new Set(data.cash.map(c => c.id));
  const bets = new Set([...data.apuestas, ...data.tickets].map(t => t.id));
  function add(raw: AuditRow, source: string, owner: string, description: string, status: string, totals: AuditRow = {}, mirror = false, extra: AuditRow = {}) {
    rows.push({ id: `${source}-${raw.id}`, source, player_id: owner, created_at: raw.created_at, description, status,
      amount: Number(raw.monto ?? raw.amount ?? 0), totals: mirror ? {} : totals, mirror, raw: { ...raw, ...extra } });
  }
  for (const t of [...data.apuestas, ...data.tickets]) {
    const win = !!t.user_id;
    const stake = Math.abs(Number(t.monto ?? t.amount ?? 0));
    const totals = cancelled(t.status) ? {} : { jugada: stake, ganada: won(t.status) ? Number(t.monto_pagar ?? t.payout ?? 0) : 0, perdida: ["lost", "perdedor", "perdida"].includes(norm(t.status)) ? stake : 0 };
    add(t, win ? "WIN / PLACE / SHOW" : "Tabla Fija", t.user_id ?? t.player_id,
      win ? `Ticket ${t.nroticket ?? t.id} · ${String(t.tipo_jugada || t.modalidad || "WIN").toUpperCase()} · ${t.idhip} · Carrera ${t.carrera} · Caballo #${t.nroejem}` : `Ticket ${t.code ?? t.id}`, t.status ?? "pending", totals);
  }
  for (const c of data.cash) add(c, c.kind, c.player_id, c.kind, c.status ?? "pending", approved(c.status) ? { [c.kind === "Depósito" ? "deposito" : "retiro"]: Math.abs(Number(c.amount)) } : {});
  for (const m of data.ledger) {
    const type = norm(m.tipo), desc = norm(m.descripcion), amount = Math.abs(Number(m.monto || 0));
    const linked = sources.get(String(m.referencia_id));
    const mirror = !!linked && ((cashIds.has(linked.id) && ["deposito", "retiro"].includes(type)) || (bets.has(linked.id) && ["jugada", "apuesta_win"].includes(type)));
    const remate = type.includes("remate") || desc.includes("remate");
    const refund = type.includes("reembolso") || (remate && desc.includes("reembolso"));
    const prize = remate && !refund && Number(m.monto) > 0 && (type === "remate_premio" || won(m.estado) || /premio|ganador|pago de remate/.test(desc));
    const totals: AuditRow = {};
    if (!cancelled(m.estado)) {
      if (refund && approved(m.estado)) totals.reembolso = amount;
      else if (prize) totals.ganada = amount;
      else if (remate) { totals.jugada = amount; if (["lost", "perdedor"].includes(norm(m.estado))) totals.perdida = amount; }
      else if (type === "deposito" && approved(m.estado)) totals.deposito = amount;
      else if (type === "retiro" && approved(m.estado)) totals.retiro = amount;
      else if (["jugada", "apuesta_win"].includes(type)) {
        if (won(m.estado)) totals.ganada = amount;
        else { totals.jugada = amount; if (["lost", "perdedor"].includes(norm(m.estado))) totals.perdida = amount; }
      }
    }
    const auction = linked ? data.remates.find(r => r.id === linked.remate_id) : undefined;
    const program = linked ? data.programas.find(p => String(p.idprog) === String(linked.carrera_id)) : undefined;
    add(m, remate ? "Remates" : "Movimientos", m.player_id, m.descripcion || m.tipo, m.estado, totals, mirror, { registro_vinculado: linked, remate: auction, programa: program });
  }
  for (const d of data.detalles) {
    const action = norm(d.tipo_accion || d.tipo_action), amount = Math.abs(Number(d.monto || 0));
    const auction = data.remates.find(r => r.id === d.remate_id);
    const program = data.programas.find(p => String(p.idprog) === String(d.carrera_id));
    const totals = action === "cierre_cobro" ? { jugada: amount } : action === "premio" ? { ganada: amount } : action === "retiro_reembolso" ? { reembolso: amount } : {};
    add(d, "Detalle de remate", d.player_id, `Remate · ${program?.idhip ?? ""} · Carrera ${program?.carrera ?? d.carrera_id} · Caballo #${auction?.numero ?? ""} ${auction?.nombre ?? ""} · ${d.tabla} · ${action || "Detalle histórico"}`, action, totals, linkedDetails.has(String(d.id)), { remate: auction, programa: program });
  }
  for (const m of data.moves) {
    const mirror = bets.has(m.ticket_id) || data.ledger.some(l => l.id === m.id || l.referencia_id === m.id);
    const totals = Number(m.amount) > 0 && /recarga|abono|deposit/i.test(m.reason ?? "") ? { recarga: Number(m.amount) } : {};
    add(m, "Movimientos de saldo", m.player_id, m.reason, "registrado", totals, mirror);
  }
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id));
}

export function ResumenView({ mode }: { mode: Mode }) {
  const { data: session } = useSession();
  const uid = session?.userId;
  const [from, setFrom] = useState(daysAgo(7));
  const [to, setTo] = useState(today());
  const [entity, setEntity] = useState("todos");
  const [selectedMovement, setSelectedMovement] = useState<AuditRow | null>(null);
  const [selectedCash, setSelectedCash] = useState<CashRow | null>(null);

  const entityLabel = mode === "admin" ? "Banquero" : "Jugador";

  const q = useQuery({
    queryKey: ["resumen", mode, uid],
    enabled: !!uid,
    refetchInterval: 5000,
    refetchIntervalInBackground: true,
    queryFn: async () => {
      if (!uid) throw new Error("Debe iniciar sesión.");
      const entCol = mode === "admin" ? "admin_id" : "banquero_id";
      const ents = await consultarPaginas(() => supabase.from("profiles").select("id, display_name, email").eq(entCol, uid).order("id"));
      const entities: Entity[] = ents.map(p => ({ id: p.id, name: p.display_name || p.email || "—" }));
      let players: (Entity & { banquero?: string })[] = entities;
      if (mode === "admin") {
        players = [];
        for (let i = 0; i < entities.length; i += 100) {
          const chunk = entities.slice(i, i + 100).map(e => e.id);
          const pl = await consultarPaginas(() => supabase.from("profiles").select("id, display_name, email, banquero_id").in("banquero_id", chunk).order("id"));
          players.push(...pl.map(p => ({ id: p.id, name: p.display_name || p.email || "—", banquero: p.banquero_id })));
        }
      }
      const pids = players.map(p => p.id);
      const [tickets, moves, ledger, apuestas, depositos, retiros, detalles] = await Promise.all([
        consultarJugadores("tickets", "player_id", pids),
        consultarJugadores("balance_movements", "player_id", pids),
        consultarJugadores("movimientos", "player_id", pids),
        consultarJugadores("apuestas_win", "user_id", pids),
        consultarJugadores("depositos", "player_id", pids),
        consultarJugadores("retiros", "player_id", pids),
        consultarJugadores("det_remate", "player_id", pids),
      ]);
      const cash = [...depositos.map(x => ({ ...x, kind: "Depósito" })), ...retiros.map(x => ({ ...x, kind: "Retiro" }))] as CashRow[];
      const ids = [...new Set(detalles.map(d => d.remate_id).filter(Boolean))];
      const remates: AuditRow[] = [], programas: AuditRow[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const chunk = ids.slice(i, i + 100);
        remates.push(...await consultarPaginas(() => supabase.from("remates").select("*").in("id", chunk).order("id")));
      }
      const carreras = [...new Set(detalles.map(d => d.carrera_id).filter(v => v != null))];
      for (let i = 0; i < carreras.length; i += 100) {
        const chunk = carreras.slice(i, i + 100);
        programas.push(...await consultarPaginas(() => supabase.from("programa").select("idprog,idhip,fecha,carrera,remate_ganador").in("idprog", chunk).order("idprog")));
      }
      return { entities, players, tickets: tickets as TicketRow[], moves: moves as MoveRow[], ledger, apuestas, cash, detalles, remates, programas };
    },
  });

  const data = q.data;
  const view = useMemo(() => {
    if (!data) return null;
    const playerIdsForEntity = (id: string) =>
      mode === "admin" ? data.players.filter((p) => p.banquero === id).map((p) => p.id) : [id];
    const allowedPlayers = entity === "todos" ? null : new Set(playerIdsForEntity(entity));
    const tickets = data.tickets.filter((t) => inRange(t.created_at, from, to) &&
      (entity === "todos" || (mode === "admin" ? t.banquero_id === entity : t.player_id === entity)));
    const moves = data.moves.filter((m) => inRange(m.created_at, from, to) && (!allowedPlayers || allowedPlayers.has(m.player_id)));
    const cash = data.cash.filter((c) => inRange(c.created_at, from, to) && (!allowedPlayers || allowedPlayers.has(c.player_id)));
    const history = unificarHistorial(data).filter(m => inRange(m.created_at, from, to) && (!allowedPlayers || allowedPlayers.has(m.player_id)));
    const sum = (key: string) => history.reduce((s, m) => s + Number(m.totals[key] || 0), 0);
    const vendido = sum("jugada"), pagado = sum("ganada"), recargas = sum("recarga"), depAprob = sum("deposito"), retAprob = sum("retiro"), reembolso = sum("reembolso");
    const nameOf = (id: string) => data.entities.find(e => e.id === id)?.name ?? data.players.find(p => p.id === id)?.name ?? "—";
    const rows = data.entities.filter(e => entity === "todos" || e.id === entity).map(e => {
      const ids = new Set(playerIdsForEntity(e.id));
      const own = history.filter(m => ids.has(m.player_id));
      const jugado = own.reduce((s, m) => s + Number(m.totals.jugada || 0), 0);
      const premios = own.reduce((s, m) => s + Number(m.totals.ganada || 0), 0);
      return { id: e.id, name: e.name, vendido: jugado, pagado: premios, tickets: tickets.filter(t => ids.has(t.player_id ?? "")).length, neto: jugado - premios };
    }).sort((a, b) => b.vendido - a.vendido);
    return { tickets, moves, cash, history, vendido, pagado, neto: vendido - pagado, recargas, depAprob, retAprob, reembolso, rows, nameOf };
  }, [data, entity, from, to, mode]);

  function shareWhatsApp() {
    if (!view) return;
    const ent = entity === "todos" ? "Todos" : view.nameOf(entity);
    const lines = [
      `🏇 *Resumen Tabla Fija* (${mode === "admin" ? "Administrador" : "Banquero"})`,
      `📅 ${from || "inicio"} → ${to || "hoy"}`,
      `👤 ${entityLabel}: ${ent}`,
      "",
      `🎟️ Tickets: ${view.tickets.length}`,
      `💰 Vendido: Bs ${bs(view.vendido)}`,
      `🏆 Pagado: Bs ${bs(view.pagado)}`,
      `📊 Neto: Bs ${bs(view.neto)}`,
      ...(mode === "banquero" ? [`⬆️ Depósitos aprobados: Bs ${bs(view.depAprob)}`, `⬇️ Retiros aprobados: Bs ${bs(view.retAprob)}`] : [`🔋 Recargas a jugadores: Bs ${bs(view.recargas)}`]),
      "",
      `*Detalle por ${entityLabel.toLowerCase()}:*`,
      ...view.rows.map((r) => `• ${r.name}: Bs ${bs(r.vendido)} / neto Bs ${bs(r.neto)}`),
    ];
    const text = lines.map(encodeURIComponent).join("%0A");
    window.open(`https://wa.me/?text=${text}`, "_blank");
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 pb-16">
      <AppNav title="Resumen" />

      <section className="mb-4 grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-3">
        <label className="space-y-1 text-[11px] uppercase tracking-widest text-muted-foreground">
          Desde<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="space-y-1 text-[11px] uppercase tracking-widest text-muted-foreground">
          Hasta<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="space-y-1 text-[11px] uppercase tracking-widest text-muted-foreground">
          {entityLabel}
          <select value={entity} onChange={(e) => setEntity(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm normal-case tracking-normal text-foreground">
            <option value="todos">Todos</option>
            {(data?.entities ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-3">
          <Button variant="secondary" size="sm" onClick={() => { setFrom(today()); setTo(today()); }}>Hoy</Button>
          <Button variant="secondary" size="sm" onClick={() => { setFrom(daysAgo(7)); setTo(today()); }}>7 días</Button>
          <Button variant="secondary" size="sm" onClick={() => { setFrom(daysAgo(30)); setTo(today()); }}>30 días</Button>
          <Button size="sm" className="ml-auto" onClick={shareWhatsApp} disabled={!view}>Compartir por WhatsApp</Button>
        </div>
      </section>

      {q.isPending && <p className="text-sm text-muted-foreground">Cargando…</p>}
      {q.error && <p role="alert" className="text-sm text-destructive">No se pudo cargar el resumen: {q.error.message}</p>}
      {from && to && from > to && <p role="alert" className="text-sm text-destructive">Desde no puede ser posterior a Hasta.</p>}

      {view && (
        <>
          <section className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Tickets", String(view.tickets.length)],
              ["Vendido", `Bs ${bs(view.vendido)}`],
              ["Pagado", `Bs ${bs(view.pagado)}`],
              ["Neto", `Bs ${bs(view.neto)}`],
              ["Reembolsos", `Bs ${bs(view.reembolso)}`],
              ...(mode === "banquero"
                ? [["Depósitos aprob.", `Bs ${bs(view.depAprob)}`], ["Retiros aprob.", `Bs ${bs(view.retAprob)}`]]
                : [["Recargas", `Bs ${bs(view.recargas)}`]]),
            ].map(([k, v]) => (
              <div key={k} className="rounded-xl border bg-card p-3">
                <p className="text-[11px] uppercase tracking-widest text-muted-foreground">{k}</p>
                <p className="font-mono text-lg font-semibold">{v}</p>
              </div>
            ))}
          </section>

          <Table title={`Ventas por ${entityLabel.toLowerCase()}`} head={[entityLabel, "Tickets", "Vendido", "Pagado", "Neto"]}
            rows={view.rows.map((r) => [r.name, String(r.tickets), bs(r.vendido), bs(r.pagado), bs(r.neto)])} />
          <Table title="Tickets" head={["Fecha", "Código", "Jugador", "Monto", "Estado", "Premio"]}
            rows={view.tickets.map((t) => [t.created_at.slice(0, 10), t.code, t.player_name, bs(Number(t.amount)), t.status, bs(Number(t.payout || 0))])} />
          {mode === "banquero" && (
            <Table title="Depósitos y retiros" head={["Fecha", "Tipo", "Jugador", "Monto", "Estado", "Detalle"]}
              rows={view.cash.map((c) => [c.created_at.slice(0, 10), c.kind, view.nameOf(c.player_id), bs(Number(c.amount)), c.status ?? "pending",
                <Button key={`ver-${c.kind}-${c.id}`} variant="ghost" size="icon"
                  aria-label={`Ver ${c.kind.toLowerCase()} de ${view.nameOf(c.player_id)}`}
                  title="Ver información del movimiento" onClick={() => setSelectedCash(c)}>
                  <Eye className="h-4 w-4" />
                </Button>])} />
          )}
          <Table title="Historial completo de movimientos" head={["Fecha y hora (Caracas)", "Jugador", "Origen", "Descripción", "Estado", "Monto", "Detalle"]}
            rows={view.history.map(m => [fechaHora(m.created_at), view.nameOf(m.player_id), m.source, `${m.description}${m.mirror ? " · Vinculado (sin duplicar totales)" : ""}`, m.status, bs(m.amount),
              <Button key={m.id} variant="ghost" size="icon" aria-label={`Ver movimiento ${m.id}`} title="Ver detalle" onClick={() => setSelectedMovement(m)}><Eye className="h-4 w-4" /></Button>])} />
        </>
      )}
      <Dialog open={selectedMovement !== null} onOpenChange={open => { if (!open) setSelectedMovement(null); }}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader><DialogTitle>Detalle del movimiento</DialogTitle><DialogDescription>{selectedMovement && view?.nameOf(selectedMovement.player_id)}</DialogDescription></DialogHeader>
          {selectedMovement && <><p className="break-words text-sm">{selectedMovement.description}</p><p className="text-sm">{selectedMovement.status} · {fechaHora(selectedMovement.created_at)} · Bs {bs(selectedMovement.amount)}</p><dl className="grid gap-3 sm:grid-cols-2">{Object.entries(selectedMovement.raw).map(([key, value]) => <div key={key} className="min-w-0"><dt className="text-xs text-muted-foreground">{key.replaceAll("_", " ")}</dt><dd className="break-words whitespace-pre-wrap text-sm">{value == null ? "No registrado" : typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}</dd></div>)}</dl></>}
        </DialogContent>
      </Dialog>
      <Dialog open={selectedCash !== null} onOpenChange={(open) => { if (!open) setSelectedCash(null); }}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalle del {selectedCash?.kind.toLowerCase()}</DialogTitle>
            <DialogDescription>{selectedCash && view?.nameOf(selectedCash.player_id)}</DialogDescription>
          </DialogHeader>
          {selectedCash && (() => {
            const details = datosMovimiento(selectedCash);
            const fields = [
              ["Movimiento", selectedCash.id],
              ["Jugador", view?.nameOf(selectedCash.player_id)],
              ["Monto", `Bs ${bs(Number(selectedCash.amount))}`],
              ["Estado", selectedCash.status ?? "pending"],
              [selectedCash.kind === "Depósito" ? "Banco de origen" : "Banco", details.banco],
              [selectedCash.kind === "Depósito" ? "Teléfono de origen" : "Teléfono", details.telefono],
              ...(selectedCash.kind === "Depósito" ? [
                ["Banco de destino", selectedCash.banco_destino],
                ["Teléfono de destino", selectedCash.telefono_destino],
              ] : []),
              [selectedCash.kind === "Depósito" ? "Cédula de destino" : "Cédula", details.cedula],
              ["Referencia", details.referencia],
              ["Hora de envío (Caracas)", fechaHora(details.enviado)],
              ["Hora de aprobado (Caracas)", fechaHora(details.aprobado)],
              ["Banquero que aprobó", selectedCash.approved_by ? (selectedCash.approved_by === uid ? session?.profile?.display_name || session?.profile?.email || selectedCash.approved_by : selectedCash.approved_by) : null],
              ["Comentario del banquero", selectedCash.comentario_banquero],
            ];
            return <dl className="grid gap-3 sm:grid-cols-2">
              {fields.map(([label, value]) => <div key={label} className="min-w-0">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="break-words text-sm">{value || "No registrada"}</dd>
              </div>)}
            </dl>;
          })()}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <section className="mb-4 rounded-2xl border bg-card p-3">
      <h2 className="mb-2 text-xl">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Sin datos en este rango.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-2 py-1 text-left text-[11px] uppercase text-muted-foreground">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t">
                  {r.map((c, j) => <td key={j} className={`whitespace-nowrap px-2 py-1 ${j > 0 && typeof c === "string" && /^-?[\d.,]+$/.test(c) ? "text-right font-mono" : ""}`}>{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
