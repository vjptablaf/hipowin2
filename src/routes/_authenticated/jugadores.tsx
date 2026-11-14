/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import { RefreshCw, Copy, Users, SlidersHorizontal, X, Save, ShieldAlert, Eye, FileText, CheckCircle2, Ticket as TicketIcon, MessageCircle, Calendar as CalendarIcon, ArrowDownCircle, ArrowUpCircle, Ticket, Database, Printer, Ban, DollarSign } from "lucide-react";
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
  const [editingBalancePlayer, setEditingBalancePlayer] = useState<PlayerRow | null>(null);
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
                onEditBalance={(player) => setEditingBalancePlayer(player)}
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

      {editingBalancePlayer && (
        <EditBalanceModal
          key={editingBalancePlayer.id}
          player={editingBalancePlayer}
          banqueroId={session?.userId}
          onClose={() => setEditingBalancePlayer(null)}
          onSuccess={() => {
            setEditingBalancePlayer(null);
            qc.invalidateQueries({ queryKey: ["my-players", session?.userId] });
          }}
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
  onEditBalance,
  onEditLimits,
  onAudit,
}: {
  player: PlayerRow;
  onEditBalance: (player: PlayerRow) => void;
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
              className="h-8 w-8 border-amber-500/40 bg-amber-950/40 text-amber-400 hover:bg-amber-500 hover:text-black"
              title="Editar saldo del jugador"
              onClick={() => onEditBalance(player)}
            >
              <DollarSign className="h-4 w-4" />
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

function EditBalanceModal({
  player,
  banqueroId,
  onClose,
  onSuccess,
}: {
  player: PlayerRow;
  banqueroId?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [nuevoSaldo, setNuevoSaldo] = useState(String(player.balance ?? 0));
  const [motivo, setMotivo] = useState("Ajuste manual de saldo por banquero");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saldoNum = Number(nuevoSaldo);
    if (isNaN(saldoNum)) {
      toast.error("Por favor ingrese un monto válido.");
      return;
    }

    try {
      setIsSubmitting(true);

      // 1. Actualizar balance en profiles
      const { error: errProf } = await supabase
        .from("profiles")
        .update({ balance: saldoNum })
        .eq("id", player.id);

      if (errProf) throw errProf;

      // 2. Registrar movimiento de auditoría
      const diff = saldoNum - Number(player.balance ?? 0);
      const tipoMov = diff >= 0 ? "DEPOSITO" : "RETIRO";

      await supabase.from("movimientos").insert({
        player_id: player.id,
        banquero_id: banqueroId || null,
        tipo: tipoMov,
        monto: Math.abs(diff),
        descripcion: `${motivo} (Saldo anterior: Bs. ${bs(Number(player.balance ?? 0))} -> Nuevo saldo: Bs. ${bs(saldoNum)})`,
        estado: "completado",
        created_at: new Date().toISOString(),
      });

      toast.success("Saldo actualizado con éxito.");
      onSuccess();
    } catch (err: any) {
      console.error("Error al actualizar saldo:", err);
      toast.error(err?.message || "No se pudo actualizar el saldo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
      <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(245,158,11,0.15)] text-slate-100 space-y-4">
        <div className="flex items-center justify-between border-b border-amber-500/30 pb-3">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <DollarSign className="h-5 w-5" />
            <span>Ajustar Saldo — {player.display_name || "Jugador"}</span>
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

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400">Saldo Actual</Label>
            <div className="font-mono text-sm font-black text-amber-400 bg-black/60 p-2 rounded-xl border border-amber-500/30">
              Bs. {bs(Number(player.balance ?? 0))}
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400">Nuevo Saldo (Bs.)</Label>
            <Input
              type="number"
              step="0.01"
              value={nuevoSaldo}
              onChange={(e) => setNuevoSaldo(e.target.value)}
              className="h-10 bg-black border-amber-500/50 text-amber-300 font-bold text-sm"
              autoFocus
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400">Motivo / Descripción</Label>
            <Input
              type="text"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="h-9 bg-black border-amber-500/30 text-slate-200 text-xs"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(245,158,11,0.3)] transition-all"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSubmitting ? "GUARDANDO..." : "ACTUALIZAR SALDO"}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-amber-500/40 bg-black text-amber-400 hover:bg-amber-500/20 h-10 font-bold"
            >
              Cancelar
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function shareMovementWhatsApp(movement: MovimientoAuditoria) {
  const extra = movement.detallesExtra || {};
  const estadoUpper = String(movement.estado || "").toUpperCase();
  const esGanador = estadoUpper === "GANADOR" || estadoUpper === "WON";
  const esPerdedor = estadoUpper === "PERDEDOR" || estadoUpper === "LOST";
  const fechaStr = new Date(movement.created_at).toLocaleString();

  let msg = "";
  if (extra.origen === "ticket_apuestas_win") {
    msg = `*TICKET HÍPICO #${extra.nroTicket}*\n` +
          `Fecha: ${extra.fecha} - ${extra.hora}\n\n`;
    extra.lineas.forEach((l: any) => {
      const tipoTxt = (l.tipoJugada || "win").toUpperCase();
      msg += `📌 ${l.hip} (${l.carrera}ª) [${tipoTxt}] -> #${l.nro} ${l.nombre}: Bs. ${fmt.format(l.monto)}\n`;
    });
    msg += `\n*TOTAL: Bs. ${fmt.format(extra.total)}*`;
  } else if (extra.origen === "tickets_tabla_fija") {
    msg = `*TABLA FIJA SOLUTORRES - TICKET*\n` +
          `📅 ${fechaStr}\n` +
          `🎫 Código: ${extra.code}\n` +
          `🔢 Tablas: ${extra.multiplier}\n` +
          `💰 Monto: Bs. ${bs(extra.amount)}\n` +
          `🏆 Estado: ${esGanador ? "GANADOR (Bs. " + bs(extra.payout) + ")" : esPerdedor ? "LOST / PERDEDOR" : movement.estado}`;
  } else {
    msg = `*TABLA FIJA SOLUTORRES*\n` +
          `📅 ${fechaStr}\n` +
          `📌 Operación: ${movement.tipo}\n` +
          `📝 ${movement.descripcion}\n` +
          `💰 Monto: Bs. ${bs(movement.montoJugado !== undefined ? movement.montoJugado : movement.monto)}\n` +
          `🔹 Estado: ${movement.estado}`;
  }

  const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(url, "_blank");
}

function AuditPlayerModal({ player, onClose }: { player: PlayerRow; onClose: () => void }) {
  const [selectedTicketModalData, setSelectedTicketModalData] = useState<any | null>(null);
  const qc = useQueryClient();
  
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [isUpdatingBalance, setIsUpdatingBalance] = useState(false);

  const movsQ = useQuery({
    queryKey: ["audit-player-movements", player.id],
    queryFn: async () => {
      const lista: MovimientoAuditoria[] = [];

      let hipsMap = new Map<string, string>();
      try {
        const { data: hipsData } = await supabase.from("hipodromos").select("idhip, nomhip");
        (hipsData ?? []).forEach((h) => hipsMap.set(String(h.idhip).trim(), String(h.nomhip).trim()));
      } catch (e) {}

      let detMap = new Map<string, string>();
      try {
        const { data: detData } = await supabase.from("detprog").select("idhip, fecha, carrera, nroejem, nombreeje");
        (detData ?? []).forEach((d) => detMap.set(`${String(d.idhip).trim()}_${d.fecha}_${d.carrera}_${d.nroejem}`, String(d.nombreeje).trim()));
      } catch (e) {}

      // 1. APUESTAS WIN AGRUPADAS POR TICKET
      try {
        const { data: apuestasWin } = await supabase
          .from("apuestas_win")
          .select("*")
          .eq("user_id", player.id);

        const agrupadosTicket = new Map();
        (apuestasWin ?? []).forEach((w) => {
          const nroTicket = w.nroticket || "S/N";
          const idHipRaw = String(w.idhip || "").trim();
          const nomCompletoHip = hipsMap.get(idHipRaw) || (idHipRaw === "RINC" ? "LA RINCONADA" : idHipRaw);
          const ejKey = `${idHipRaw}_${w.fecha}_${w.carrera}_${w.nroejem}`;
          const caballoNombre = detMap.get(ejKey) || `Ejemplar #${w.nroejem}`;

          if (!agrupadosTicket.has(nroTicket)) {
            agrupadosTicket.set(nroTicket, {
              nroticket: nroTicket,
              fecha: w.fecha,
              hora: w.created_at ? new Date(w.created_at).toLocaleTimeString() : "--:--:--",
              created_at: w.created_at,
              total: 0,
              lineas: [],
              status: w.status || "pendiente",
            });
          }
          const t = agrupadosTicket.get(nroTicket);
          const montoLin = Number(w.monto || 0);
          t.total += montoLin;
          t.lineas.push({
            id: w.id,
            hip: nomCompletoHip,
            carrera: w.carrera,
            nro: w.nroejem,
            nombre: caballoNombre,
            monto: montoLin,
            tipoJugada: w.tipo_jugada || w.tipojugada || w.modalidad || "win",
          });
        });

        agrupadosTicket.forEach((t) => {
          lista.push({
            id: `ticket-win-${t.nroticket}`,
            tipo: "APUESTA_WIN",
            monto: t.total,
            montoJugado: t.total,
            descripcion: `Ticket Hípico #${t.nroticket} (${t.lineas.length} jugada/s)`,
            estado: t.status,
            created_at: t.created_at,
            detallesExtra: {
              origen: "ticket_apuestas_win",
              nroTicket: t.nroticket,
              fecha: t.fecha,
              hora: t.hora,
              lineas: t.lineas,
              total: t.total,
              metodoPago: "saldo",
            },
          });
        });
      } catch (e) {}

      // 2. TICKETS TABLA FIJA
      try {
        const { data: ticketsTabla } = await supabase
          .from("tickets")
          .select("*")
          .eq("player_id", player.id);

        (ticketsTabla ?? []).forEach((t) => {
          const statusLower = String(t.status || "pendiente").toLowerCase();
          let estadoMostrar = statusLower;
          if (statusLower === "won" || statusLower === "ganador") estadoMostrar = "WON";
          else if (statusLower === "lost" || statusLower === "perdedor") estadoMostrar = "LOST";

          const montoVal = Number(t.amount || 0);
          const payoutVal = Number(t.payout || 0);

          lista.push({
            id: `ticket-tabla-${t.id}`,
            tipo: "TICKET TABLA FIJA",
            monto: montoVal,
            montoJugado: montoVal,
            montoGanado: payoutVal,
            descripcion: `Ticket Tabla Fija #${t.code} - ${t.multiplier || 1} tablas`,
            estado: estadoMostrar,
            created_at: t.created_at,
            detallesExtra: {
              origen: "tickets_tabla_fija",
              code: t.code,
              multiplier: t.multiplier || 1,
              amount: montoVal,
              payout: payoutVal,
              rawRecord: t,
            },
          });
        });
      } catch (e) {}

      // 3. DETALLES DE REMATE
      try {
        let { data: detRemates } = await supabase
          .from("det_remate")
          .select("*")
          .eq("player_id", player.id);

        if (!detRemates || detRemates.length === 0) {
          const { data: detRematesAlt } = await supabase
            .from("det_remate")
            .select("*")
            .eq("user_id", player.id);
          detRemates = detRematesAlt;
        }

        (detRemates ?? []).forEach((dr) => {
          const montoVal = Number(dr.precio || dr.monto || dr.amount || dr.precio1 || 0);
          const caballoNum = dr.numero || dr.nroejem || "";
          const desc = dr.descripcion || `Detalle Remate Ejemplar #${caballoNum} (Bs. ${bs(montoVal)})`;

          lista.push({
            id: `det-remate-${dr.id}`,
            tipo: "DETALLE REMATE",
            monto: montoVal,
            montoJugado: montoVal,
            descripcion: desc,
            estado: dr.estado || "completado",
            created_at: dr.created_at || new Date().toISOString(),
            detallesExtra: { origen: "det_remate", rawRecord: dr },
          });
        });
      } catch (e) {}

      // 4. MOVIMIENTOS
      try {
        const { data: movs, error: movsErr } = await supabase
          .from("movimientos")
          .select("*")
          .eq("player_id", player.id)
          .order("created_at", { ascending: true });

        if (!movsErr && movs) {
          movs.forEach((m) => {
            const tipoUpper = String(m.tipo || "").toUpperCase();
            if (tipoUpper === "APUESTA_WIN") return; // Ya se procesó arriba

            const descUpper = String(m.descripcion || "").toUpperCase();
            const esRemate = tipoUpper.includes("REMATE") || descUpper.includes("REMATE") || tipoUpper === "REMATE";

            const tipoNormalizado = esRemate ? "REMATE" : tipoUpper;
            const montoVal = Number(m.monto || 0);

            lista.push({
              id: `mov-${m.id}`,
              tipo: tipoNormalizado,
              monto: montoVal,
              montoJugado: (esRemate || tipoNormalizado === "TICKET" || tipoNormalizado === "JUGADA" || tipoNormalizado === "APUESTA") ? montoVal : undefined,
              descripcion: m.descripcion || `Movimiento de tipo ${m.tipo}`,
              estado: m.estado || "completado",
              created_at: m.created_at,
              detallesExtra: { origen: "movimientos", ...m },
            });
          });
        }
      } catch (e) {}

      lista.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return lista;
    },
  });

  const todosMovimientos = movsQ.data ?? [];

  const movimientos = todosMovimientos.filter((m) => {
    if (!fechaDesde && !fechaHasta) return true;
    if (!m.created_at) return true;
    const fechaMov = m.created_at.split("T")[0];
    if (fechaDesde && fechaMov < fechaDesde) return false;
    if (fechaHasta && fechaMov > fechaHasta) return false;
    return true;
  });

  const totalJugado = movimientos
    .filter((m) => {
      const t = String(m.tipo || "").toUpperCase();
      return ["TICKET TABLA FIJA", "APUESTA_WIN", "REMATE", "DETALLE REMATE", "JUGADA", "APUESTA", "TICKET"].includes(t) && m.estado !== "cancelado";
    })
    .reduce((acc, m) => acc + (m.montoJugado !== undefined ? Number(m.montoJugado) : Number(m.monto || 0)), 0);

  const totalGanado = movimientos
    .filter((m) => {
      const estadoUpper = String(m.estado || "").toUpperCase();
      return ["GANADOR", "WON", "COBRADO"].includes(estadoUpper) || m.tipo === "PREMIO" || m.tipo === "REEMBOLSO";
    })
    .reduce((acc, m) => acc + (m.montoGanado !== undefined && m.montoGanado > 0 ? Number(m.montoGanado) : Number(m.monto || 0)), 0);

  const totalDeposito = movimientos
    .filter((m) => String(m.tipo || "").toLowerCase() === "deposito" && m.estado !== "cancelado")
    .reduce((acc, m) => acc + Number(m.monto || 0), 0);

  const totalRetiro = movimientos
    .filter((m) => String(m.tipo || "").toLowerCase() === "retiro" && m.estado !== "cancelado")
    .reduce((acc, m) => acc + Number(m.monto || 0), 0);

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
      const fecha = new Date(m.created_at).toLocaleDateString();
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
          ) : movimientos.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              No se encontraron movimientos registrados para este jugador en el rango seleccionado.
            </p>
          ) : (
            movimientos.map((m) => {
              const isRemate = m.tipo === "REMATE" || m.tipo === "DETALLE REMATE";
              const isDeposito = m.tipo === "DEPOSITO";
              const isRetiro = m.tipo === "RETIRO";
              const isTicketWin = m.detallesExtra?.origen === "ticket_apuestas_win";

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
                        {new Date(m.created_at).toLocaleString()}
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

                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 border-[#25D366]/50 bg-[#25D366]/10 text-[#25D366] hover:bg-[#25D366] hover:text-black shadow-[0_0_10px_rgba(37,211,102,0.2)]"
                      title="Enviar este movimiento por WhatsApp"
                      onClick={() => shareMovementWhatsApp(m)}
                    >
                      <MessageCircle className="h-4 w-4 fill-current" />
                    </Button>

                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-500 hover:text-black shadow-[0_0_10px_rgba(6,182,212,0.2)]"
                      title="Ver Comprobante / Tickera"
                      onClick={() => {
                        if (isTicketWin) {
                          setSelectedTicketModalData(m.detallesExtra);
                        } else {
                          toast.info("Este movimiento no es un ticket hípico con formato de tickera.");
                        }
                      }}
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

      {selectedTicketModalData && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
          <div className="w-full max-w-md rounded-2xl bg-white text-black p-6 shadow-2xl space-y-4 font-mono">
            
            <div className="flex items-center justify-between border-b pb-3 print:hidden">
              <div className="flex items-center gap-2 text-emerald-600 font-bold">
                <CheckCircle2 className="h-6 w-6" />
                <span>Comprobante de Ticket</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-black hover:bg-slate-200 rounded-full"
                onClick={() => setSelectedTicketModalData(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div id="print-section-ticket" className="mx-auto w-[54mm] rounded-xl border border-neutral-500 bg-white p-3 space-y-2 text-[11px] leading-[1.18] tracking-[-0.01em]">
              <div className="flex justify-between font-bold text-xs">
                <span>TICKET:</span>
                <span>{selectedTicketModalData.nroTicket}</span>
              </div>
              <div className="flex justify-between text-[10px] text-neutral-800 border-b border-neutral-400 pb-1.5">
                <span>FECHA: {selectedTicketModalData.fecha}</span>
                <span>HORA: {selectedTicketModalData.hora}</span>
              </div>

              <div className="text-center font-bold text-black tracking-tight py-0.5">
                TABLA FIJA SOLUTORRES<br />
                APUESTAS COMBINADAS
              </div>

              <div className="text-[10px] font-bold text-center text-neutral-900 bg-neutral-200 py-0.5 rounded uppercase">
                PAGO: {selectedTicketModalData.metodoPago}
              </div>

              <div className="border-t border-b border-solid border-neutral-400 py-1.5 space-y-1">
                {selectedTicketModalData.lineas.map((l: any, idx: number) => {
                  const tipoTxt = (l.tipoJugada || "win").toUpperCase();
                  return (
                    <div key={idx} className="space-y-0.5 border-b border-neutral-300 pb-1 last:border-b-0 last:pb-0">
                      <div className="font-bold text-emerald-900 uppercase">
                        📌 {l.hip} — {l.carrera}ª C. [{tipoTxt}]
                      </div>
                      <div className="flex justify-between items-start text-neutral-950 gap-1">
                        <span className="break-words">• #{l.nro} {l.nombre}</span>
                        <span className="font-bold text-black shrink-0">{fmt.format(l.monto)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-0.5 pt-0.5 text-[10px] leading-[1.3]">
                <div className="flex justify-between text-neutral-800">
                  <span>({selectedTicketModalData.lineas.length} JUGADAS) SUB:</span>
                  <span>{fmt.format(selectedTicketModalData.total)}</span>
                </div>
                <div className="flex justify-between font-bold text-xs border-t border-neutral-500 pt-0.5 text-black">
                  <span>TOTAL BS.:</span>
                  <span>{fmt.format(selectedTicketModalData.total)}</span>
                </div>
              </div>

              <div className="text-center text-[9px] text-neutral-700 pt-1 tracking-tight">
                CONTROL: {Math.random().toString(36).substring(2, 12).toUpperCase()}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                className="flex-1 bg-sky-600 hover:bg-sky-700 text-white font-bold uppercase py-3 rounded-xl shadow-lg text-xs"
                onClick={() => window.print()}
              >
                <Printer className="w-4 h-4 mr-1.5" /> Imprimir Tickera
              </Button>
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold uppercase py-3 rounded-xl shadow-lg text-xs"
                onClick={() => {
                  let texto = `*TICKET HÍPICO #${selectedTicketModalData.nroTicket}*\n`;
                  texto += `Fecha: ${selectedTicketModalData.fecha} - ${selectedTicketModalData.hora}\n\n`;
                  selectedTicketModalData.lineas.forEach((l: any) => {
                    const tipoTxt = (l.tipoJugada || "win").toUpperCase();
                    texto += `📌 ${l.hip} (${l.carrera}ª) [${tipoTxt}] -> #${l.nro} ${l.nombre}: Bs. ${fmt.format(l.monto)}\n`;
                  });
                  texto += `\n*TOTAL: Bs. ${fmt.format(selectedTicketModalData.total)}*`;
                  window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`, "_blank");
                }}
              >
                <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp
              </Button>
              <Button
                className="w-full bg-slate-800 hover:bg-slate-900 text-white font-bold uppercase py-2.5 rounded-xl shadow-lg text-xs"
                onClick={() => setSelectedTicketModalData(null)}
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
