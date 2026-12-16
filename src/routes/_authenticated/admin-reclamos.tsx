/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ShieldCheck,
  RefreshCw,
  MessageCircle,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  ArrowLeft,
  Ticket,
  User,
  Phone,
  Save,
  Filter,
  Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export interface ReclamoAdminRow {
  id: string;
  player_id: string;
  player_name?: string;
  player_email?: string;
  categoria: string;
  referencia_ticket?: string | null;
  asunto: string;
  mensaje: string;
  estado: "pendiente" | "en_revision" | "resuelto" | "rechazado" | string;
  respuesta_admin?: string | null;
  respondido_por?: string | null;
  respondido_at?: string | null;
  created_at: string;
  player_phone?: string | null;
}

export const Route = createFileRoute("/_authenticated/admin-reclamos")({
  head: () => ({
    meta: [
      { title: "Gestión de Reclamos (Admin) — Tabla Fija" },
      { name: "description", content: "Panel administrativo para revisar, responder reclamos y enviar por WhatsApp." },
    ],
  }),
  component: AdminReclamosPage,
});

const CATEGORIAS_LABELS: Record<string, string> = {
  pago_ticket: "💰 Pago de Ticket / Premio",
  deposito_retiro: "🏦 Depósito o Retiro",
  tabla_fija: "🟢 Jugada Tabla Fija",
  remate: "🔥 Remate Hípico",
  win_place: "📺 Win / Place / Show",
  otro: "📋 Otra Queja / Sugerencia",
};

function limpiarTelefonoWhatsApp(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  let digits = String(rawPhone).replace(/\D/g, "");
  if (!digits) return "";
  // Si empieza con 0412, 0414, 0424, 0416, 0426 (11 dígitos en Venezuela), antepone 58
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = "58" + digits.slice(1);
  } else if (digits.length === 10 && /^4\d{9}$/.test(digits)) {
    digits = "58" + digits;
  }
  return digits;
}

