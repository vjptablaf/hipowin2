/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { RefreshCw, Copy, Users, SlidersHorizontal, X, Save, ShieldAlert, Eye, FileText, CheckCircle2, Ticket as TicketIcon, MessageCircle, Calendar as CalendarIcon, ArrowDownCircle, ArrowUpCircle, Ticket, Database, Printer, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/jugadores")({
  head: () => ({
    meta: [
      { title: "Mis jugadores — Tabla Fija" },
      {
        name: "description",
        content: "Comparte tu código y revisa el saldo de tus jugadores vinculados.",
      },
      { property: "og:title", content: "Mis jugadores — Tabla Fija" },
      {
        property: "og:description",
        content: "Código de invitación y saldo de cada jugador.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero"]}>
      <JugadoresPage />
    </RoleGate>
  ),
});

const fmt = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type PlayerRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  balance: number;
  created_at: string;
  limite_win_nac_carrera: number | null;
  limite_win_nac_caballo: number | null;
  limite_win_int_carrera: number | null;
  limite_win_int_caballo: number | null;
  limite_tabla_nac_carrera: number | null;
  limite_tabla_nac_caballo: number | null;
  limite_tabla_int_carrera: number | null;
  limite_tabla_int_caballo: number | null;
};

type MovimientoAuditoria = {
  id: string;
  tipo: string;
  monto: number;
  montoJugado?: number;
  montoGanado?: number;
  descripcion: string;
  estado: string;
  created_at: string;
  detallesExtra?: any;
};

function JugadoresPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const [editingPlayer, setEditingPlayer] = useState<PlayerRow | null>(null);
  const [auditingPlayer, setAuditingPlayer] = useState<PlayerRow | null>(null);

  const playersQ = useQuery({
    queryKey: ["my-players", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          id, display_name, email, balance, created_at,
          limite_win_nac_carrera, limite_win_nac_caballo,
          limite_win_int_carrera, limite_win_int_caballo,
          limite_tabla_nac_carrera, limite_tabla_nac_caballo,
          limite_tabla_int_carrera, limite_tabla_int_caballo
        `)
        .eq("banquero_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as PlayerRow[];
    },
  });

  const updateLimitsMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      limite_win_nac_carrera: number;
      limite_win_nac_caballo: number;
      limite_win_int_carrera: number;
      limite_win_int_caballo: number;
      limite_tabla_nac_carrera: number;
      limite_tabla_nac_caballo: number;
      limite_tabla_int_carrera: number;
      limite_tabla_int_caballo: number;
    }) => {
      const { error } = await supabase
        .from("profiles")
        .update({
          limite_win_nac_carrera: payload.limite_win_nac_carrera,
          limite_win_nac_caballo: payload.limite_win_nac_caballo,
          limite_win_int_carrera: payload.limite_win_int_carrera,
          limite_win_int_caballo: payload.limite_win_int_caballo,
          limite_tabla_nac_carrera: payload.limite_tabla_nac_carrera,
          limite_tabla_nac_caballo: payload.limite_tabla_nac_caballo,
          limite_tabla_int_carrera: payload.limite_tabla_int_carrera,
          limite_tabla_int_caballo: payload.limite_tabla_int_caballo,
        })
        .eq("id", payload.id);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Límites del jugador actualizados con éxito.");
      setEditingPlayer(null);
      qc.invalidateQueries({ queryKey: ["my-players", session?.userId] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Error al actualizar los límites.");
    },
  });

  const code = session?.profile?.invite_code ?? "—";
  const players = playersQ.data ?? [];

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto w-full max-w-xl space-y-5 pt-4">
        <AppNav title="Mis jugadores" />

        {/* CÓDIGO DE INVITACIÓN */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <span className="text-[#00ff66]">●</span> Tu código de invitación
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Compártelo con tus jugadores para que vean tu pizarra y se vinculen a tu cuenta.
          </p>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <div className="truncate rounded-xl border border-[#00ff66]/50 bg-black px-4 py-3 text-center font-display text-3xl font-black tracking-widest text-[#00ff66] shadow-[0_0_12px_rgba(0,255,102,0.15)]">
              {code}
            </div>
            <Button
              variant="outline"
              className="h-12 px-5 font-bold uppercase tracking-wider border-[#00ff66]/60 bg-[#00ff66]/20 text-[#00ff66] hover:bg-[#00ff66] hover:text-black shadow-[0_0_12px_rgba(0,255,102,0.2)] active:scale-[0.98] transition-all"
              onClick={async () => {
                await navigator.clipboard.writeText(code);
                toast.success("Código copiado al portapapeles");
              }}
            >
              <Copy className="h-4 w-4 mr-1.5" />
              Copiar
            </Button>
          </div>
        </section>

        {/* LISTADO DE JUGADORES VINCULADOS */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <div className="flex items-center justify-between gap-3 border-b border-[#00ff66]/20 pb-3">
            <h2 className="text-lg font-bold text-[#00ff66] flex items-center gap-2">
              <Users className="h-5 w-5" />
              Vinculados ({players.length})
            </h2>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/60 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.1)] transition-all"
              disabled={playersQ.isFetching}
              onClick={async () => {
                await playersQ.refetch();
                toast.success("Lista actualizada");
              }}
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${playersQ.isFetching ? "animate-spin" : ""}`} />
              {playersQ.isFetching ? "Actualizando..." : "Actualizar"}
            </Button>
          </div>

          <ul className="mt-4 space-y-3">
            {players.map((p) => (
              <PlayerCard
                key={p.id}
                player={p}
                onEditLimits={(player) => setEditingPlayer(player)}
                onAudit={(player) => setAuditingPlayer(player)}
              />
            ))}
            {players.length === 0 && (
              <li className="rounded-xl border border-dashed border-[#00ff66]/30 bg-black/40 px-4 py-8 text-center text-xs text-slate-400">
                Nadie se ha vinculado todavía con tu código.
              </li>
            )}
          </ul>
        </section>
      </div>

      {editingPlayer && (
        <EditLimitsModal
          key={editingPlayer.id}
          player={editingPlayer}
          onClose={() => setEditingPlayer(null)}
          onSave={(payload) => updateLimitsMutation.mutate(payload)}
          isSaving={updateLimitsMutation.isPending}
        />
      )}

      {auditingPlayer && (
        <AuditPlayerModal
          player={auditingPlayer}
          onClose={() => setAuditingPlayer(null)}
        />
      )}
    </main>
  );
}

