// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { toast } from "sonner";
import {
  X,
  KeyRound,
  ShieldAlert,
  UserCheck,
  UserPlus,
  MessageSquareWarning,
  MessageCircle,
  Save,
  RefreshCw,
  Phone,
  CheckCircle2,
  Clock,
  Ticket,
  User,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Usuarios y roles — Tabla Fija" },
      {
        name: "description",
        content: "Panel del administrador: agrega banqueros, fija límites, asigna jugadores y gestiona claves.",
      },
      { property: "og:title", content: "Usuarios y roles — Tabla Fija" },
      { property: "og:description", content: "Agrega banqueros, fija límites y gestiona claves." },
    ],
  }),
  component: () => (
    <RoleGate allow={["admin"]}>
      <AdminPage />
    </RoleGate>
  ),
});

type Row = {
  id: string;
  email: string | null;
  display_name: string | null;
  invite_code: string | null;
  banquero_id: string | null;
  admin_id?: string | null;
  max_tablas: number | null;
  tabla?: number | boolean | null;
  roles?: string[];
};

type ReclamoItem = {
  id: string;
  player_id: string;
  player_name?: string | null;
  player_email?: string | null;
  categoria?: string | null;
  referencia_ticket?: string | null;
  asunto: string;
  mensaje: string;
  estado: string;
  respuesta_admin?: string | null;
  respondido_at?: string | null;
  created_at: string;
  player_phone?: string | null;
};

function normalizarFlag(val: unknown): number {
  if (val === 1 || val === true || String(val).trim() === "1") return 1;
  const num = Number(val);
  return !Number.isNaN(num) && num === 1 ? 1 : 0;
}

function limpiarTelefonoWhatsApp(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  let digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = "58" + digits.slice(1);
  } else if (digits.length === 10 && /^4\d{9}$/.test(digits)) {
    digits = "58" + digits;
  }
  return digits;
}

function tieneTablaActiva(val: Row["tabla"]): boolean {
  return val === 1 || val === true || String(val) === "1";
}