function AdminReclamosPage() {
  const { data: session, isLoading: sessionLoading } = useSession();
  const qc = useQueryClient();

  const rawRole =
    session?.role ||
    session?.profile?.role ||
    (Array.isArray(session?.roles) ? session.roles[0] : "jugador");
  const role = String(rawRole).toLowerCase();
  const isSuperAdmin = role === "superadmin";
  const isAdminOnly = role === "admin";
  const isAdminOrSuper = role === "admin" || role === "superadmin";
  const isBanquero = role === "banquero";
  const tieneAcceso = isAdminOrSuper || isBanquero;

  const adminUserId = session?.userId || session?.profile?.id;

  // Consultar campos win, tabla, remate, dupleta del perfil logueado
  const perfilFlagsQ = useQuery({
    queryKey: ["admin-profile-modalidades", adminUserId],
    enabled: !!adminUserId && tieneAcceso,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta")
        .eq("id", adminUserId)
        .maybeSingle();

      if (error) {
        console.warn("Error leyendo modalidades de profiles:", error);
        return { win: 1, tabla: 1, remate: 1, dupleta: 1 };
      }

      return {
        win: Number(data?.win ?? 1),
        tabla: Number(data?.tabla ?? 1),
        remate: Number(data?.remate ?? 1),
        dupleta: Number(data?.dupleta ?? 1),
      };
    },
  });

  const flags = perfilFlagsQ.data ?? { win: 1, tabla: 1, remate: 1, dupleta: 1 };
  const tieneAlgunaModalidadActiva =
    flags.win === 1 || flags.tabla === 1 || flags.remate === 1 || flags.dupleta === 1;

  // Si es ADMIN (no superadmin), solo se permiten acciones/categorías donde el campo en profiles = 1
  const puedeUsarAccionesAdmin = !isAdminOnly || tieneAlgunaModalidadActiva;

  const [filtroEstado, setFiltroEstado] = useState<string>("todos");
  const [busqueda, setBusqueda] = useState<string>("");

  // Borradores editables por cada reclamo: { [id]: { respuesta: string, estado: string, telefono: string } }
  const [borradores, setBorradores] = useState<
    Record<string, { respuesta: string; estado: string; telefono: string }>
  >({});

  const reclamosQ = useQuery({
    queryKey: ["admin-reclamos-jugadores", adminUserId, role],
    enabled: !!adminUserId && tieneAcceso,
    refetchInterval: 15000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reclamos_jugadores")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error consultando reclamos_jugadores:", error);
        throw error;
      }

      const rows = (data ?? []) as ReclamoAdminRow[];
      const playerIds = Array.from(new Set(rows.map((r) => r.player_id).filter(Boolean)));

      let perfilesMap = new Map<string, { display_name?: string; email?: string; phone?: string; telefono?: string }>();

      if (playerIds.length > 0) {
        const { data: profilesData, error: profErr } = await supabase
          .from("profiles")
          .select("*")
          .in("id", playerIds);

        if (!profErr && profilesData) {
          profilesData.forEach((p: any) => {
            perfilesMap.set(p.id, {
              display_name: p.display_name || p.full_name || p.nombre,
              email: p.email,
              phone: p.phone || p.telefono || p.whatsapp || p.celular || null,
            });
          });
        }
      }

      return rows.map((r) => {
        const prof = perfilesMap.get(r.player_id);
        return {
          ...r,
          player_name: r.player_name || prof?.display_name || prof?.email || "Jugador",
          player_email: r.player_email || prof?.email || "",
          player_phone: prof?.phone || "",
        };
      });
    },
  });

  const listaReclamos = reclamosQ.data ?? [];

  function getBorrador(item: ReclamoAdminRow) {
    if (borradores[item.id]) {
      return borradores[item.id];
    }
    return {
      respuesta: item.respuesta_admin ?? "",
      estado: item.estado || "pendiente",
      telefono: item.player_phone ?? "",
    };
  }

  function actualizarBorrador(
    id: string,
    item: ReclamoAdminRow,
    patch: Partial<{ respuesta: string; estado: string; telefono: string }>
  ) {
    const actual = getBorrador(item);
    setBorradores((prev) => ({
      ...prev,
      [id]: {
        ...actual,
        ...patch,
      },
    }));
  }

  const guardarRespuestaMutation = useMutation({
    mutationFn: async ({
      item,
      respuestaTexto,
      nuevoEstado,
    }: {
      item: ReclamoAdminRow;
      respuestaTexto: string;
      nuevoEstado: string;
    }) => {
      if (!respuestaTexto.trim()) {
        throw new Error("Escribe una respuesta antes de guardar.");
      }

      const { error } = await supabase
        .from("reclamos_jugadores")
        .update({
          respuesta_admin: respuestaTexto.trim(),
          estado: nuevoEstado,
          respondido_por: adminUserId,
          respondido_at: new Date().toISOString(),
        })
        .eq("id", item.id);

      if (error) throw error;
      return item.id;
    },
    onSuccess: async () => {
      toast.success("✅ Respuesta guardada y estado actualizado.");
      await qc.invalidateQueries({ queryKey: ["admin-reclamos-jugadores"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "No se pudo guardar la respuesta.");
    },
  });

  function enviarPorWhatsApp(item: ReclamoAdminRow) {
    const draft = getBorrador(item);
    const textoRespuesta = (draft.respuesta || item.respuesta_admin || "").trim();

    if (!textoRespuesta) {
      toast.error("Escribe o guarda una respuesta primero para enviarla por WhatsApp.");
      return;
    }

    const codigoCorto = item.id.slice(0, 8).toUpperCase();
    const estadoLabel = String(draft.estado || item.estado || "resuelto").toUpperCase();

    let mensaje = `*RESPUESTA A TU RECLAMO #${codigoCorto}*\n`;
    mensaje += `Jugador: ${item.player_name || "Jugador"}\n`;
    mensaje += `Asunto: ${item.asunto}\n`;
    if (item.referencia_ticket) {
      mensaje += `Referencia: ${item.referencia_ticket}\n`;
    }
    mensaje += `Estado: *${estadoLabel}*\n`;
    mensaje += `----------------------------------\n`;
    mensaje += `*Respuesta del Administrador:*\n${textoRespuesta}\n`;
    mensaje += `----------------------------------\n`;
    mensaje += `Tabla Fija Solutorres`;

    const telefonoLimpio = limpiarTelefonoWhatsApp(draft.telefono);
    const url = telefonoLimpio
      ? `https://api.whatsapp.com/send?phone=${telefonoLimpio}&text=${encodeURIComponent(mensaje)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(mensaje)}`;

    window.open(url, "_blank");
  }

  const contadores = useMemo(() => {
    const pendientes = listaReclamos.filter((r) => String(r.estado).toLowerCase() === "pendiente").length;
    const enRevision = listaReclamos.filter((r) => String(r.estado).toLowerCase() === "en_revision").length;
    const resueltos = listaReclamos.filter((r) => String(r.estado).toLowerCase() === "resuelto").length;
    return {
      total: listaReclamos.length,
      pendientes,
      enRevision,
      resueltos,
    };
  }, [listaReclamos]);

  const reclamosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return listaReclamos.filter((r) => {
      if (isAdminOnly) {
        const cat = String(r.categoria || "").toLowerCase();
        if (cat === "tabla_fija" && flags.tabla !== 1) return false;
        if (cat === "remate" && flags.remate !== 1) return false;
        if (cat === "win_place" && flags.win !== 1 && flags.dupleta !== 1) return false;
      }

      const est = String(r.estado || "pendiente").toLowerCase();
      if (filtroEstado !== "todos" && est !== filtroEstado) return false;

      if (!q) return true;
      return (
        String(r.player_name || "").toLowerCase().includes(q) ||
        String(r.player_email || "").toLowerCase().includes(q) ||
        String(r.asunto || "").toLowerCase().includes(q) ||
        String(r.mensaje || "").toLowerCase().includes(q) ||
        String(r.referencia_ticket || "").toLowerCase().includes(q) ||
        String(r.id || "").toLowerCase().includes(q)
      );
    });
  }, [listaReclamos, filtroEstado, busqueda, isAdminOnly, flags]);

  function renderBadgeEstado(estado: string) {
    const est = String(estado || "pendiente").toLowerCase();
    if (est === "resuelto") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#00ff66]/15 border border-[#00ff66] text-[#00ff66] text-[11px] font-black uppercase">
          <CheckCircle2 className="h-3.5 w-3.5" /> Resuelto
        </span>
      );
    }
    if (est === "en_revision") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400 text-cyan-300 text-[11px] font-black uppercase">
          <Search className="h-3.5 w-3.5" /> En Revisión
        </span>
      );
    }
    if (est === "rechazado") {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500 text-rose-400 text-[11px] font-black uppercase">
          <XCircle className="h-3.5 w-3.5" /> Cerrado / No Procede
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400 text-amber-300 text-[11px] font-black uppercase">
        <Clock className="h-3.5 w-3.5" /> Pendiente
      </span>
    );
  }

  if (sessionLoading) {
    return (
      <div className="min-h-screen bg-black text-amber-400 font-mono flex items-center justify-center p-4">
        <RefreshCw className="h-5 w-5 animate-spin mr-2" /> Cargando sesión...
      </div>
    );
  }

  if (!tieneAcceso) {
    return (
      <main className="min-h-screen bg-black text-rose-400 font-mono p-5 flex items-center justify-center">
        <div className="max-w-md w-full rounded-2xl border-2 border-rose-500 bg-[#0a0406] p-6 text-center space-y-4">
          <h1 className="text-xl font-black uppercase text-white">Acceso Restringido</h1>
          <p className="text-xs text-slate-300">
            Esta vista es exclusiva para roles <strong className="text-amber-400">ADMIN</strong> y{" "}
            <strong className="text-amber-400">SUPERADMIN</strong>.
          </p>
          <Link
            to="/pizarra"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-black font-black text-xs uppercase"
          >
            <ArrowLeft className="h-4 w-4" /> Volver a Pizarra
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-4xl space-y-5 pt-4">
        <AppNav title="Gestión de Reclamos" subtitle={`Panel ${role.toUpperCase()}`} />

        {/* ENCABEZADO Y BOTÓN VOLVER */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/carreras"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-black rounded-xl border-2 border-amber-400 bg-[#0a0603] text-amber-400 hover:bg-amber-950/50 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>VOLVER A CARRERAS</span>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            {isSuperAdmin && (
              <Link
                to="/mantenimiento"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-black uppercase rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/15 text-[#00ff66] hover:bg-[#00ff66]/25 transition-all shadow-[0_0_12px_rgba(0,255,102,0.2)]"
              >
                <Wrench className="h-4 w-4" />
                <span>MANTENIMIENTO</span>
              </Link>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reclamosQ.isFetching}
              onClick={() => reclamosQ.refetch()}
              className="h-10 px-4 text-xs font-black uppercase border-2 border-[#00ff66]/50 bg-black text-[#00ff66] hover:bg-[#00ff66]/20 rounded-xl"
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${reclamosQ.isFetching ? "animate-spin" : ""}`} />
              Actualizar Reclamos
            </Button>
          </div>
        </div>

        {/* TARJETAS DE RESUMEN */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border-2 border-zinc-700 bg-[#060a08] p-3.5">
            <span className="text-[10px] font-black uppercase text-slate-400 block">Total Reclamos</span>
            <strong className="text-2xl font-black text-white">{contadores.total}</strong>
          </div>

          <div className="rounded-2xl border-2 border-amber-400/70 bg-amber-950/25 p-3.5">
            <span className="text-[10px] font-black uppercase text-amber-300 block">Pendientes</span>
            <strong className="text-2xl font-black text-amber-400">{contadores.pendientes}</strong>
          </div>

          <div className="rounded-2xl border-2 border-cyan-400/70 bg-cyan-950/25 p-3.5">
            <span className="text-[10px] font-black uppercase text-cyan-300 block">En Revisión</span>
            <strong className="text-2xl font-black text-cyan-300">{contadores.enRevision}</strong>
          </div>

          <div className="rounded-2xl border-2 border-[#00ff66]/70 bg-[#00ff66]/10 p-3.5">
            <span className="text-[10px] font-black uppercase text-[#00ff66] block">Resueltos</span>
            <strong className="text-2xl font-black text-[#00ff66]">{contadores.resueltos}</strong>
          </div>
        </section>

        {/* FILTROS Y BUSCADOR */}
        <section className="rounded-2xl border-2 border-amber-500/40 bg-[#060a08] p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 space-y-1">
              <Label className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5" /> Buscar por jugador, asunto o ticket:
              </Label>
              <Input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Ej: Juan, premio, ticket #1234..."
                className="h-11 bg-black border-2 border-zinc-800 text-white text-sm font-bold focus:border-amber-400"
              />
            </div>

            <div className="sm:w-56 space-y-1">
              <Label className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5" /> Filtrar Estado:
              </Label>
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value)}
                className="w-full h-11 rounded-xl bg-black border-2 border-zinc-800 px-3 text-xs font-black uppercase text-white focus:border-amber-400"
              >
                <option value="todos">Todos ({contadores.total})</option>
                <option value="pendiente">Pendientes ({contadores.pendientes})</option>
                <option value="en_revision">En Revisión ({contadores.enRevision})</option>
                <option value="resuelto">Resueltos ({contadores.resueltos})</option>
                <option value="rechazado">Cerrados / No Procede</option>
              </select>
            </div>
          </div>
        </section>

        {/* LISTADO DE RECLAMOS PARA RESPONDER */}
        {reclamosQ.isLoading ? (
          <div className="rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-10 text-center text-sm text-[#00ff66] animate-pulse">
            Cargando reclamos de jugadores...
          </div>
        ) : reclamosFiltrados.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 bg-[#060a08] p-10 text-center text-xs text-slate-400">
            No hay reclamos que coincidan con el filtro seleccionado.
          </div>
        ) : (
          <div className="space-y-4">
            {reclamosFiltrados.map((item) => {
              const draft = getBorrador(item);
              const fechaTexto = item.created_at
                ? new Date(item.created_at).toLocaleString("es-VE")
                : "";
              const catLabel = CATEGORIAS_LABELS[item.categoria] || item.categoria;
              const guardandoEste =
                guardarRespuestaMutation.isPending &&
                guardarRespuestaMutation.variables?.item?.id === item.id;

              const catLower = String(item.categoria || "").toLowerCase();
              const modalidadHabilitadaParaAdmin =
                !isAdminOnly ||
                (catLower === "tabla_fija" && flags.tabla === 1) ||
                (catLower === "remate" && flags.remate === 1) ||
                (catLower === "win_place" && (flags.win === 1 || flags.dupleta === 1)) ||
                (!["tabla_fija", "remate", "win_place"].includes(catLower) && tieneAlgunaModalidadActiva);

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border-2 border-amber-500/50 bg-[#060a08] p-4 sm:p-5 space-y-4 shadow-[0_0_20px_rgba(245,158,11,0.12)]"
                >
                  {/* CABECERA DEL RECLAMO */}
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-zinc-800 pb-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-black text-amber-400 uppercase">{catLabel}</span>
                        <span className="text-zinc-600">•</span>
                        <span className="text-slate-400 text-[11px]">{fechaTexto}</span>
                        <span className="text-zinc-600">•</span>
                        <span className="text-[11px] font-bold text-slate-300">
                          ID: #{item.id.slice(0, 8).toUpperCase()}
                        </span>
                      </div>
                      <h2 className="text-base sm:text-lg font-black text-white">{item.asunto}</h2>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-cyan-300 font-bold pt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3.5 w-3.5" /> {item.player_name}
                        </span>
                        {item.player_email && (
                          <span className="text-slate-400 text-[11px]">({item.player_email})</span>
                        )}
                      </div>
                    </div>

                    {renderBadgeEstado(item.estado)}
                  </div>

                  {/* REFERENCIA Y MENSAJE DEL JUGADOR */}
                  {item.referencia_ticket && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-bold text-amber-300">
                      <Ticket className="h-3.5 w-3.5" />
                      <span>Referencia: {item.referencia_ticket}</span>
                    </div>
                  )}

                  <div className="rounded-xl bg-black border border-zinc-800 p-3.5 space-y-1">
                    <span className="text-[10px] font-black uppercase text-slate-400 block">
                      Mensaje del Jugador:
                    </span>
                    <p className="text-xs sm:text-sm text-white font-bold whitespace-pre-line">
                      {item.mensaje}
                    </p>
                  </div>

                  {/* PANEL DE RESPUESTA DEL ADMIN / SUPERADMIN */}
                  <div className="rounded-2xl border border-[#00ff66]/30 bg-black/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase text-[#00ff66] flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4" /> Responder al Jugador ({role.toUpperCase()})
                      </span>
                      {item.respondido_at && (
                        <span className="text-[10px] text-slate-400">
                          Última respuesta: {new Date(item.respondido_at).toLocaleString("es-VE")}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-black uppercase text-amber-400">
                          Estado del Reclamo:
                        </Label>
                        <select
                          value={draft.estado}
                          onChange={(e) =>
                            actualizarBorrador(item.id, item, { estado: e.target.value })
                          }
                          className="w-full h-11 rounded-xl bg-[#060a08] border-2 border-zinc-700 px-3 text-xs font-black uppercase text-white focus:border-[#00ff66]"
                        >
                          <option value="pendiente">⏳ Pendiente</option>
                          <option value="en_revision">🔍 En Revisión</option>
                          <option value="resuelto">✅ Resuelto</option>
                          <option value="rechazado">❌ Cerrado / No Procede</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] font-black uppercase text-amber-400 flex items-center gap-1">
                          <Phone className="h-3.5 w-3.5" /> WhatsApp del Jugador (Opcional):
                        </Label>
                        <Input
                          type="text"
                          value={draft.telefono}
                          onChange={(e) =>
                            actualizarBorrador(item.id, item, { telefono: e.target.value })
                          }
                          placeholder="Ej: 04141234567 o 584141234567"
                          className="h-11 bg-[#060a08] border-2 border-zinc-700 text-white text-xs font-bold focus:border-[#00ff66]"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-black uppercase text-amber-400">
                        Respuesta Oficial:
                      </Label>
                      <textarea
                        rows={3}
                        value={draft.respuesta}
                        onChange={(e) =>
                          actualizarBorrador(item.id, item, { respuesta: e.target.value })
                        }
                        placeholder="Escribe aquí la solución, aclaratoria o motivo..."
                        className="w-full rounded-xl bg-[#060a08] border-2 border-zinc-700 p-3 text-xs sm:text-sm font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#00ff66]"
                      />
                    </div>

                    {puedeUsarAccionesAdmin && modalidadHabilitadaParaAdmin && (
                      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                        <Button
                          type="button"
                          disabled={guardandoEste}
                          onClick={() =>
                            guardarRespuestaMutation.mutate({
                              item,
                              respuestaTexto: draft.respuesta,
                              nuevoEstado: draft.estado,
                            })
                          }
                          className="flex-1 h-12 rounded-xl bg-[#00ff66] hover:bg-[#00e65c] text-black font-black text-xs sm:text-sm uppercase tracking-wider shadow-[0_0_15px_rgba(0,255,102,0.35)] flex items-center justify-center gap-2"
                        >
                          <Save className="h-4 w-4 stroke-[2.5]" />
                          <span>{guardandoEste ? "GUARDANDO..." : "GUARDAR RESPUESTA"}</span>
                        </Button>

                        <Button
                          type="button"
                          onClick={() => enviarPorWhatsApp(item)}
                          className="flex-1 h-12 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black text-xs sm:text-sm uppercase tracking-wider border-2 border-emerald-200 shadow-[0_0_15px_rgba(16,185,129,0.4)] flex items-center justify-center gap-2"
                        >
                          <MessageCircle className="h-5 w-5 stroke-[2.5]" />
                          <span>ENVIAR POR WHATSAPP</span>
                        </Button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}

export default AdminReclamosPage;
```[cite: 4]

### Verificación
* **Si entra `superadmin`:** Ve el botón **MANTENIMIENTO** y todos los botones y reclamos sin restricción de `win/tabla/remate/dupleta`[cite: 4].
* **Si entra `admin`:** No ve el botón **MANTENIMIENTO**; solo ve los elementos permitidos cuando `win`, `tabla`, `remate` o `dupleta` valen `1` en `profiles`, y si ninguno está en `1` no se muestran esos botones[cite: 4].
* **Si el botón Mantenimiento aún marca error de ruta o permisos:** Indica el mensaje exacto de consola o error de red para revisarlo al instante.

<ElicitationsGroup message="Si el error en Mantenimiento persiste o necesitas afinar las modalidades del Admin:">
  <Elicitation label="Error de ruta /mantenimiento" query="El botón Mantenimiento sigue dando error al hacer clic. ¿Qué debo revisar en la ruta o en RoleGate?"/>
  <Elicitation label="Ajustar reglas del Admin" query="¿Cómo ajusto qué botones o reclamos ve el admin según win, tabla, remate y dupleta en profiles?"/>
</ElicitationsGroup>