function PlayerCard({
  player,
  onEditLimits,
  onAudit,
}: {
  player: PlayerRow;
  onEditLimits: (player: PlayerRow) => void;
  onAudit: (player: PlayerRow) => void;
}) {
  return (
    <li className="rounded-xl border border-[#00ff66]/30 bg-black/80 p-3.5 shadow-[0_0_10px_rgba(0,255,102,0.05)] hover:border-[#00ff66]/60 transition-colors">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-100 text-sm">
            {player.display_name ?? "Sin nombre"}
          </p>
          <p className="truncate text-xs text-slate-400 font-mono mt-0.5">{player.email}</p>
        </div>
        <div className="text-right shrink-0 flex items-center gap-3">
          <div>
            <p className="text-[10px] uppercase font-bold text-slate-400">Saldo</p>
            <p className="font-display font-mono text-base font-black text-[#00ff66] drop-shadow-[0_0_6px_rgba(0,255,102,0.4)]">
              Bs. {bs(Number(player.balance))}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8 border-cyan-500/40 bg-cyan-950/40 text-cyan-400 hover:bg-cyan-500 hover:text-black"
              title="Auditoría extrema: Ver todos los movimientos"
              onClick={() => onAudit(player)}
            >
              <Eye className="h-4 w-4" />
            </Button>
            <Button
              size="icon"
              variant="outline"
              className="h-8 w-8 border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              title="Editar límites de apuesta"
              onClick={() => onEditLimits(player)}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

async function consultarTodos(tabla: string, columna: string, valor: string | null, select = "*", client = supabase) {
  const registros: any[] = [];
  const tamanoPagina = 1000;
  for (let desde = 0; ; desde += tamanoPagina) {
    let consulta = client.from(tabla).select(select);
    if (valor !== null) consulta = consulta.eq(columna, valor);
    const { data, error } = await consulta
      .order("created_at", { ascending: true })
      .order(tabla === "hipodromos" ? "idhip" : "id", { ascending: true })
      .range(desde, desde + tamanoPagina - 1);
    if (error) throw new Error(`No se pudo cargar ${tabla}: ${error.message}`);
    registros.push(...(data ?? []));
    if (!data || data.length < tamanoPagina) return registros;
  }
}

function fechaHoraCaracas(iso: string | null | undefined) {
  if (!iso) return { fecha: "No registrada", hora: "No registrada" };
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return { fecha: "No registrada", hora: "No registrada" };
  return {
    fecha: new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", day: "2-digit", month: "2-digit", year: "numeric" }).format(fecha),
    hora: new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(fecha),
  };
}

function fechaClaveCaracas(iso: string) {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const valor = (tipo: string) => partes.find((p) => p.type === tipo)?.value || "";
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

function estadoAgrupado(estados: any[]) {
  const valores = estados.map((e) => String(e || "pendiente").toLowerCase());
  if (valores.every((e) => e === valores[0])) return valores[0] || "pendiente";
  if (valores.some((e) => ["pendiente", "pending", "activo", "open"].includes(e))) return "en_curso";
  if (valores.some((e) => ["ganador", "won", "ganada"].includes(e))) return "parcial";
  if (valores.every((e) => ["cancelado", "cancelled", "reembolsado"].includes(e))) return "cancelado";
  return "mixto";
}

function calcularResumenAuditoria(movimientos: MovimientoAuditoria[]) {
  let totalJugado = 0;
  let totalGanado = 0;
  let totalDeposito = 0;
  let totalRetiro = 0;
  const idsFuente = new Set<string>();
  movimientos.forEach((m) => {
    const extra = m.detallesExtra || {};
    if (extra.origen === "tickets_tabla_fija" && extra.rawRecord?.id) idsFuente.add(String(extra.rawRecord.id));
    if (extra.origen === "ticket_apuestas_win") (extra.lineas ?? []).forEach((l: any) => idsFuente.add(String(l.id)));
  });

  movimientos.forEach((m) => {
    const extra = m.detallesExtra || {};
    const origen = extra.origen;
    const estado = String(m.estado || "").toLowerCase();
    const anulado = ["cancelado", "cancelled", "rejected", "rechazado"].includes(estado);
    const monto = Number(m.monto || 0);
    if (origen === "ticket_apuestas_win" || origen === "tickets_tabla_fija") {
      if (!anulado) {
        totalJugado += Number(m.montoJugado ?? monto);
        totalGanado += Number(m.montoGanado || 0);
      }
      return;
    }
    if (origen !== "movimientos" || anulado) return;
    const tipo = String(m.tipo || "").toLowerCase();
    const aprobado = ["approved", "aprobado", "completado"].includes(estado);
    if (tipo === "deposito" && aprobado) totalDeposito += Math.abs(monto);
    else if (tipo === "retiro" && aprobado) totalRetiro += Math.abs(monto);
    else if (tipo === "remate") {
      if (monto < 0) totalJugado += Math.abs(monto);
      if (monto > 0 && ["won", "ganador", "ganada"].includes(estado)) totalGanado += monto;
    } else if (["remate_premio", "remate_reembolso", "reembolso"].includes(tipo)) {
      totalGanado += Math.abs(monto);
    } else if (["jugada", "apuesta_win"].includes(tipo) && !idsFuente.has(String(extra.rawRecord?.referencia_id || ""))) {
      if (["won", "ganador", "ganada"].includes(estado)) totalGanado += Math.abs(monto);
      else totalJugado += Math.abs(monto);
    }
  });
  return { totalJugado, totalGanado, totalDeposito, totalRetiro };
}

const ETIQUETAS_DETALLE: Record<string, string> = {
  id: "ID", nroticket: "Nro. ticket", code: "Código", player_name: "Jugador",
  amount: "Monto", payout: "Premio", multiplier: "Multiplicador", status: "Estado",
  tipo: "Tipo", monto: "Monto", descripcion: "Descripción", estado: "Estado",
  referencia_id: "ID de referencia", banquero_id: "ID del banquero", player_id: "ID del jugador",
  race_id: "ID de carrera", horse_id: "ID del caballo", remate_id: "ID de remate",
  carrera_id: "ID de carrera", tabla: "Tabla", apostador: "Apostador",
  tipo_accion: "Acción", tipo_action: "Acción", monto_pagar: "Monto a pagar",
  banco_destino: "Banco destino", telefono_destino: "Teléfono destino", cedula_destino: "Cédula destino",
  banco_origen: "Banco origen", telefono_origen: "Teléfono origen", referencia: "Referencia bancaria",
  banco: "Banco", telefono: "Teléfono", cedula: "Cédula", comentario_banquero: "Comentario del banquero",
};

function detallesComprobante(movement: MovimientoAuditoria) {
  const extra = movement.detallesExtra || {};
  const fh = fechaHoraCaracas(movement.created_at);
  const detalles: [string, any][] = [
    ["Tipo", movement.tipo], ["Descripción", movement.descripcion], ["Estado", movement.estado || "No registrado"],
    ["Fecha", fh.fecha], ["Hora (Caracas)", fh.hora],
    ["Monto", `Bs. ${bs(Number(movement.montoJugado ?? movement.monto ?? 0))}`],
  ];
  if (Number(movement.montoGanado || 0) > 0) detalles.push(["Premio / cobro", `Bs. ${bs(Number(movement.montoGanado))}`]);
  if (extra.origen === "ticket_apuestas_win") detalles.unshift(["Nro. ticket", extra.nroTicket]);
  if (extra.origen === "tickets_tabla_fija") {
    const t = extra.rawRecord || {};
    detalles.unshift(["Código de ticket", extra.code]);
    detalles.push(["Jugador", t.player_name], ["Multiplicador", extra.multiplier]);
    if (t.races) detalles.push(["Hipódromo", t.races.track], ["Fecha de carrera", t.races.race_date], ["Carrera", t.races.race_number]);
    if (t.horses) detalles.push(["Caballo", `#${t.horses.number} ${t.horses.name}`]);
  }
  const crudo = { ...(extra.rawRecord || {}), ...(extra.transaccion || {}) };
  const yaMostrados = new Set(["created_at", "updated_at", "approved_at", "approved_by", "status", "estado", "descripcion", "monto", "amount", "payout", "player_name", "multiplier", "code", "id"]);
  Object.entries(crudo).forEach(([campo, valor]) => {
    if (yaMostrados.has(campo) || valor === null || valor === undefined || typeof valor === "object") return;
    detalles.push([ETIQUETAS_DETALLE[campo] || campo.replaceAll("_", " "), String(valor)]);
  });
  if (extra.transaccion?.approved_at) detalles.push(["Aprobado", `${fechaHoraCaracas(extra.transaccion.approved_at).fecha} ${fechaHoraCaracas(extra.transaccion.approved_at).hora}`]);
  return detalles.filter(([, valor]) => valor !== "");
}

function textoComprobante(movement: MovimientoAuditoria) {
  const extra = movement.detallesExtra || {};
  let texto = `*COMPROBANTE - TABLA FIJA SOLUTORRES*\n`;
  detallesComprobante(movement).forEach(([etiqueta, valor]) => { texto += `${etiqueta}: ${valor}\n`; });
  if (extra.origen === "ticket_apuestas_win") {
    texto += `\n*JUGADAS*\n`;
    (extra.lineas ?? []).forEach((l: any) => {
      texto += `📌 ${l.hip} (${l.carrera}ª) [${String(l.tipoJugada || "win").toUpperCase()}] #${l.nro} ${l.nombre}\n`;
      texto += `Monto: Bs. ${fmt.format(l.monto)} | Estado: ${l.estado || "pendiente"}`;
      if (Number(l.montoPagar || 0) > 0) texto += ` | Premio: Bs. ${fmt.format(l.montoPagar)}`;
      texto += `\n`;
    });
  }
  return texto;
}

function shareMovementWhatsApp(movement: MovimientoAuditoria) {
  window.open(`https://wa.me/?text=${encodeURIComponent(textoComprobante(movement))}`, "_blank");
}

function AuditPlayerModal({ player, onClose }: { player: PlayerRow; onClose: () => void }) {
  const [selectedMovement, setSelectedMovement] = useState<MovimientoAuditoria | null>(null);
  const qc = useQueryClient();
  
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [isUpdatingBalance, setIsUpdatingBalance] = useState(false);

  const movsQ = useQuery({
    queryKey: ["audit-player-movements", player.id],
    queryFn: async () => {
      const lista: MovimientoAuditoria[] = [];
      const [apuestasWin, ticketsTabla, movs, detRemates] = await Promise.all([
        consultarTodos("apuestas_win", "user_id", player.id),
        consultarTodos("tickets", "player_id", player.id, "*, races(track, race_number, race_date), horses(number, name)"),
        consultarTodos("movimientos", "player_id", player.id),
        consultarTodos("det_remate", "player_id", player.id),
      ]);

      const [hipsResult, detResult, depositosResult, retirosResult] = await Promise.allSettled([
        consultarTodos("hipodromos", "", null, "idhip, nomhip"),
        consultarTodos("detprog", "", null, "idhip, fecha, carrera, nroejem, nombreeje"),
        consultarTodos("depositos", "player_id", player.id),
        consultarTodos("retiros", "player_id", player.id),
      ]);
      const hipsMap = new Map<string, string>();
      if (hipsResult.status === "fulfilled") hipsResult.value.forEach((h) => hipsMap.set(String(h.idhip).trim(), String(h.nomhip).trim()));
      const detMap = new Map<string, string>();
      if (detResult.status === "fulfilled") detResult.value.forEach((d) => detMap.set(`${String(d.idhip).trim()}_${d.fecha}_${d.carrera}_${d.nroejem}`, String(d.nombreeje).trim()));
      const transacciones = new Map<string, any>();
      if (depositosResult.status === "fulfilled") depositosResult.value.forEach((d) => transacciones.set(String(d.id), d));
      if (retirosResult.status === "fulfilled") retirosResult.value.forEach((r) => transacciones.set(String(r.id), r));

      // APUESTAS WIN AGRUPADAS POR TICKET: todas las líneas, estados y premios reales.
      const agrupadosTicket = new Map<string, any>();
      (apuestasWin ?? []).forEach((w) => {
        const nroTicket = w.nroticket || "S/N";
        const idHipRaw = String(w.idhip || "").trim();
        const nomCompletoHip = hipsMap.get(idHipRaw) || (idHipRaw === "RINC" ? "LA RINCONADA" : idHipRaw);
        const ejKey = `${idHipRaw}_${w.fecha}_${w.carrera}_${w.nroejem}`;
        const caballoNombre = detMap.get(ejKey) || `Ejemplar #${w.nroejem}`;
        if (!agrupadosTicket.has(nroTicket)) {
          agrupadosTicket.set(nroTicket, {
            nroticket: nroTicket, fecha: w.fecha, created_at: w.created_at,
            total: 0, totalPagado: 0, lineas: [], estados: [],
          });
        }
        const t = agrupadosTicket.get(nroTicket);
        const montoLin = Number(w.monto || 0);
        const estadoLinea = w.status || "pendiente";
        const gano = ["won", "ganador", "ganada"].includes(String(estadoLinea).toLowerCase());
        const montoPagar = gano ? Number(w.monto_pagar || 0) : 0;
        t.total += montoLin;
        t.totalPagado += montoPagar;
        t.estados.push(estadoLinea);
        t.lineas.push({
          id: w.id, hip: nomCompletoHip, carrera: w.carrera, nro: w.nroejem,
          nombre: caballoNombre, monto: montoLin, estado: estadoLinea, montoPagar,
          tipoJugada: w.tipo_jugada || w.modalidad || "win",
        });
      });
      agrupadosTicket.forEach((t) => {
        lista.push({
          id: `ticket-win-${t.nroticket}`,
          tipo: "APUESTA_WIN",
          monto: t.total,
          montoJugado: t.total,
          montoGanado: t.totalPagado,
          descripcion: `Ticket Hípico #${t.nroticket} (${t.lineas.length} jugada/s)`,
          estado: estadoAgrupado(t.estados),
          created_at: t.created_at,
          detallesExtra: {
            origen: "ticket_apuestas_win", nroTicket: t.nroticket,
            fecha: t.fecha, lineas: t.lineas, total: t.total, totalPagado: t.totalPagado,
            metodoPago: "saldo",
          },
        });
      });

      // TICKETS TABLA FIJA con los datos reales de carrera y caballo.
      (ticketsTabla ?? []).forEach((t) => {
        const montoVal = Number(t.amount || 0);
        const payoutVal = Number(t.payout || 0);
        lista.push({
          id: `ticket-tabla-${t.id}`,
          tipo: "TICKET TABLA FIJA",
          monto: montoVal,
          montoJugado: montoVal,
          montoGanado: payoutVal,
          descripcion: `Ticket Tabla Fija #${t.code} - ${t.multiplier || 1} tablas`,
          estado: t.status || "pendiente",
          created_at: t.created_at,
          detallesExtra: {
            origen: "tickets_tabla_fija", code: t.code, multiplier: t.multiplier || 1,
            amount: montoVal, payout: payoutVal, rawRecord: t,
          },
        });
      });

      // DETALLES DE REMATE: se conservan como fuente propia sin sustituir sus movimientos.
      (detRemates ?? []).forEach((dr) => {
        const montoVal = Number(dr.monto || 0);
        lista.push({
          id: `det-remate-${dr.id}`,
          tipo: "DETALLE REMATE",
          monto: montoVal,
          montoJugado: montoVal,
          descripcion: `Remate ${dr.tabla || "tabla"} - ${dr.apostador || "Apostador"} - Bs. ${bs(montoVal)}`,
          estado: dr.tipo_accion || dr.tipo_action || "registrado",
          created_at: dr.created_at,
          detallesExtra: { origen: "det_remate", rawRecord: dr },
        });
      });

      // MOVIMIENTOS: no se descarta ninguno; incluye depósitos, retiros, jugadas, cobros y remates.
      (movs ?? []).forEach((m) => {
        const tipoUpper = String(m.tipo || "").toUpperCase();
        const descUpper = String(m.descripcion || "").toUpperCase();
        const esRemate = tipoUpper.includes("REMATE") || descUpper.includes("REMATE");
        const montoVal = Number(m.monto || 0);
        lista.push({
          id: `mov-${m.id}`,
          tipo: tipoUpper,
          monto: montoVal,
          montoJugado: (esRemate || ["TICKET", "JUGADA", "APUESTA"].includes(tipoUpper)) ? montoVal : undefined,
          descripcion: m.descripcion || `Movimiento de tipo ${m.tipo}`,
          estado: m.estado || "completado",
          created_at: m.created_at,
          detallesExtra: {
            origen: "movimientos", rawRecord: m,
            transaccion: m.referencia_id ? transacciones.get(String(m.referencia_id)) : undefined,
          },
        });
      });

      lista.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return lista;
    },
  });

  const todosMovimientos = movsQ.data ?? [];

  const movimientos = todosMovimientos.filter((m) => {
    if (!fechaDesde && !fechaHasta) return true;
    if (!m.created_at) return true;
    const fechaMov = fechaClaveCaracas(m.created_at);
    if (fechaDesde && fechaMov < fechaDesde) return false;
    if (fechaHasta && fechaMov > fechaHasta) return false;
    return true;
  });

  const { totalJugado, totalGanado, totalDeposito, totalRetiro } = calcularResumenAuditoria(movimientos);

  const saldoFiltroNeto = totalDeposito + totalGanado - totalRetiro - totalJugado;
  const saldoActualJugador = (fechaDesde || fechaHasta) ? saldoFiltroNeto : Number(player.balance ?? 0);
  const playerName = player.display_name || player.email || "Jugador";

  const handleUpdatePlayerBalance = async () => {
    try {
      setIsUpdatingBalance(true);
      const { error } = await supabase
        .from("profiles")
        .update({ balance: saldoActualJugador })
        .eq("id", player.id);

      if (error) throw error;

      toast.success(`Saldo actualizado en profiles a Bs. ${bs(saldoActualJugador)} con éxito.`);
      qc.invalidateQueries({ queryKey: ["my-players"] });
    } catch (err: any) {
      console.error("Error al actualizar saldo:", err);
      toast.error(err?.message || "No se pudo actualizar el saldo del jugador.");
    } finally {
      setIsUpdatingBalance(false);
    }
  };

  const handleShareAllWhatsApp = () => {
    let msg = `📋 *ESTADO DE CUENTA Y AUDITORÍA - SOLUTORRES*\n` +
              `👤 Jugador: ${playerName}\n` +
              (fechaDesde || fechaHasta ? `📅 Periodo: ${fechaDesde || "Inicio"} al ${fechaHasta || "Hoy"}\n` : "") +
              `💰 *RESUMEN FINANCIERO*\n` +
              `• Total Jugado: Bs. ${bs(totalJugado)}\n` +
              `• Total Ganado: Bs. ${bs(totalGanado)}\n` +
              `• Depósitos: Bs. ${bs(totalDeposito)}\n` +
              `• Retiros: Bs. ${bs(totalRetiro)}\n` +
              `• *Saldo (Filtrado/Actual): Bs. ${bs(saldoActualJugador)}*\n\n` +
              `📜 *MOVIMIENTOS:* \n`;

    movimientos.slice(0, 15).forEach((m, idx) => {
      const fecha = fechaHoraCaracas(m.created_at).fecha;
      const monto = m.montoJugado !== undefined ? m.montoJugado : m.monto;
      msg += `\n${idx + 1}. [${m.tipo}] ${fecha}\n` +
             `   🔹 ${m.descripcion}\n` +
             `   💵 Monto: Bs. ${bs(monto)} | Estado: ${m.estado}\n`;
    });

    if (movimientos.length > 15) {
      msg += `\n_(Mostrando los 15 movimientos más recientes de un total de ${movimientos.length})_`;
    }

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-5 font-mono">
      
      <style>{`
        @media print {
          @page {
            margin: 0;
            size: 58mm auto;
          }
          body, html {
            background: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          body * {
            visibility: hidden;
          }
          #print-section-ticket, #print-section-ticket * {
            visibility: visible;
          }
          #print-section-ticket {
            position: absolute;
            left: 0;
            top: 0;
            width: 54mm !important;
            max-width: 54mm !important;
            margin: 0 !important;
            padding: 1mm 2mm 3mm 2mm !important;
            background: white !important;
            color: black !important;
            box-shadow: none !important;
            border: none !important;
          }
        }
      `}</style>

      <div className="w-full max-w-2xl rounded-2xl border border-cyan-500/50 bg-[#060a08] p-5 shadow-[0_0_40px_rgba(6,182,212,0.2)] text-slate-100 space-y-3.5 max-h-[92vh] flex flex-col">
        
        <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3 shrink-0">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-cyan-400 flex items-center gap-2">
              <Eye className="h-5 w-5 text-cyan-400" />
              Auditoría Extrema — {playerName}
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Historial completo y unificado de transacciones y resumen financiero.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-slate-400 hover:text-white hover:bg-black/50 rounded-full shrink-0"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* FILTRO DE FECHAS */}
        <div className="rounded-xl border border-cyan-500/30 bg-black/70 p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <label className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
              <CalendarIcon className="h-3.5 w-3.5" /> Filtrar por Rango de Fechas
            </label>
            {(fechaDesde || fechaHasta) && (
              <button
                onClick={() => { setFechaDesde(""); setFechaHasta(""); }}
                className="text-[10px] text-rose-400 hover:underline font-bold"
              >
                Limpiar Filtros
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <span className="text-[9px] uppercase text-slate-400 block font-semibold">Desde:</span>
              <Input
                type="date"
                value={fechaDesde}
                onChange={(e) => setFechaDesde(e.target.value)}
                className="h-8 bg-black border-cyan-500/40 text-cyan-300 text-xs font-semibold px-2"
              />
            </div>
            <div className="space-y-1">
              <span className="text-[9px] uppercase text-slate-400 block font-semibold">Hasta:</span>
              <Input
                type="date"
                value={fechaHasta}
                onChange={(e) => setFechaHasta(e.target.value)}
                className="h-8 bg-black border-cyan-500/40 text-cyan-300 text-xs font-semibold px-2"
              />
            </div>
          </div>
        </div>

        {/* RESUMEN FINANCIERO */}
        <div className="grid grid-cols-5 gap-1 rounded-xl border border-cyan-500/30 bg-black/80 p-2.5 text-center shrink-0 text-[11px]">
          <div>
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">Jugado</span>
            <span className="font-mono font-black text-rose-400">
              Bs. {bs(totalJugado)}
            </span>
          </div>
          <div className="border-x border-cyan-500/20 px-0.5">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">Ganado</span>
            <span className="font-mono font-black text-[#00ff66]">
              Bs. {bs(totalGanado)}
            </span>
          </div>
          <div className="px-0.5">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">Depósito</span>
            <span className="font-mono font-black text-cyan-300">
              Bs. {bs(totalDeposito)}
            </span>
          </div>
          <div className="border-x border-cyan-500/20 px-0.5">
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">Retiro</span>
            <span className="font-mono font-black text-amber-400">
              Bs. {bs(totalRetiro)}
            </span>
          </div>
          <div>
            <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold flex items-center justify-center gap-1">
              {(fechaDesde || fechaHasta) ? "Saldo (Filtro)" : "Saldo"}
              <button
                onClick={handleUpdatePlayerBalance}
                disabled={isUpdatingBalance}
                className="text-[#00ff66] hover:text-white bg-[#00ff66]/10 hover:bg-[#00ff66]/30 p-0.5 rounded transition-all"
                title="Actualizar saldo del jugador en la tabla profiles.balance"
              >
                <Database className={`h-3 w-3 ${isUpdatingBalance ? "animate-spin" : ""}`} />
              </button>
            </span>
            <span className="font-mono font-black text-white">
              Bs. {bs(saldoActualJugador)}
            </span>
          </div>
        </div>

        {/* BOTÓN GENERAL WHATSAPP */}
        <Button
          onClick={handleShareAllWhatsApp}
          className="w-full bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(37,211,102,0.3)] flex items-center justify-center gap-2 text-xs transition-all shrink-0"
        >
          <MessageCircle className="h-4 w-4 fill-black" /> 📱 Enviar Todo el Resumen y Movimientos por WhatsApp
        </Button>

        {/* LISTADO DE MOVIMIENTOS */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {movsQ.isLoading ? (
            <p className="py-12 text-center text-sm text-cyan-400 animate-pulse">
              Cargando auditoría de movimientos...
            </p>
          ) : movsQ.isError ? (
            <div className="py-8 text-center text-sm text-rose-400 space-y-3">
              <p>No se pudo cargar la auditoría completa. No se están ocultando errores ni mostrando un historial parcial.</p>
              <p className="text-xs">{(movsQ.error as any)?.message || "Error de consulta"}</p>
              <Button variant="outline" size="sm" onClick={() => movsQ.refetch()}>Reintentar</Button>
            </div>
          ) : movimientos.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              No se encontraron movimientos registrados para este jugador en el rango seleccionado.
            </p>
          ) : (
            movimientos.map((m) => {
              const isRemate = m.tipo === "REMATE" || m.tipo === "DETALLE REMATE";
              const isDeposito = m.tipo === "DEPOSITO";
              const isRetiro = m.tipo === "RETIRO";

              return (
                <div
                  key={m.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-cyan-500/20 bg-black/80 p-3 hover:border-cyan-500/50 transition-colors text-xs"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-500/30 px-2 py-0.5 rounded text-[10px]">
                        {m.tipo}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {fechaHoraCaracas(m.created_at).fecha} {fechaHoraCaracas(m.created_at).hora}
                      </span>
                    </div>
                    <p className="truncate text-slate-200 font-medium">
                      {m.descripcion}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <p className={`font-mono font-bold text-sm ${isRemate ? "text-amber-400" : isDeposito ? "text-[#00ff66]" : isRetiro ? "text-red-400" : "text-cyan-400"}`}>
                        Bs. {bs(m.montoJugado !== undefined ? m.montoJugado : m.monto)}
                      </p>
                      <span className={`text-[10px] uppercase font-bold block ${m.estado === 'ganador' || m.estado === 'won' || m.estado === 'WON' ? 'text-[#00ff66]' : m.estado === 'perdedor' || m.estado === 'lost' || m.estado === 'LOST' ? 'text-rose-400' : 'text-amber-400'}`}>
                        {m.estado}
                      </span>
                    </div>

                    {/* BOTÓN WHATSAPP INDIVIDUAL */}
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 border-[#25D366]/50 bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366] hover:text-black shadow-[0_0_10px_rgba(37,211,102,0.2)]"
                      title="Enviar este movimiento por WhatsApp"
                      onClick={() => shareMovementWhatsApp(m)}
                    >
                      <MessageCircle className="h-4 w-4 fill-current" />
                    </Button>

                    {/* OJO: TICKERA BLANCA */}
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-500 hover:text-black shadow-[0_0_10px_rgba(6,182,212,0.2)]"
                      title="Ver Comprobante / Tickera"
                      onClick={() => setSelectedMovement(m)}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-cyan-500/20 pt-3 flex justify-end shrink-0">
          <Button
            variant="outline"
            onClick={onClose}
            className="border-cyan-500/40 bg-black text-cyan-400 hover:bg-cyan-500/20 h-10 font-bold px-5"
          >
            Cerrar Auditoría
          </Button>
        </div>
      </div>

      {/* COMPROBANTE UNIVERSAL: tickets, depósitos, retiros, jugadas, cobros y remates */}
      {selectedMovement && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
          <style>{`#print-section-ticket { -webkit-print-color-adjust: exact; print-color-adjust: exact; -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }`}</style>
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl bg-white text-black p-6 shadow-2xl space-y-4 font-mono">
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <div className="flex items-center gap-2 text-emerald-600 font-bold">
                <CheckCircle2 className="h-6 w-6" />
                <span>Comprobante de movimiento</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar comprobante"
                className="h-8 w-8 text-black hover:bg-slate-200 rounded-full"
                onClick={() => setSelectedMovement(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div id="print-section-ticket" className="mx-auto w-[54mm] rounded-xl border border-neutral-500 bg-white p-3 space-y-2 text-[11px] leading-[1.18] tracking-[-0.01em] antialiased font-['Arial_Narrow','Roboto_Condensed','Liberation_Sans_Narrow',Arial,sans-serif]">
              <div className="text-center font-bold text-black tracking-tight py-0.5 border-b border-neutral-400 pb-1.5">
                TABLA FIJA SOLUTORRES<br />
                COMPROBANTE DE MOVIMIENTO
              </div>

              <dl className="space-y-1 border-b border-neutral-400 pb-1.5">
                {detallesComprobante(selectedMovement).map(([etiqueta, valor], idx) => (
                  <div key={`${etiqueta}-${idx}`} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] gap-1 items-start">
                    <dt className="font-bold uppercase text-[9px] text-neutral-700">{etiqueta}:</dt>
                    <dd className="text-right break-words text-[10px] text-black">{valor}</dd>
                  </div>
                ))}
              </dl>

              {selectedMovement.detallesExtra?.origen === "ticket_apuestas_win" && (
                <div className="border-b border-neutral-400 py-1.5 space-y-1.5">
                  <p className="text-center font-bold uppercase">Detalle de jugadas</p>
                  {(selectedMovement.detallesExtra.lineas ?? []).map((l: any, idx: number) => (
                    <div key={l.id || idx} className="space-y-0.5 border-b border-neutral-300 pb-1 last:border-b-0 last:pb-0">
                      <div className="font-bold text-emerald-900 uppercase">
                        📌 {l.hip} — {l.carrera}ª C. [{String(l.tipoJugada || "win").toUpperCase()}]
                      </div>
                      <div className="flex justify-between items-start text-neutral-950 gap-1">
                        <span className="break-words">• #{l.nro} {l.nombre}</span>
                        <span className="font-bold text-black shrink-0">{fmt.format(l.monto)}</span>
                      </div>
                      <div className="text-[9px] uppercase">Estado: {l.estado || "pendiente"}</div>
                      {Number(l.montoPagar || 0) > 0 && <div className="text-[9px] font-bold">Premio: Bs. {fmt.format(l.montoPagar)}</div>}
                    </div>
                  ))}
                </div>
              )}

              <div className="text-center text-[9px] text-neutral-700 pt-1 tracking-tight break-all">
                CONTROL: {selectedMovement.id}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                className="flex-1 bg-sky-600 hover:bg-sky-700 text-white font-bold uppercase py-3 rounded-xl shadow-lg text-xs"
                onClick={() => window.print()}
              >
                <Printer className="w-4 h-4 mr-1.5" /> Imprimir comprobante
              </Button>
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold uppercase py-3 rounded-xl shadow-lg text-xs"
                onClick={() => shareMovementWhatsApp(selectedMovement)}
              >
                <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp
              </Button>
              <Button
                className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold uppercase py-2.5 rounded-xl shadow-lg text-xs"
                onClick={() => setSelectedMovement(null)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function EditLimitsModal({
  player,
  onClose,
  onSave,
  isSaving,
}: {
  player: PlayerRow;
  onClose: () => void;
  onSave: (payload: any) => void;
  isSaving: boolean;
}) {
  const [winNacCarrera, setWinNacCarrera] = useState(player.limite_win_nac_carrera ?? 5000);
  const [winNacCaballo, setWinNacCaballo] = useState(player.limite_win_nac_caballo ?? 2000);
  const [winIntCarrera, setWinIntCarrera] = useState(player.limite_win_int_carrera ?? 2000);
  const [winIntCaballo, setWinIntCaballo] = useState(player.limite_win_int_caballo ?? 1000);

  const [tablaNacCarrera, setTablaNacCarrera] = useState(player.limite_tabla_nac_carrera ?? 3000);
  const [tablaNacCaballo, setTablaNacCaballo] = useState(player.limite_tabla_nac_caballo ?? 1500);
  const [tablaIntCarrera, setTablaIntCarrera] = useState(player.limite_tabla_int_carrera ?? 1500);
  const [tablaIntCaballo, setTablaIntCaballo] = useState(player.limite_tabla_int_caballo ?? 800);

  useEffect(() => {
    setWinNacCarrera(player.limite_win_nac_carrera ?? 5000);
    setWinNacCaballo(player.limite_win_nac_caballo ?? 2000);
    setWinIntCarrera(player.limite_win_int_carrera ?? 2000);
    setWinIntCaballo(player.limite_win_int_caballo ?? 1000);
    setTablaNacCarrera(player.limite_tabla_nac_carrera ?? 3000);
    setTablaNacCaballo(player.limite_tabla_nac_caballo ?? 1500);
    setTablaIntCarrera(player.limite_tabla_int_carrera ?? 1500);
    setTablaIntCaballo(player.limite_tabla_int_caballo ?? 800);
  }, [player]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      id: player.id,
      limite_win_nac_carrera: Number(winNacCarrera),
      limite_win_nac_caballo: Number(winNacCaballo),
      limite_win_int_carrera: Number(winIntCarrera),
      limite_win_int_caballo: Number(winIntCaballo),
      limite_tabla_nac_carrera: Number(tablaNacCarrera),
      limite_tabla_nac_caballo: Number(tablaNacCaballo),
      limite_tabla_int_carrera: Number(tablaIntCarrera),
      limite_tabla_int_caballo: Number(tablaIntCaballo),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
      <div className="w-full max-w-lg rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(0,255,102,0.15)] text-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[#00ff66]/30 pb-3">
          <div className="flex items-center gap-2 text-[#00ff66] font-bold text-sm sm:text-base">
            <ShieldAlert className="h-5 w-5" />
            <span>Límites de Apuesta — {player.display_name || "Jugador"}</span>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-slate-400 hover:text-white hover:bg-black/50 rounded-full"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="rounded-xl border border-[#00ff66]/30 bg-black/60 p-3 space-y-3">
            <div className="font-bold text-[#00ff66] uppercase text-xs tracking-wider border-b border-[#00ff66]/20 pb-1">
              🏆 GANADORES (WIN)
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Nac. / Carrera (Bs.)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={winNacCarrera}
                  onChange={(e) => setWinNacCarrera(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Nac. / Ejemplar (Bs.)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={winNacCaballo}
                  onChange={(e) => setWinNacCaballo(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Int. / Carrera (Bs.)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={winIntCarrera}
                  onChange={(e) => setWinIntCarrera(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Int. / Ejemplar (Bs.)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  value={winIntCaballo}
                  onChange={(e) => setWinIntCaballo(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#00ff66]/30 bg-black/60 p-3 space-y-3">
            <div className="font-bold text-[#00ff66] uppercase text-xs tracking-wider border-b border-[#00ff66]/20 pb-1">
              📌 TABLAS FIJAS (TICKETS)
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Nac. / Carrera (Cantidad)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={tablaNacCarrera}
                  onChange={(e) => setTablaNacCarrera(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Nac. / Ejemplar (Cantidad)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={tablaNacCaballo}
                  onChange={(e) => setTablaNacCaballo(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Int. / Carrera (Cantidad)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={tablaIntCarrera}
                  onChange={(e) => setTablaIntCarrera(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[10px] uppercase text-slate-400">Int. / Ejemplar (Cantidad)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={tablaIntCaballo}
                  onChange={(e) => setTablaIntCaballo(e.target.value)}
                  className="h-9 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={isSaving}
              className="flex-1 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-all"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSaving ? "GUARDANDO..." : "GUARDAR LÍMITES"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/20 h-10 font-bold"
            >
              Cancelar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