function AdminPage() {
  const qc = useQueryClient();
  const [limites, setLimites] = useState<Record<string, string>>({});
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [assigning, setAssigning] = useState<string | null>(null);
  const [showAddBanqueroModal, setShowAddBanqueroModal] = useState(false);

  // Estados para ver y responder reclamos de jugadores desde el panel admin
  const [reclamosOpen, setReclamosOpen] = useState(false);
  const [filtroReclamo, setFiltroReclamo] = useState<string>("todos");
  const [borradoresReclamos, setBorradoresReclamos] = useState<
    Record<string, { respuesta: string; estado: string; telefono: string }>
  >({});

  const usersQ = useQuery({
    queryKey: ["admin-users-network"],
    queryFn: async () => {
      const { data: authResp } = await supabase.auth.getUser();
      const loggedAdminId = String(authResp?.user?.id ?? "").trim();

      const { data: profiles, error } = await supabase
        .from("profiles")
        .select("id, email, display_name, invite_code, banquero_id, admin_id, max_tablas, tabla")
        .order("created_at", { ascending: false });

      if (error) throw error;

      const { data: roles, error: rErr } = await supabase.from("user_roles").select("user_id, role");
      if (rErr) throw rErr;

      const byUser = new Map<string, string[]>();
      for (const r of roles ?? []) {
        const cleanUserId = String(r.user_id ?? "").trim();
        const cleanRole = String(r.role ?? "").trim().toLowerCase();
        if (cleanUserId && cleanRole) {
          byUser.set(cleanUserId, [...(byUser.get(cleanUserId) ?? []), cleanRole]);
        }
      }

      const mapped = (profiles as Row[]).map((p) => {
        const cleanId = String(p.id ?? "").trim();
        return {
          ...p,
          roles: byUser.get(cleanId) ?? [],
        };
      });

      return {
        loggedAdminId,
        rows: mapped,
      };
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const reclamosQ = useQuery({
    queryKey: ["admin-reclamos-list"],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reclamos_jugadores")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error cargando reclamos:", error);
        return [] as ReclamoItem[];
      }

      const rows = (data ?? []) as ReclamoItem[];
      const playerIds = Array.from(new Set(rows.map((r) => r.player_id).filter(Boolean)));
      const perfilesMap = new Map<string, { nombre?: string; email?: string; telefono?: string }>();

      if (playerIds.length > 0) {
        const { data: profData } = await supabase
          .from("profiles")
          .select("*")
          .in("id", playerIds);

        (profData ?? []).forEach((p: any) => {
          perfilesMap.set(p.id, {
            nombre: p.display_name || p.full_name || p.nombre || p.email,
            email: p.email,
            telefono: p.phone || p.telefono || p.whatsapp || p.celular || "",
          });
        });
      }

      return rows.map((r) => {
        const prof = perfilesMap.get(r.player_id);
        return {
          ...r,
          player_name: r.player_name || prof?.nombre || "Jugador",
          player_email: r.player_email || prof?.email || "",
          player_phone: prof?.telefono || "",
        };
      });
    },
  });

  const reclamosLista = reclamosQ.data ?? [];
  const pendientesCount = useMemo(
    () => reclamosLista.filter((r) => String(r.estado || "").toLowerCase() === "pendiente").length,
    [reclamosLista]
  );

  const reclamosFiltrados = useMemo(() => {
    if (filtroReclamo === "todos") return reclamosLista;
    return reclamosLista.filter((r) => String(r.estado || "pendiente").toLowerCase() === filtroReclamo);
  }, [reclamosLista, filtroReclamo]);

  function getBorradorReclamo(item: ReclamoItem) {
    if (borradoresReclamos[item.id]) return borradoresReclamos[item.id];
    return {
      respuesta: item.respuesta_admin ?? "",
      estado: item.estado || "pendiente",
      telefono: item.player_phone ?? "",
    };
  }

  function setBorradorCampo(
    id: string,
    item: ReclamoItem,
    patch: Partial<{ respuesta: string; estado: string; telefono: string }>
  ) {
    const actual = getBorradorReclamo(item);
    setBorradoresReclamos((prev) => ({
      ...prev,
      [id]: { ...actual, ...patch },
    }));
  }

  const responderReclamoMutation = useMutation({
    mutationFn: async ({
      item,
      respuesta,
      estado,
    }: {
      item: ReclamoItem;
      respuesta: string;
      estado: string;
    }) => {
      if (!respuesta.trim()) {
        throw new Error("Escribe una respuesta antes de guardar.");
      }
      const { data: authData } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("reclamos_jugadores")
        .update({
          respuesta_admin: respuesta.trim(),
          estado,
          respondido_por: authData?.user?.id || null,
          respondido_at: new Date().toISOString(),
        })
        .eq("id", item.id);

      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Respuesta guardada en el reclamo.");
      await qc.invalidateQueries({ queryKey: ["admin-reclamos-list"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Error al guardar respuesta.");
    },
  });

  function enviarReclamoWhatsApp(item: ReclamoItem) {
    const draft = getBorradorReclamo(item);
    const texto = (draft.respuesta || item.respuesta_admin || "").trim();
    if (!texto) {
      toast.error("Escribe o guarda una respuesta antes de enviarla por WhatsApp.");
      return;
    }

    const msg =
      `*RESPUESTA A RECLAMO #${item.id.slice(0, 8).toUpperCase()}*\n` +
      `Jugador: ${item.player_name || "Jugador"}\n` +
      `Asunto: ${item.asunto}\n` +
      (item.referencia_ticket ? `Referencia: ${item.referencia_ticket}\n` : "") +
      `Estado: *${String(draft.estado || item.estado || "resuelto").toUpperCase()}*\n` +
      `----------------------------------\n` +
      `${texto}\n` +
      `----------------------------------\n` +
      `Tabla Fija Solutorres`;

    const phone = limpiarTelefonoWhatsApp(draft.telefono);
    const url = phone
      ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;

    window.open(url, "_blank");
  }

  const loggedAdminId = usersQ.data?.loggedAdminId ?? "";
  const rawUsers = usersQ.data?.rows ?? [];

  // Banqueros relacionados al admin que se logueó (admin_id === loggedAdminId)
  const banquerosRelacionados = useMemo(() => {
    return rawUsers.filter((u) => {
      const esBanquero = u.roles?.some((r) => r.includes("banquero"));
      const perteneceAlAdmin =
        loggedAdminId && String(u.admin_id ?? "").trim() === loggedAdminId;
      return Boolean(esBanquero && perteneceAlAdmin);
    });
  }, [rawUsers, loggedAdminId]);

  const banqueroRelacionadoIds = useMemo(
    () => new Set(banquerosRelacionados.map((b) => String(b.id ?? "").trim())),
    [banquerosRelacionados]
  );

  // En la lista solo aparecen los banqueros relacionados al admin logueado (y jugadores asignados a esos banqueros)
  const users = useMemo(() => {
    return rawUsers.filter((u) => {
      const isSuperRole = u.roles?.includes("admin") || u.roles?.includes("superadmin");
      const isSuperEmail =
        u.email?.toLowerCase().includes("superadmin") ||
        u.email?.toLowerCase() === "superadmin@gmail.com";
      if (isSuperRole || isSuperEmail) return false;

      const isBanquero = u.roles?.some((r) => r.includes("banquero")) || false;
      if (isBanquero) {
        return banqueroRelacionadoIds.has(String(u.id ?? "").trim());
      }

      // Jugadores cuyo banquero_id pertenece a un banquero relacionado al admin logueado
      return Boolean(u.banquero_id && banqueroRelacionadoIds.has(String(u.banquero_id).trim()));
    });
  }, [rawUsers, banqueroRelacionadoIds]);

  const banquerosDisponibles = banquerosRelacionados;

  async function handleAssignBanquero(jugadorId: string, banqueroId: string) {
    setAssigning(jugadorId);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ banquero_id: banqueroId || null })
        .eq("id", jugadorId);

      if (error) throw error;

      toast.success("Banquero asignado al jugador correctamente.");
      await qc.invalidateQueries({ queryKey: ["admin-users-network"] });
      await qc.refetchQueries({ queryKey: ["admin-users-network"] });
    } catch (err: any) {
      toast.error(err.message || "Error al asociar banquero.");
    } finally {
      setAssigning(null);
    }
  }

  async function toggleBanquero(userId: string, enable: boolean) {
    const { error } = await supabase.rpc("admin_set_banquero", {
      _user_id: String(userId).trim(),
      _enable: enable,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    if (enable && loggedAdminId) {
      await supabase
        .from("profiles")
        .update({ admin_id: loggedAdminId })
        .eq("id", String(userId).trim());
    }

    toast.success(enable ? "Ahora es banquero" : "Rol de banquero retirado");

    await qc.invalidateQueries({ queryKey: ["admin-users-network"] });
    await qc.refetchQueries({ queryKey: ["admin-users-network"] });
  }

  async function actualizarLimite(userId: string, currentMax: number | null) {
    const valStr = limites[userId] !== undefined ? limites[userId] : String(currentMax ?? 10);
    const parsed = Number.parseInt(valStr, 10);

    if (Number.isNaN(parsed) || parsed < 0) {
      toast.error("Por favor ingrese un número válido de tablas");
      return;
    }

    const { error } = await supabase.rpc("admin_set_max_tablas", {
      _user_id: String(userId).trim(),
      _max_tablas: parsed,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Límite de tablas actualizado exitosamente");
    await qc.invalidateQueries({ queryKey: ["admin-users-network"] });
    await qc.refetchQueries({ queryKey: ["admin-users-network"] });
  }

  async function actualizarClave(email: string | null) {
    if (!email) {
      toast.error("Este usuario no tiene correo asociado");
      return;
    }
    const nuevaClave = passwords[email] || "87186233";

    if (nuevaClave.length < 6) {
      toast.error("La clave debe tener al menos 6 caracteres");
      return;
    }

    const { error } = await supabase.rpc("admin_update_user_password", {
      target_email: email.trim().toLowerCase(),
      new_password: nuevaClave,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`¡Clave actualizada a "${nuevaClave}" para ${email}!`);
    setPasswords((prev) => ({ ...prev, [email]: "" }));
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 relative">
      <div className="mx-auto w-full max-w-xl space-y-5 pt-4">
        {/* Componente estándar de navegación superior */}
        <AppNav title="Administración" subtitle="Administrador" />

        {/* BARRA SUPERIOR CON AGREGAR BANQUERO Y RECLAMOS */}
        <div className="mb-4 flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => setShowAddBanqueroModal(true)}
            className="h-10 px-5 rounded-full font-black text-sm bg-[#00ff66] text-black hover:bg-[#00e65c] flex items-center gap-1.5 shadow-[0_0_15px_rgba(0,255,102,0.4)] transition-all cursor-pointer"
          >
            <UserPlus className="h-4 w-4 text-black stroke-[2.5]" />
            <span>Agregar banquero</span>
          </button>

          <button
            type="button"
            onClick={() => setReclamosOpen((prev) => !prev)}
            className="h-10 px-5 rounded-full font-black text-sm bg-amber-300 text-black hover:bg-yellow-200 flex items-center gap-1.5 shadow-[0_0_18px_rgba(251,191,36,0.55)] transition-all cursor-pointer"
          >
            <MessageSquareWarning className="h-4 w-4 text-black stroke-[2.5]" />
            <span>Reclamos ({pendientesCount})</span>
          </button>
        </div>

        {/* PANEL DESPLEGABLE DE RECLAMOS PARA RESPONDER Y ENVIAR POR WHATSAPP */}
        {reclamosOpen && (
          <section className="rounded-2xl border-2 border-amber-400 bg-[#060a08] p-4 sm:p-5 space-y-4 shadow-[0_0_25px_rgba(251,191,36,0.2)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-black text-amber-400 uppercase flex items-center gap-2">
                  <MessageSquareWarning className="h-5 w-5" />
                  Reclamos de Jugadores ({reclamosFiltrados.length})
                </h2>
                <p className="text-[11px] text-slate-400">
                  Responde al jugador, guarda el estado y envíale la respuesta por WhatsApp.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => reclamosQ.refetch()}
                  className="h-8 px-2.5 text-[11px] font-bold border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/20"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${reclamosQ.isFetching ? "animate-spin" : ""}`} />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  onClick={() => setReclamosOpen(false)}
                  className="h-8 w-8 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "todos", label: `Todos (${reclamosLista.length})` },
                { key: "pendiente", label: `Pendientes (${pendientesCount})` },
                { key: "en_revision", label: "En Revisión" },
                { key: "resuelto", label: "Resueltos" },
                { key: "rechazado", label: "Cerrados" },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFiltroReclamo(f.key)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase border transition-all cursor-pointer ${
                    filtroReclamo === f.key
                      ? "bg-amber-400 text-black border-amber-300"
                      : "bg-black text-slate-300 border-zinc-800 hover:border-amber-500/50"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {reclamosQ.isLoading ? (
              <p className="py-6 text-center text-xs text-amber-400 animate-pulse">
                Cargando reclamos...
              </p>
            ) : reclamosFiltrados.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400 bg-black/50 rounded-xl border border-zinc-800">
                No hay reclamos en este filtro.
              </p>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {reclamosFiltrados.map((item) => {
                  const draft = getBorradorReclamo(item);
                  const guardando =
                    responderReclamoMutation.isPending &&
                    responderReclamoMutation.variables?.item?.id === item.id;
                  const estLower = String(item.estado || "pendiente").toLowerCase();

                  return (
                    <div
                      key={item.id}
                      className="rounded-xl border border-zinc-800 bg-black/80 p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="font-black text-cyan-300 inline-flex items-center gap-1">
                              <User className="h-3 w-3" /> {item.player_name}
                            </span>
                            {item.player_email && (
                              <span className="text-slate-400">({item.player_email})</span>
                            )}
                            <span className="text-zinc-600">•</span>
                            <span className="text-slate-400">
                              {item.created_at ? new Date(item.created_at).toLocaleString("es-VE") : ""}
                            </span>
                          </div>
                          <h3 className="text-sm font-black text-white mt-0.5">{item.asunto}</h3>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                            estLower === "resuelto"
                              ? "bg-[#00ff66]/15 text-[#00ff66] border-[#00ff66]/50"
                              : estLower === "en_revision"
                              ? "bg-cyan-500/15 text-cyan-300 border-cyan-400/50"
                              : estLower === "rechazado"
                              ? "bg-rose-500/15 text-rose-400 border-rose-500/50"
                              : "bg-amber-500/20 text-amber-300 border-amber-400/50"
                          }`}
                        >
                          {estLower === "resuelto" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {item.estado || "pendiente"}
                        </span>
                      </div>

                      {item.referencia_ticket && (
                        <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[11px] font-bold text-amber-300">
                          <Ticket className="h-3 w-3" /> Ref: {item.referencia_ticket}
                        </div>
                      )}

                      <p className="text-xs text-slate-200 bg-zinc-950 p-2.5 rounded-lg border border-zinc-900 whitespace-pre-line">
                        {item.mensaje}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[10px] font-black uppercase text-amber-400">
                            Estado:
                          </Label>
                          <select
                            value={draft.estado}
                            onChange={(e) =>
                              setBorradorCampo(item.id, item, { estado: e.target.value })
                            }
                            className="w-full h-9 rounded-lg bg-[#060a08] border border-zinc-700 px-2 text-xs font-bold text-white"
                          >
                            <option value="pendiente">Pendiente</option>
                            <option value="en_revision">En Revisión</option>
                            <option value="resuelto">Resuelto</option>
                            <option value="rechazado">Cerrado / No Procede</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[10px] font-black uppercase text-amber-400 flex items-center gap-1">
                            <Phone className="h-3 w-3" /> WhatsApp Jugador:
                          </Label>
                          <Input
                            type="text"
                            value={draft.telefono}
                            onChange={(e) =>
                              setBorradorCampo(item.id, item, { telefono: e.target.value })
                            }
                            placeholder="Ej: 04141234567"
                            className="h-9 bg-[#060a08] border-zinc-700 text-white text-xs font-bold"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[10px] font-black uppercase text-amber-400">
                          Respuesta para el jugador:
                        </Label>
                        <textarea
                          rows={2}
                          value={draft.respuesta}
                          onChange={(e) =>
                            setBorradorCampo(item.id, item, { respuesta: e.target.value })
                          }
                          placeholder="Escribe la respuesta al reclamo..."
                          className="w-full rounded-lg bg-[#060a08] border border-zinc-700 p-2 text-xs font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#00ff66]"
                        />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <Button
                          type="button"
                          disabled={guardando}
                          onClick={() =>
                            responderReclamoMutation.mutate({
                              item,
                              respuesta: draft.respuesta,
                              estado: draft.estado,
                            })
                          }
                          className="flex-1 h-9 rounded-lg bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs uppercase flex items-center justify-center gap-1.5"
                        >
                          <Save className="h-3.5 w-3.5" />
                          <span>{guardando ? "Guardando..." : "Guardar Respuesta"}</span>
                        </Button>

                        <Button
                          type="button"
                          onClick={() => enviarReclamoWhatsApp(item)}
                          className="flex-1 h-9 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs uppercase flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span>Enviar por WhatsApp</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-[#00ff66] flex items-center gap-2">
              <ShieldAlert className="h-5 w-5" /> Gestión de Red de Usuarios ({users.length})
            </h2>
            <Button
              type="button"
              size="sm"
              onClick={() => setShowAddBanqueroModal(true)}
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider bg-[#00ff66] hover:bg-[#00e65c] text-black shadow-[0_0_10px_rgba(0,255,102,0.25)] transition-all"
            >
              <UserPlus className="h-3.5 w-3.5 mr-1.5" />
              Agregar banquero
            </Button>
          </div>

          <ul className="mt-4 divide-y divide-[#00ff66]/20 overflow-hidden rounded-xl border border-[#00ff66]/30 bg-black/60">
            {users.map((u) => {
              const isBanquero = u.roles?.some((r) => r.includes("banquero")) || false;
              const isJugador = !isBanquero;
              const puedeFijarLimiteTabla = isBanquero && tieneTablaActiva(u.tabla);

              const currentVal = limites[u.id] !== undefined ? limites[u.id] : String(u.max_tablas ?? 10);
              const userPassInput = u.email ? (passwords[u.email] !== undefined ? passwords[u.email] : "") : "";

              return (
                <li key={u.id} className="px-4 py-4 space-y-3 hover:bg-[#00ff66]/5 transition-colors">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-100 text-sm">{u.display_name ?? "Sin nombre"}</p>
                      <p className="truncate text-xs text-slate-400 font-mono">{u.email}</p>
                      <p className="mt-1 text-[10px] uppercase font-bold tracking-wider text-[#00ff66]">
                        {isBanquero ? "Banquero" : "Jugador"}
                        {u.invite_code ? ` · Código: ${u.invite_code}` : ""}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={isBanquero ? "outline" : "default"}
                      className={`h-9 px-4 text-xs font-bold uppercase tracking-wider transition-all ${
                        isBanquero
                          ? "bg-red-950/60 border-red-500/50 text-red-400 hover:bg-red-600 hover:text-white shadow-[0_0_10px_rgba(239,68,68,0.2)]"
                          : "bg-[#00ff66] text-black hover:bg-[#00e65c] shadow-[0_0_10px_rgba(0,255,102,0.3)]"
                      }`}
                      onClick={() => toggleBanquero(u.id, !isBanquero)}
                    >
                      {isBanquero ? "Quitar Banquero" : "Hacer Banquero"}
                    </Button>
                  </div>

                  {isJugador && (
                    <div className="pt-2 border-t border-[#00ff66]/15 space-y-1.5">
                      <Label htmlFor={`assoc-${u.id}`} className="text-[11px] uppercase font-bold text-slate-300 flex items-center gap-1">
                        <UserCheck className="h-3.5 w-3.5 text-[#00ff66]" /> Banquero Asignado:
                      </Label>
                      <select
                        id={`assoc-${u.id}`}
                        value={u.banquero_id || ""}
                        disabled={assigning === u.id}
                        onChange={(e) => handleAssignBanquero(u.id, e.target.value)}
                        className="w-full h-9 bg-black border border-[#00ff66]/40 text-[#00ff66] font-mono text-xs rounded-lg px-2 focus:border-[#00ff66] focus:outline-none"
                      >
                        <option value="">-- Sin Banquero Asignado --</option>
                        {banquerosDisponibles.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.display_name || b.email} ({b.email})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {puedeFijarLimiteTabla && (
                    <div className="flex items-end gap-2 pt-2 border-t border-[#00ff66]/15">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor={`limite-${u.id}`} className="text-[11px] uppercase font-bold text-slate-300">
                          Límite de tablas permitidas
                        </Label>
                        <Input
                          id={`limite-${u.id}`}
                          type="number"
                          min="0"
                          className="h-9 bg-black border-[#00ff66]/40 text-white font-mono text-sm focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
                          value={currentVal}
                          onChange={(e) =>
                            setLimites((prev) => ({ ...prev, [u.id]: e.target.value }))
                          }
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        className="h-9 px-3 text-xs font-bold uppercase tracking-wider bg-[#00ff66]/20 text-[#00ff66] border border-[#00ff66]/50 hover:bg-[#00ff66] hover:text-black transition-all"
                        onClick={() => actualizarLimite(u.id, u.max_tablas)}
                      >
                        Fijar límite
                      </Button>
                    </div>
                  )}

                  {isBanquero && u.email && (
                    <div className="flex items-end gap-2 pt-2 border-t border-[#00ff66]/15 bg-black/40 p-3 rounded-lg">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor={`pass-${u.id}`} className="text-[11px] uppercase font-bold text-slate-300 flex items-center gap-1.5">
                          <KeyRound className="h-3 w-3 text-[#00ff66]" /> Nueva clave (vacío = 87186233)
                        </Label>
                        <Input
                          id={`pass-${u.id}`}
                          type="text"
                          className="h-9 bg-black border-[#00ff66]/40 text-white font-mono text-sm focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
                          placeholder="87186233"
                          value={userPassInput}
                          onChange={(e) =>
                            setPasswords((prev) => ({ ...prev, [u.email!]: e.target.value }))
                          }
                        />
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/50 bg-black/60 text-[#00ff66] hover:bg-[#00ff66] hover:text-black transition-all shadow-[0_0_8px_rgba(0,255,102,0.15)]"
                        onClick={() => actualizarClave(u.email)}
                      >
                        Cambiar clave
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {showAddBanqueroModal && loggedAdminId && (
        <AddBanqueroModal
          adminId={loggedAdminId}
          onClose={() => setShowAddBanqueroModal(false)}
          onCreated={async () => {
            setShowAddBanqueroModal(false);
            await qc.invalidateQueries({ queryKey: ["admin-users-network"] });
            await qc.refetchQueries({ queryKey: ["admin-users-network"] });
          }}
        />
      )}
    </main>
  );
}

function AddBanqueroModal({
  adminId,
  onClose,
  onCreated,
}: {
  adminId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const qc = useQueryClient();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saldoInicial, setSaldoInicial] = useState("0");
  const [alimentarMovimientos, setAlimentarMovimientos] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  const restaurarSesionAdmin = async (adminSession: any) => {
    if (!adminSession?.access_token || !adminSession?.refresh_token) return;
    const { data: currentAuth } = await supabase.auth.getSession();
    if (currentAuth?.session?.user?.id !== adminId) {
      await supabase.auth.setSession({
        access_token: adminSession.access_token,
        refresh_token: adminSession.refresh_token,
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || password.length < 6) {
      toast.error("Ingresa un correo válido y una clave de al menos 6 caracteres.");
      return;
    }

    const { data: currentSessionData } = await supabase.auth.getSession();
    const adminSession = currentSessionData?.session;

    try {
      setIsSaving(true);
      const montoSaldo = Number(saldoInicial);
      const balanceVal = Number.isNaN(montoSaldo) ? 0 : montoSaldo;

      const { data: adminProfileData } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta")
        .eq("id", adminId)
        .maybeSingle();

      const adminModalFlags = {
        win: normalizarFlag(adminProfileData?.win),
        tabla: normalizarFlag(adminProfileData?.tabla),
        remate: normalizarFlag(adminProfileData?.remate),
        dupleta: normalizarFlag(adminProfileData?.dupleta),
      };

      const { data: authData, error: authErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            display_name: displayName.trim() || null,
            ...adminModalFlags,
          },
        },
      });

      await restaurarSesionAdmin(adminSession);

      if (authErr) throw authErr;

      const createdUserId = authData?.user?.id;
      if (createdUserId) {
        const { error: rpcErr } = await supabase.rpc("admin_set_banquero", {
          _user_id: String(createdUserId).trim(),
          _enable: true,
        });

        if (rpcErr) throw rpcErr;

        const { error: profErr } = await supabase
          .from("profiles")
          .update({
            admin_id: adminId,
            display_name: displayName.trim() || email.trim(),
            balance: balanceVal,
            win: adminModalFlags.win,
            tabla: adminModalFlags.tabla,
            remate: adminModalFlags.remate,
            dupleta: adminModalFlags.dupleta,
          })
          .eq("id", createdUserId);

        if (profErr) throw profErr;

        if (alimentarMovimientos && balanceVal > 0) {
          const { error: movErr } = await supabase.from("movimientos").insert({
            player_id: createdUserId,
            banquero_id: createdUserId,
            tipo: "deposito",
            sub_tipo: "deposito",
            monto: Math.abs(balanceVal),
            descripcion: `Saldo inicial registrado por administrador (${displayName.trim() || email.trim()})`,
            estado: "approved",
            created_at: new Date().toISOString(),
          });

          if (movErr) {
            console.warn("Aviso al alimentar movimiento de saldo inicial:", movErr.message);
          } else {
            qc.invalidateQueries({ queryKey: ["audit-player-movements", createdUserId] });
            qc.invalidateQueries({ queryKey: ["depositos-saldo-aprobado", createdUserId] });
          }
        }
      }

      await restaurarSesionAdmin(adminSession);
      toast.success("Banquero agregado y asociado a tu administración con éxito.");
      onCreated();
    } catch (err: any) {
      await restaurarSesionAdmin(adminSession);
      toast.error(err?.message || "No se pudo agregar el banquero.");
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
            <span>Agregar Banquero</span>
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
              placeholder="Nombre del banquero"
              className="h-10 bg-black border-[#00ff66]/40 text-white font-bold text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[10px] uppercase text-slate-400 font-bold">Correo</Label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="banquero@correo.com"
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
              type="number"
              step="0.01"
              value={saldoInicial}
              onChange={(e) => setSaldoInicial(e.target.value)}
              className="h-10 bg-black border-[#00ff66]/50 text-[#00ff66] font-bold text-sm text-center"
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
              <span>Alimentar movimientos (registrar saldo inicial)</span>
            </label>
          </div>

          <div className="flex gap-2 pt-2">
            <Button
              type="submit"
              disabled={isSaving}
              className="flex-1 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider h-10 shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-all"
            >
              <Save className="w-4 h-4 mr-1.5" />
              {isSaving ? "GUARDANDO..." : "AGREGAR BANQUERO"}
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
```[cite: 12]

### Verificación rápida
1. Abre la consola del navegador o revisa la tabla `profiles` tras crear el banquero[cite: 12].
2. Confirma que la fila del nuevo banquero tenga `win`, `tabla`, `remate` y `dupleta` iguales a los del administrador y que `supabase.auth.getUser()` siga devolviendo el `id` del administrador[cite: 12].
