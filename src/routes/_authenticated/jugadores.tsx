/* eslint-disable */
// @ts-nocheck
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo } from "react";
import { RefreshCw, Copy, Users, SlidersHorizontal, X, Save, ShieldAlert, Eye, FileText, MessageCircle, ArrowDownCircle, ArrowUpCircle, Ticket, Database, Flame, KeyRound, ListOrdered, UserPlus } from "lucide-react";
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

type PlayerRow = {
  id: string;
  display_name: string | null;
  seudonimo?: string | null;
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
  montoReal: number;
  descripcion: string;
  estado: string;
  created_at: string;
  detallesExtra?: any;
};

function normalizarFlag(val: unknown): number {
  if (val === 1 || val === true) return 1;
  const num = Number(val);
  return !Number.isNaN(num) && num === 1 ? 1 : 0;
}

function formatearMascaraMonto(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "0,00";
  const cents = Number.parseInt(digits, 10) || 0;
  return (cents / 100).toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parsearMascaraMonto(masked: string): number {
  const digits = masked.replace(/\D/g, "");
  if (!digits) return 0;
  const cents = Number.parseInt(digits, 10) || 0;
  return Math.round(cents) / 100;
}

function fechaRemateCaracas(iso: string) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  return ["year", "month", "day"].map((t) => parts.find((p) => p.type === t)?.value ?? "").join("-");
}

function armarRematesJugador(movimientos: any[], playerId: string, playerName: string, fechaFiltro?: string) {
  const lista: any[] = [];
  let totalRematesJugados = 0;
  let totalRematesGanados = 0;

  for (const m of movimientos) {
    if (fechaFiltro) {
      const fechaMov = m.created_at ? fechaRemateCaracas(m.created_at) : "";
      if (fechaMov !== fechaFiltro) continue;
    }

    const subTipo = String(m.sub_tipo || "").toLowerCase().trim();
    const tipo = String(m.tipo || "").toLowerCase().trim();
    const desc = String(m.descripcion || "").toLowerCase().trim();
    const valor = Number(m.monto || 0);
    const absVal = Math.abs(valor);

    const esPremio =
      subTipo === "remate_premio" ||
      subTipo.includes("premio") ||
      tipo.includes("premio") ||
      desc.includes("premio") ||
      desc.includes("ganador") ||
      desc.includes("pago de remate");

    const esRemateGeneral =
      esPremio ||
      subTipo.includes("remate") ||
      tipo.includes("remate") ||
      desc.includes("remate") ||
      desc.includes("cierre");

    if (!esRemateGeneral) continue;

    if (esPremio) {
      totalRematesGanados += absVal;
      lista.push({ ...m, esPremio: true, esCredito: true, etiqueta: "🏆 PREMIO / GANADOR" });
    } else {
      totalRematesJugados += absVal;
      lista.push({ ...m, esPremio: false, esCredito: false, etiqueta: "Adjudicado / Cierre" });
    }
  }

  return { lista, totalRemates: totalRematesJugados, totalPremios: totalRematesGanados };
}

function JugadoresPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [editingPlayer, setEditingPlayer] = useState<PlayerRow | null>(null);
  const [auditingPlayer, setAuditingPlayer] = useState<PlayerRow | null>(null);
  const [showAddPlayerModal, setShowAddPlayerModal] = useState(false);
  const [editingPasswordPlayer, setEditingPasswordPlayer] = useState<PlayerRow | null>(null);

  const playersQ = useQuery({
    queryKey: ["my-players", session?.userId],
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select(`
          id, display_name, seudonimo, email, balance, created_at,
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
        <AppNav title="Mis jugadores" backTo="/admin" backLabel="VOLVER" showHelp={false} />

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
          <div className="flex items-center justify-between gap-2 flex-wrap border-b border-[#00ff66]/20 pb-3">
            <h2 className="text-lg font-bold text-[#00ff66] flex items-center gap-2">
              <Users className="h-5 w-5" />
              Vinculados ({players.length})
            </h2>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/60 bg-[#00ff66]/20 text-[#00ff66] hover:bg-[#00ff66] hover:text-black shadow-[0_0_10px_rgba(0,255,102,0.15)] transition-all"
                onClick={() => setShowAddPlayerModal(true)}
              >
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                Agregar jugador
              </Button>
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
          </div>

          <ul className="mt-4 space-y-3">
            {players.map((p) => (
              <PlayerCard
                key={p.id}
                player={p}
                onEditLimits={(player) => setEditingPlayer(player)}
                onAudit={(player) => setAuditingPlayer(player)}
                onEditPassword={(player) => setEditingPasswordPlayer(player)}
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

      {showAddPlayerModal && session?.userId && (
        <AddPlayerModal
          banqueroId={session.userId}
          banqueroProfile={session?.profile}
          onClose={() => setShowAddPlayerModal(false)}
          onCreated={async () => {
            setShowAddPlayerModal(false);
            await qc.invalidateQueries({ queryKey: ["my-players", session?.userId] });
            await qc.invalidateQueries({ queryKey: ["session"] });
            await playersQ.refetch();
            navigate({ to: "/jugadores", replace: true });
          }}
        />
      )}

      {editingPasswordPlayer && (
        <EditPasswordModal
          player={editingPasswordPlayer}
          onClose={() => setEditingPasswordPlayer(null)}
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
  onEditPassword,
}: {
  player: PlayerRow;
  onEditLimits: (player: PlayerRow) => void;
  onAudit: (player: PlayerRow) => void;
  onEditPassword: (player: PlayerRow) => void;
}) {
  return (
    <li className="rounded-xl border border-[#00ff66]/30 bg-black/80 p-3.5 shadow-[0_0_10px_rgba(0,255,102,0.05)] hover:border-[#00ff66]/60 transition-colors">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate font-bold text-slate-100 text-sm">
            {player.display_name ?? "Sin nombre"}
            {player.seudonimo ? (
              <span className="ml-2 text-xs font-normal text-[#00ff66]">@{player.seudonimo}</span>
            ) : null}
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
          <div className="flex items-center gap-1">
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
              className="h-8 w-8 border-amber-500/40 bg-amber-950/30 text-amber-400 hover:bg-amber-500 hover:text-black"
              title="Cambiar contraseña del jugador"
              onClick={() => onEditPassword(player)}
            >
              <KeyRound className="h-4 w-4" />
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

function AddPlayerModal({
  banqueroId,
  banqueroProfile,
  onClose,
  onCreated,
}: {
  banqueroId: string;
  banqueroProfile?: any;
  onClose: () => void;
  onCreated: () => void | Promise<void>;
}) {
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState("");
  const [seudonimo, setSeudonimo] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saldoInicial, setSaldoInicial] = useState("0,00");
  const [alimentarMovimientos, setAlimentarMovimientos] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const verificarSeudonimoUnico = async (alias: string) => {
    const cleanAlias = alias.trim();
    if (!cleanAlias) return true;

    const { data: rpcDisponible, error: rpcErr } = await supabase.rpc(
      "verificar_seudonimo_disponible",
      { _seudonimo: cleanAlias }
    );

    if (!rpcErr && typeof rpcDisponible === "boolean") {
      return rpcDisponible;
    }

    const escapedAlias = cleanAlias.replace(/[%_]/g, "\\$&");
    const { data, error } = await supabase
      .from("profiles")
      .select("id, seudonimo")
      .ilike("seudonimo", escapedAlias);

    if (error) {
      throw new Error(error.message || "No se pudo validar la disponibilidad del seudónimo.");
    }

    const coincide = (data ?? []).some(
      (row: any) =>
        String(row.seudonimo || "").trim().toLowerCase() === cleanAlias.toLowerCase()
    );

    return !coincide;
  };

  const restaurarSesionBanquero = async (banqueroSession: any) => {
    if (!banqueroSession?.access_token || !banqueroSession?.refresh_token) return;
    const { data: currentAuth } = await supabase.auth.getSession();
    if (currentAuth?.session?.user?.id !== banqueroId) {
      await supabase.auth.setSession({
        access_token: banqueroSession.access_token,
        refresh_token: banqueroSession.refresh_token,
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || password.length < 6) {
      toast.error("Ingresa un correo válido y una clave de al menos 6 caracteres.");
      return;
    }

    const cleanSeudonimo = seudonimo.trim() || null;
    const { data: currentSessionData } = await supabase.auth.getSession();
    const banqueroSession = currentSessionData?.session;

    try {
      setIsSaving(true);

      const { data: banqueroDbProfile } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta")
        .eq("id", banqueroId)
        .maybeSingle();

      const modalFlags = {
        win: normalizarFlag(banqueroDbProfile?.win ?? banqueroProfile?.win),
        tabla: normalizarFlag(banqueroDbProfile?.tabla ?? banqueroProfile?.tabla),
        remate: normalizarFlag(banqueroDbProfile?.remate ?? banqueroProfile?.remate),
        dupleta: normalizarFlag(banqueroDbProfile?.dupleta ?? banqueroProfile?.dupleta),
      };

      if (cleanSeudonimo) {
        const esUnico = await verificarSeudonimoUnico(cleanSeudonimo);
        if (!esUnico) {
          toast.error(`El seudónimo "${cleanSeudonimo}" ya está registrado. Elige otro.`);
          return;
        }
      }

      const montoSaldo = parsearMascaraMonto(saldoInicial);
      const balanceVal = isNaN(montoSaldo) ? 0 : montoSaldo;

      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            display_name: displayName.trim() || null,
            seudonimo: cleanSeudonimo,
            ...modalFlags,
          },
        },
      });

      await restaurarSesionBanquero(banqueroSession);

      if (authErr) throw authErr;

      const createdUserId = authData?.user?.id;
      if (createdUserId) {
        const { error: rpcErr } = await supabase.rpc("banquero_crear_vincular_jugador", {
          _player_id: createdUserId,
          _email: email.trim(),
          _display_name: displayName.trim() || null,
          _saldo_inicial: balanceVal,
          _seudonimo: cleanSeudonimo,
        });

        if (rpcErr) {
          const msgRpc = String(rpcErr.message || "").toLowerCase();
          if (
            rpcErr.code === "23505" ||
            msgRpc.includes("seudónimo") ||
            msgRpc.includes("seudonimo") ||
            msgRpc.includes("ya está en uso")
          ) {
            throw new Error(`El seudónimo "${cleanSeudonimo}" ya está registrado. Elige otro.`);
          }
          const { error: fallbackRpcErr } = await supabase.rpc("banquero_crear_vincular_jugador", {
            _player_id: createdUserId,
            _email: email.trim(),
            _display_name: displayName.trim() || null,
            _saldo_inicial: balanceVal,
          });
          if (fallbackRpcErr) throw fallbackRpcErr;
        }

        const playerProfilePatch: Record<string, any> = {
          win: modalFlags.win,
          tabla: modalFlags.tabla,
          remate: modalFlags.remate,
          dupleta: modalFlags.dupleta,
        };
        if (cleanSeudonimo) {
          playerProfilePatch.seudonimo = cleanSeudonimo;
        }

        const { error: profUpdateErr } = await supabase
          .from("profiles")
          .update(playerProfilePatch)
          .eq("id", createdUserId);

        if (profUpdateErr) {
          if (profUpdateErr.code === "23505") {
            throw new Error(`El seudónimo "${cleanSeudonimo}" ya está registrado. Elige otro.`);
          }
          console.warn("Aviso al aplicar modalidades/seudónimo en profiles del jugador:", profUpdateErr.message);
        }

        if (alimentarMovimientos && balanceVal > 0) {
          const { error: movErr } = await supabase.from("movimientos").insert({
            player_id: createdUserId,
            banquero_id: banqueroId,
            tipo: "deposito",
            sub_tipo: "deposito",
            monto: Math.abs(balanceVal),
            descripcion: `Depósito inicial registrado por banquero al crear jugador (${cleanSeudonimo || displayName.trim() || email.trim()})`,
            estado: "approved",
            created_at: new Date().toISOString(),
          });

          if (movErr) {
            console.warn("Aviso al alimentar movimiento de depósito inicial:", movErr.message);
          } else {
            qc.invalidateQueries({ queryKey: ["audit-player-movements", createdUserId] });
            qc.invalidateQueries({ queryKey: ["depositos-saldo-aprobado", createdUserId] });
            qc.invalidateQueries({ queryKey: ["banquero-resumen-movimientos"] });
            qc.invalidateQueries({ queryKey: ["banquero-player-movimientos"] });
          }
        }
      }

      await restaurarSesionBanquero(banqueroSession);
      toast.success("Jugador agregado y asociado a tu banca con éxito.");
      await onCreated();
    } catch (err: any) {
      await restaurarSesionBanquero(banqueroSession);
      const msg = String(err?.message || "");
      const esDuplicado =
        err?.code === "23505" ||
        msg.toLowerCase().includes("duplicate key") ||
        msg.toLowerCase().includes("profiles_seudonimo") ||
        msg.toLowerCase().includes("ya está en uso") ||
        msg.toLowerCase().includes("ya está registrado");

      if (esDuplicado && cleanSeudonimo) {
        toast.error(`El seudónimo "${cleanSeudonimo}" ya está registrado. Elige otro.`);
      } else {
        toast.error(msg || "No se pudo agregar el jugador.");
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
      <div className="w-full max-w-sm rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(0,255,102,0.15)] text-slate-100 space-y-4">
        <div className="flex items-center justify-between border-b border-[#00ff66]/30 pb-3">
          <div className="flex items-center gap-2 text-[#00ff66] font-bold text-sm">
            <UserPlus className="h-5 w-5" />
            <span>Agregar Jugador</span>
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

        <form onSubmit={handleSave} className="space-y-3.5 text-xs">
          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Nombre</Label>
            <Input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Nombre del jugador"
              className="h-10 bg-black border-[#00ff66]/40 text-white font-bold text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Seudónimo (Único)</Label>
            <Input
              type="text"
              value={seudonimo}
              onChange={(e) => setSeudonimo(e.target.value)}
              placeholder="Ej. ElRayo, Carlitos77"
              className="h-10 bg-black border-[#00ff66]/40 text-[#00ff66] font-bold text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Correo</Label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jugador@correo.com"
              className="h-10 bg-black border-[#00ff66]/40 text-white font-bold text-xs"
              autoFocus
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Clave (Mín. 6 caracteres)</Label>
            <Input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="h-10 bg-black border-[#00ff66]/40 text-white font-bold text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Saldo Inicial (Bs.)</Label>
            <Input
              type="text"
              inputMode="numeric"
              value={saldoInicial}
              onChange={(e) => setSaldoInicial(formatearMascaraMonto(e.target.value))}
              onFocus={(e) => e.target.select()}
              placeholder="0,00"
              className="h-10 bg-black border-[#00ff66]/50 text-[#00ff66] font-mono font-bold text-sm text-center"
            />
          </div>

          <div className="rounded-xl border border-[#00ff66]/30 bg-black/70 p-2.5">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] font-bold text-[#00ff66]">
              <input
                type="checkbox"
                checked={alimentarMovimientos}
                onChange={(e) => setAlimentarMovimientos(e.target.checked)}
                className="h-4 w-4 rounded border-[#00ff66] bg-black text-[#00ff66] focus:ring-[#00ff66]"
              />
              <span>Alimentar movimientos (registrar depósito del banquero)</span>
            </label>
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={isSaving}
              className="flex-1 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-all"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSaving ? "GUARDANDO..." : "AGREGAR JUGADOR"}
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

function EditPasswordModal({
  player,
  onClose,
}: {
  player: PlayerRow;
  onClose: () => void;
}) {
  const [nuevaClave, setNuevaClave] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaClave || nuevaClave.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    try {
      setIsSaving(true);
      const { error } = await supabase.rpc("admin_update_user_password", {
        target_user_id: player.id,
        new_password: nuevaClave,
      });

      if (error) {
        throw error;
      }

      toast.success("Contraseña del jugador actualizada con éxito.");
      onClose();
    } catch (err: any) {
      console.error("Error al actualizar contraseña:", err);
      toast.error(err?.message || "No se pudo actualizar la contraseña. Verifica si tienes la función RPC configurada.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 font-mono">
      <div className="w-full max-w-sm rounded-2xl border border-amber-500/40 bg-[#060a08] p-5 shadow-[0_0_30px_rgba(245,158,11,0.15)] text-slate-100 space-y-4">
        <div className="flex items-center justify-between border-b border-amber-500/30 pb-3">
          <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
            <KeyRound className="h-5 w-5" />
            <span>Cambiar Clave — {player.display_name || "Jugador"}</span>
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

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="space-y-1.5">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Nueva Contraseña (Mín. 6 caracteres)</Label>
            <Input
              type="text"
              value={nuevaClave}
              onChange={(e) => setNuevaClave(e.target.value)}
              placeholder="Ingresa la nueva clave"
              className="h-10 bg-black border-amber-500/50 text-amber-300 font-bold text-sm text-center"
              autoFocus
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={isSaving}
              className="flex-1 bg-amber-500 hover:bg-amber-600 text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(245,158,11,0.3)] transition-all"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSaving ? "GUARDANDO..." : "CAMBIAR CLAVE"}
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
  const fechaStr = movement.created_at ? new Date(movement.created_at).toLocaleString() : "";
  const msg = `*TABLA FIJA SOLUTORRES - MOVIMIENTO*\n` +
            `📅 ${fechaStr}\n` +
            `📌 Operación: ${movement.tipo.toUpperCase()}\n` +
            `📝 ${movement.descripcion}\n` +
            `💰 Monto: Bs. ${bs(movement.monto)}\n` +
            `🔹 Estado: ${movement.estado}`;

  const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
  window.open(url, "_blank");
}

function AuditPlayerModal({ player, onClose }: { player: PlayerRow; onClose: () => void }) {
  const [selectedMovement, setSelectedMovement] = useState<MovimientoAuditoria | null>(null);
  const [showAllDetailsModal, setShowAllDetailsModal] = useState(false);
  const qc = useQueryClient();

  const [filtroTipo, setFiltroTipo] = useState<string>("todos");
  const [fechaDesde, setFechaDesde] = useState("");
  const [fechaHasta, setFechaHasta] = useState("");
  const [isUpdatingBalance, setIsUpdatingBalance] = useState(false);

  const movsQ = useQuery({
    queryKey: ["audit-player-movements", player.id],
    queryFn: async () => {
      const lista: MovimientoAuditoria[] = [];

      try {
        const { data: movs, error: movsErr } = await supabase
          .from("movimientos")
          .select("*")
          .eq("player_id", player.id)
          .order("created_at", { ascending: true });

        if (!movsErr && movs) {
          movs.forEach((m) => {
            const tipoRaw = String(m.tipo || "movimiento").toLowerCase();
            const descLower = String(m.descripcion || "").toLowerCase();
            const subTipo = String(m.sub_tipo || "").toLowerCase();

            let tipoNormalizado = tipoRaw;
            if (subTipo.includes("remate") || tipoRaw.includes("remate") || descLower.includes("remate") || descLower.includes("cierre")) {
              tipoNormalizado = "remate";
            } else if (tipoRaw === "apuesta" || tipoRaw === "ticket") {
              tipoNormalizado = "ticket";
            } else if (tipoRaw === "deposito" || tipoRaw === "reembolso") {
              tipoNormalizado = "deposito";
            } else if (tipoRaw === "retiro") {
              tipoNormalizado = "retiro";
            }

            const montoCrudo = Number(m.monto || 0);
            const montoAbsoluto = Math.abs(montoCrudo);

            lista.push({
              id: `mov-${m.id}`,
              tipo: tipoNormalizado,
              monto: montoAbsoluto,
              montoReal: montoCrudo,
              descripcion: m.descripcion || `Movimiento de tipo ${m.tipo}`,
              estado: m.estado || "completado",
              created_at: m.created_at,
              detallesExtra: { origen: "movimientos", ...m },
            });
          });
        }
      } catch (e) {
        console.error("Error al cargar movimientos del jugador:", e);
      }

      lista.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return lista;
    },
  });

  const todosMovimientos = movsQ.data ?? [];

  const movimientosFiltrados = useMemo(() => {
    return todosMovimientos.filter((m) => {
      if (filtroTipo !== "todos") {
        if (filtroTipo === "ticket") {
          if (!["ticket", "jugada", "apuesta", "apuesta_win"].includes(m.tipo)) return false;
        } else if (m.tipo !== filtroTipo) {
          return false;
        }
      }

      if (!m.created_at) return true;
      const fechaMov = m.created_at.split("T")[0] ?? "";
      if (fechaDesde && fechaMov < fechaDesde) return false;
      if (fechaHasta && fechaMov > fechaHasta) return false;

      return true;
    });
  }, [todosMovimientos, filtroTipo, fechaDesde, fechaHasta]);

  const rawMovsForRemates = movimientosFiltrados.map(m => m.detallesExtra);
  const rematesCalculados = armarRematesJugador(rawMovsForRemates, player.id, player.display_name || "");

  const totalJugado = movimientosFiltrados
    .filter((m) => ["ticket", "apuesta", "jugada", "apuesta_win"].includes(m.tipo) && m.estado !== "cancelado")
    .reduce((acc, m) => acc + Number(m.monto || 0), 0);

  const totalRematesJugados = rematesCalculados.totalRemates;
  const totalRematesGanados = rematesCalculados.totalPremios;

  const totalDeposito = movimientosFiltrados
    .filter((m) => (m.tipo === "deposito" || m.tipo === "reembolso") && m.estado !== "cancelado")
    .reduce((acc, m) => acc + Number(m.monto || 0), 0);

  const totalRetiro = movimientosFiltrados
    .filter((m) => m.tipo === "retiro" && m.estado !== "cancelado")
    .reduce((acc, m) => acc + Number(m.monto || 0), 0);

  const saldoFiltroNeto = totalDeposito + totalRematesGanados - totalRetiro - totalJugado - totalRematesJugados;
  const saldoActualJugador = (fechaDesde || fechaHasta || filtroTipo !== "todos") ? saldoFiltroNeto : Number(player.balance ?? 0);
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
              `• Total Jugado (Tickets): Bs. ${bs(totalJugado)}\n` +
              `• Remates Jugados: Bs. ${bs(totalRematesJugados)}\n` +
              `• Remates Ganados: Bs. ${bs(totalRematesGanados)}\n` +
              `• Depósitos: Bs. ${bs(totalDeposito)}\n` +
              `• Retiros: Bs. ${bs(totalRetiro)}\n` +
              `• *Saldo (Filtrado/Actual): Bs. ${bs(saldoActualJugador)}*\n\n` +
              `📜 *MOVIMIENTOS:* \n`;

    movimientosFiltrados.slice(0, 15).forEach((m, idx) => {
      const fecha = m.created_at ? new Date(m.created_at).toLocaleDateString() : "";
      msg += `\n${idx + 1}. [${m.tipo.toUpperCase()}] ${fecha}\n` +
             `   🔹 ${m.descripcion}\n` +
             `   💵 Monto: Bs. ${bs(m.monto)} | Estado: ${m.estado}\n`;
    });

    if (movimientosFiltrados.length > 15) {
      msg += `\n_(Mostrando los 15 movimientos más recientes de un total de ${movimientosFiltrados.length})_`;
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

        {/* CONTROLES DE FILTROS */}
        <div className="rounded-xl border border-cyan-500/30 bg-black/70 p-3 space-y-3 shrink-0">
          <div className="space-y-1">
            <Label htmlFor="tipo" className="text-[10px] uppercase font-bold text-cyan-400 tracking-wider block">
              Filtrar por tipo
            </Label>
            <select
              id="tipo"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="h-9 w-full rounded-xl border border-cyan-500/40 bg-black px-3 text-xs text-cyan-300 font-mono focus:border-cyan-500 focus:outline-none"
            >
              <option value="todos">Todos los movimientos</option>
              <option value="deposito">Depósitos</option>
              <option value="retiro">Retiros</option>
              <option value="ticket">Jugadas / Tickets</option>
              <option value="remate">Remates</option>
            </select>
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

          {(filtroTipo !== "todos" || fechaDesde || fechaHasta) && (
            <div className="flex justify-end">
              <button
                onClick={() => { setFiltroTipo("todos"); setFechaDesde(""); setFechaHasta(""); }}
                className="text-[10px] text-rose-400 hover:underline font-bold"
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </div>

        {/* RESUMEN FINANCIERO */}
        <div className="grid grid-cols-6 gap-1 rounded-xl border border-cyan-500/30 bg-black/80 p-2 text-center shrink-0 text-[10px]">
          <div>
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold">Jugado</span>
            <span className="font-mono font-black text-rose-400 text-xs">
              Bs. {bs(totalJugado)}
            </span>
          </div>
          <div className="border-x border-cyan-500/20 px-0.5">
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold">Rem. Jug.</span>
            <span className="font-mono font-black text-amber-400 text-xs">
              Bs. {bs(totalRematesJugados)}
            </span>
          </div>
          <div className="px-0.5">
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold">Rem. Gan.</span>
            <span className="font-mono font-black text-[#00ff66] text-xs">
              Bs. {bs(totalRematesGanados)}
            </span>
          </div>
          <div className="border-x border-cyan-500/20 px-0.5">
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold">Depósito</span>
            <span className="font-mono font-black text-cyan-300 text-xs">
              Bs. {bs(totalDeposito)}
            </span>
          </div>
          <div>
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold">Retiro</span>
            <span className="font-mono font-black text-rose-300 text-xs">
              Bs. {bs(totalRetiro)}
            </span>
          </div>
          <div className="border-l border-cyan-500/20 px-0.5">
            <span className="text-[8px] uppercase tracking-wider text-slate-400 block font-bold flex items-center justify-center gap-0.5">
              Saldo
              <button
                onClick={handleUpdatePlayerBalance}
                disabled={isUpdatingBalance}
                className="text-[#00ff66] hover:text-white bg-[#00ff66]/10 p-0.5 rounded transition-all"
                title="Actualizar saldo del jugador en profiles.balance"
              >
                <Database className={`h-2.5 w-2.5 ${isUpdatingBalance ? "animate-spin" : ""}`} />
              </button>
            </span>
            <span className="font-mono font-black text-white text-xs">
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
          ) : movimientosFiltrados.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">
              No se encontraron movimientos registrados para este jugador en los filtros seleccionados.
            </p>
          ) : (
            movimientosFiltrados.map((m) => {
              const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
              const horaCorta = m.created_at ? new Date(m.created_at).toLocaleTimeString() : "";
              const isDeposito = m.tipo === "deposito" || m.tipo === "reembolso";
              const isRetiro = m.tipo === "retiro";
              const isRemate = m.tipo === "remate";

              return (
                <div
                  key={m.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-cyan-500/20 bg-black/80 p-3 hover:border-cyan-500/50 transition-colors text-xs"
                >
                  <div className="min-w-0 flex items-start gap-3">
                    <div className="mt-0.5">
                      {isDeposito ? (
                        <ArrowDownCircle className="h-5 w-5 text-[#00ff66]" />
                      ) : isRetiro ? (
                        <ArrowUpCircle className="h-5 w-5 text-red-400" />
                      ) : isRemate ? (
                        <Flame className="h-5 w-5 text-amber-400" />
                      ) : (
                        <Ticket className="h-5 w-5 text-cyan-400" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className={`font-bold px-2 py-0.5 rounded text-[10px] border ${isRemate ? "text-amber-300 bg-amber-950/60 border-amber-500/30" : "text-cyan-300 bg-cyan-950/60 border-cyan-500/30"}`}>
                          {m.tipo.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {fechaCorta} {horaCorta && `· ${horaCorta}`}
                        </span>
                      </div>
                      <p className="truncate text-slate-200 font-medium">
                        {m.descripcion}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right">
                      <p className={`font-mono font-bold text-sm ${isRemate ? "text-amber-400" : isDeposito ? "text-[#00ff66]" : isRetiro ? "text-red-400" : "text-cyan-400"}`}>
                        {isDeposito ? "+" : isRetiro || isRemate ? "-" : ""} Bs. {bs(Number(m.monto))}
                      </p>
                      <span className={`text-[10px] uppercase font-bold block ${m.estado === 'ganador' || m.estado === 'won' || m.estado === 'WON' || m.estado === 'completado' || m.estado === 'approved' ? 'text-[#00ff66]' : m.estado === 'perdedor' || m.estado === 'lost' || m.estado === 'LOST' ? 'text-rose-400' : 'text-amber-400'}`}>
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
                      title="Ver detalle de este movimiento"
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

        {/* BOTONES INFERIORES */}
        <div className="border-t border-cyan-500/20 pt-3 flex justify-end gap-2 shrink-0">
          <Button
            variant="outline"
            onClick={() => setShowAllDetailsModal(true)}
            className="border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-500 hover:text-black h-10 font-bold px-4 text-xs shadow-[0_0_15px_rgba(6,182,212,0.2)]"
          >
            <ListOrdered className="h-4 w-4 mr-1.5" /> Ver Todos los Movimientos Detallados
          </Button>
          <Button
            variant="outline"
            onClick={onClose}
            className="border-cyan-500/40 bg-black text-cyan-400 hover:bg-cyan-500/20 h-10 font-bold px-5 text-xs"
          >
            Cerrar Auditoría
          </Button>
        </div>
      </div>

      {selectedMovement && (
        <MovementDetailModal
          movement={selectedMovement}
          playerName={playerName}
          onClose={() => setSelectedMovement(null)}
        />
      )}

      {showAllDetailsModal && (
        <AllMovementsDetailsModal
          movimientos={movimientosFiltrados}
          playerName={playerName}
          onClose={() => setShowAllDetailsModal(false)}
        />
      )}
    </div>
  );
}

function AllMovementsDetailsModal({
  movimientos,
  playerName,
  onClose,
}: {
  movimientos: MovimientoAuditoria[];
  playerName: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-5 font-mono">
      <div className="w-full max-w-3xl rounded-2xl border border-cyan-500/60 bg-[#060a08] p-5 shadow-[0_0_50px_rgba(6,182,212,0.3)] text-slate-100 space-y-4 max-h-[92vh] flex flex-col">

        <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3 shrink-0">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm sm:text-base">
            <FileText className="h-5 w-5 text-cyan-400" />
            <span>Detalle Completo de Todos los Movimientos — {playerName}</span>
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

        <div className="flex-1 overflow-y-auto space-y-3 pr-2">
          {movimientos.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-400">No hay movimientos para mostrar.</p>
          ) : (
            movimientos.map((m, index) => {
              const estadoUpper = String(m.estado || "").toUpperCase();
              const esGanador = estadoUpper === "GANADOR" || estadoUpper === "WON" || estadoUpper === "COBRADO";
              const esPerdedor = estadoUpper === "PERDEDOR" || estadoUpper === "LOST";

              return (
                <div key={m.id} className="rounded-xl border border-cyan-500/30 bg-black/80 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
                    <div className="flex items-center gap-2">
                      <span className="text-cyan-400 font-bold">#{index + 1}</span>
                      <span className="bg-cyan-950/80 text-cyan-300 border border-cyan-500/40 px-2 py-0.5 rounded text-[10px] font-bold uppercase">
                        {m.tipo}
                      </span>
                      <span className="text-slate-400 text-[10px]">
                        {m.created_at ? new Date(m.created_at).toLocaleString() : ""}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-white text-sm">Bs. {bs(m.monto)}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-slate-300">
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase">Descripción:</span>
                      <p className="font-medium text-slate-100">{m.descripcion}</p>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[9px] uppercase">Resultado / Estado:</span>
                      <span className={`font-bold uppercase ${esGanador ? 'text-[#00ff66]' : esPerdedor ? 'text-rose-400' : 'text-amber-400'}`}>
                        {esGanador ? "🏆 GANADOR" : esPerdedor ? "❌ PERDEDOR" : m.estado}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="border-t border-cyan-500/20 pt-3 flex justify-end shrink-0">
          <Button
            onClick={onClose}
            className="bg-cyan-500 hover:bg-cyan-600 text-black font-black uppercase tracking-wider h-10 px-6 shadow-[0_0_15px_rgba(6,182,212,0.3)] transition-all text-xs"
          >
            Cerrar Ventana
          </Button>
        </div>
      </div>
    </div>
  );
}

function MovementDetailModal({
  movement,
  playerName,
  onClose,
}: {
  movement: MovimientoAuditoria;
  playerName: string;
  onClose: () => void;
}) {
  const [detallesApuesta, setDetallesApuesta] = useState<any>(null);
  const [loadingDetalles, setLoadingDetalles] = useState(false);

  useEffect(() => {
    async function fetchTicketOrBetDetails() {
      try {
        setLoadingDetalles(true);
        const extra = movement.detallesExtra;
        if (!extra) return;

        const ticketId = extra.ticket_id || extra.id;
        if (ticketId && (movement.tipo === "ticket" || movement.tipo === "jugada" || movement.tipo === "apuesta")) {
          const { data: ticketData } = await supabase
            .from("tickets")
            .select("*, ticket_items(*)")
            .eq("id", ticketId)
            .maybeSingle();

          if (ticketData) {
            setDetallesApuesta(ticketData);
            return;
          }
        }

        if (movement.tipo === "remate") {
          const remateId = extra.referencia_id || extra.id;
          if (remateId) {
            const { data: remateData } = await supabase
              .from("remates")
              .select("*")
              .eq("id", remateId)
              .maybeSingle();

            if (remateData) {
              setDetallesApuesta(remateData);
              return;
            }
          }
        }

        setDetallesApuesta(extra);
      } catch (err) {
        console.error("Error al cargar detalles de la jugada:", err);
      } finally {
        setLoadingDetalles(false);
      }
    }

    fetchTicketOrBetDetails();
  }, [movement]);

  const estadoUpper = String(movement.estado || "").toUpperCase();
  const esGanador = estadoUpper === "GANADOR" || estadoUpper === "WON" || estadoUpper === "COBRADO";
  const esPerdedor = estadoUpper === "PERDEDOR" || estadoUpper === "LOST";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 backdrop-blur-md p-3 sm:p-5 font-mono">
      <div className="w-full max-w-lg rounded-2xl border border-emerald-500/50 bg-[#060a08] p-5 shadow-[0_0_40px_rgba(16,185,129,0.2)] text-slate-100 space-y-4 max-h-[90vh] overflow-y-auto">

        <div className="flex items-center justify-between border-b border-emerald-500/30 pb-3">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm sm:text-base">
            <FileText className="h-5 w-5 text-emerald-400" />
            <span>Detalle de Transacción / Caballo Jugado</span>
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

        <div className="space-y-3 text-xs">
          <div className="rounded-xl border border-emerald-500/30 bg-black/60 p-3.5 space-y-2.5">
            <div className="grid grid-cols-2 gap-2 border-b border-emerald-500/20 pb-2">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Tipo de Operación:</span>
                <span className="font-bold text-emerald-400 text-sm">{movement.tipo.toUpperCase()}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Monto Total:</span>
                <span className="font-bold text-white text-sm">Bs. {bs(Number(movement.monto))}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Jugador:</span>
                <span className="font-bold text-slate-200">{playerName}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase">Estatus Resultado:</span>
                <span className={`font-bold uppercase ${esGanador ? 'text-[#00ff66]' : esPerdedor ? 'text-rose-400' : 'text-amber-400'}`}>
                  {esGanador ? "🏆 GANADOR" : esPerdedor ? "❌ PERDEDOR" : movement.estado}
                </span>
              </div>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Fecha y Hora:</span>
              <span className="font-mono text-slate-300">{movement.created_at ? new Date(movement.created_at).toLocaleString() : ""}</span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px] uppercase">Descripción:</span>
              <p className="text-slate-200 bg-black p-2 rounded border border-emerald-500/20 mt-1 font-sans font-semibold">
                {movement.descripcion}
              </p>
            </div>

            <div className="border-t border-emerald-500/20 pt-2.5 mt-2">
              <span className="text-emerald-400 block text-[11px] uppercase font-bold mb-1.5 flex items-center gap-1">
                🐎 Caballo y Datos de la Operación:
              </span>

              {loadingDetalles ? (
                <p className="text-slate-400 italic text-[11px]">Cargando información del ejemplar...</p>
              ) : detallesApuesta ? (
                <div className="bg-black/80 rounded-lg p-3 border border-emerald-500/30 space-y-2 font-mono text-[11px]">
                  {detallesApuesta.ticket_items && detallesApuesta.ticket_items.length > 0 ? (
                    detallesApuesta.ticket_items.map((item: any, idx: number) => (
                      <div key={idx} className="border-b border-emerald-500/10 pb-1.5 last:border-0 last:pb-0">
                        <p className="text-[#00ff66] font-bold text-sm">
                          Ejemplar / Caballo: #{item.numero_caballo || item.caballo_numero || "?"} {item.nombre_caballo || item.caballo_nombre || ""}
                        </p>
                        <p className="text-slate-300">
                          Carrera: {item.carrera || "?"} {item.hipodromo ? `· Hipódromo: ${item.hipodromo}` : ""}
                        </p>
                      </div>
                    ))
                  ) : detallesApuesta.caballo_nombre || detallesApuesta.nombre_caballo || detallesApuesta.ejemplar ? (
                    <div className="space-y-1">
                      <p className="text-[#00ff66] font-bold text-sm">
                        Ejemplar / Caballo: #{detallesApuesta.numero || detallesApuesta.caballo_id || "?"} {detallesApuesta.caballo_nombre || detallesApuesta.nombre_caballo || detallesApuesta.ejemplar}
                      </p>
                      <p className="text-slate-300">
                        Carrera: {detallesApuesta.carrera || "?"} {detallesApuesta.hipodromo ? `· Hipódromo: ${detallesApuesta.hipodromo}` : ""}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1 text-slate-300">
                      <p className="text-amber-400 font-bold uppercase">
                        Operación: {movement.tipo}
                      </p>
                      <p className="text-slate-300">
                        {movement.descripcion}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-slate-400 italic text-[11px]">No hay detalles adicionales de ejemplares para este registro.</p>
              )}
            </div>
          </div>

          <Button
            onClick={() => shareMovementWhatsApp(movement)}
            className="w-full bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(37,211,102,0.3)] flex items-center justify-center gap-2 text-xs transition-all"
          >
            <MessageCircle className="h-4 w-4 fill-black" /> Enviar por WhatsApp al Jugador
          </Button>
        </div>

        <div className="border-t border-emerald-500/20 pt-3 flex justify-end">
          <Button
            onClick={onClose}
            className="bg-emerald-500 hover:bg-emerald-600 text-black font-black uppercase tracking-wider h-10 px-5 shadow-[0_0_15px_rgba(16,185,129,0.3)] transition-all text-xs"
          >
            Cerrar Detalle
          </Button>
        </div>
      </div>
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
