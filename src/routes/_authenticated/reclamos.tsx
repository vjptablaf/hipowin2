/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  MessageSquareWarning,
  Send,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  ArrowLeft,
  Ticket,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export interface ReclamoRow {
  id: string;
  player_id: string;
  player_name?: string;
  player_email?: string;
  categoria: string;
  referencia_ticket?: string;
  asunto: string;
  mensaje: string;
  estado: "pendiente" | "en_revision" | "resuelto" | "rechazado" | string;
  respuesta_admin?: string | null;
  respondido_at?: string | null;
  created_at: string;
}

export const Route = createFileRoute("/_authenticated/reclamos")({
  head: () => ({
    meta: [
      { title: "Reclamos y Quejas — Tabla Fija" },
      { name: "description", content: "Buzón de atención, reclamos de tickets y soporte al jugador." },
    ],
  }),
  component: ReclamosPage,
});

const CATEGORIAS_RECLAMO = [
  { id: "pago_ticket", label: "💰 Pago de Ticket / Premio" },
  { id: "deposito_retiro", label: "🏦 Depósito o Retiro" },
  { id: "tabla_fija", label: "🟢 Jugada Tabla Fija" },
  { id: "remate", label: "🔥 Remate Hípico" },
  { id: "win_place", label: "📺 Win / Place / Show" },
  { id: "otro", label: "📋 Otra Queja / Sugerencia" },
];

function ReclamosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  const userId = session?.userId || session?.profile?.id;
  const nombreJugador =
    session?.profile?.display_name ||
    session?.profile?.email ||
    session?.email ||
    "JUGADOR";
  const emailJugador = session?.profile?.email || session?.email || "";

  // Estados del formulario
  const [categoria, setCategoria] = useState<string>("pago_ticket");
  const [referenciaTicket, setReferenciaTicket] = useState<string>("");
  const [asunto, setAsunto] = useState<string>("");
  const [mensaje, setMensaje] = useState<string>("");
  const [enviando, setEnviando] = useState<boolean>(false);

  // Consultar historial de reclamos del jugador
  const reclamosQ = useQuery({
    queryKey: ["mis-reclamos-jugador", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reclamos_jugadores")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error cargando reclamos:", error);
        throw error;
      }
      return (data ?? []) as ReclamoRow[];
    },
  });

  const listaReclamos = reclamosQ.data ?? [];

  async function handleEnviarReclamo(e: React.FormEvent) {
    e.preventDefault();

    if (!userId) {
      toast.error("Debes iniciar sesión para enviar un reclamo.");
      return;
    }
    if (!asunto.trim()) {
      toast.error("Por favor escribe un título o asunto breve.");
      return;
    }
    if (!mensaje.trim() || mensaje.trim().length < 10) {
      toast.error("Por favor detalla tu reclamo o queja (mínimo 10 caracteres).");
      return;
    }

    setEnviando(true);
    try {
      const { error } = await supabase.from("reclamos_jugadores").insert({
        player_id: userId,
        player_name: nombreJugador,
        player_email: emailJugador,
        categoria,
        referencia_ticket: referenciaTicket.trim() || null,
        asunto: asunto.trim(),
        mensaje: mensaje.trim(),
        estado: "pendiente",
      });

      if (error) throw error;

      toast.success("✅ ¡Reclamo enviado! El banquero/administrador lo revisará pronto.");
      setAsunto("");
      setMensaje("");
      setReferenciaTicket("");
      await qc.invalidateQueries({ queryKey: ["mis-reclamos-jugador", userId] });
    } catch (err: any) {
      console.error("Error guardando reclamo:", err);
      toast.error(err?.message || "No se pudo guardar el reclamo. Intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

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

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-2xl space-y-5 pt-4">
        <AppNav title="Reclamos y Quejas" subtitle="Atención al Jugador" />

        {/* Botón rápido de retorno a Pizarra */}
        <div className="flex items-center justify-between">
          <Link
            to="/apuestas-hipicas"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-black rounded-xl border-2 border-amber-500/60 bg-[#0a0603] text-amber-400 hover:bg-amber-950/40 transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>VOLVER A APUESTAS</span>
          </Link>

          <span className="text-xs text-slate-400 font-bold">
            Jugador: <strong className="text-white">{nombreJugador}</strong>
          </span>
        </div>

        {/* AVISO AMIGABLE PARA EL JUGADOR */}
        <div className="rounded-2xl border-2 border-amber-500/60 bg-[#0a0603] p-4 shadow-[0_0_20px_rgba(245,158,11,0.15)]">
          <p className="text-xs sm:text-sm font-black text-amber-300 uppercase leading-relaxed">
            📢 ¿Tuviste algún inconveniente con un ticket, depósito, retiro o carrera? Escríbelo aquí y quedará registrado directamente para el banquero.
          </p>
        </div>

        {/* FORMULARIO PARA CREAR RECLAMO */}
        <form
          onSubmit={handleEnviarReclamo}
          className="rounded-2xl border-2 border-[#00ff66]/50 bg-[#060a08] p-4 sm:p-6 space-y-4 shadow-[0_0_25px_rgba(0,255,102,0.15)]"
        >
          <div className="flex items-center gap-2 border-b border-[#00ff66]/30 pb-3">
            <MessageSquareWarning className="h-5 w-5 text-amber-400" />
            <h2 className="text-base sm:text-lg font-black text-white uppercase">
              Nuevo Reclamo o Queja
            </h2>
          </div>

          {/* Categoría */}
          <div className="space-y-1.5">
            <Label className="text-xs font-black text-amber-400 uppercase">
              1. Motivo / Categoría:
            </Label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value)}
              className="w-full h-12 bg-black text-white font-bold text-sm rounded-xl border-2 border-[#00ff66]/50 px-3 focus:outline-none focus:border-amber-400 cursor-pointer"
            >
              {CATEGORIAS_RECLAMO.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {/* Referencia opcional */}
          <div className="space-y-1.5">
            <Label className="text-xs font-black text-amber-400 uppercase flex items-center gap-1.5">
              <Ticket className="h-3.5 w-3.5" />
              2. Nro. de Ticket, Carrera o Referencia (Opcional):
            </Label>
            <Input
              type="text"
              placeholder="Ej: Ticket #4582, 5ta Carrera La Rinconada, Ref. Pago Móvil 1234..."
              value={referenciaTicket}
              onChange={(e) => setReferenciaTicket(e.target.value)}
              className="h-12 bg-black border-2 border-[#00ff66]/40 text-white font-bold text-sm placeholder:text-zinc-500"
            />
          </div>

          {/* Asunto */}
          <div className="space-y-1.5">
            <Label className="text-xs font-black text-amber-400 uppercase">
              3. Asunto Breve: *
            </Label>
            <Input
              type="text"
              required
              maxLength={120}
              placeholder="Ej: No se acreditó mi premio de la 3ra carrera"
              value={asunto}
              onChange={(e) => setAsunto(e.target.value)}
              className="h-12 bg-black border-2 border-[#00ff66]/40 text-white font-bold text-sm placeholder:text-zinc-500"
            />
          </div>

          {/* Descripción detallada */}
          <div className="space-y-1.5">
            <Label className="text-xs font-black text-amber-400 uppercase">
              4. Explica tu Reclamo o Queja: *
            </Label>
            <textarea
              required
              rows={4}
              maxLength={1000}
              placeholder="Escribe aquí todos los detalles (hora, monto, caballo, carrera o captura de referencia)..."
              value={mensaje}
              onChange={(e) => setMensaje(e.target.value)}
              className="w-full rounded-xl bg-black border-2 border-[#00ff66]/40 p-3 text-sm font-bold text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
            />
            <span className="block text-right text-[10px] text-slate-400">
              {mensaje.length}/1000 caracteres
            </span>
          </div>

          <Button
            type="submit"
            disabled={enviando}
            className="w-full h-13 rounded-xl bg-[#00ff66] hover:bg-[#00ff66]/85 text-black font-black text-sm sm:text-base uppercase tracking-wider shadow-[0_0_20px_rgba(0,255,102,0.4)] flex items-center justify-center gap-2"
          >
            <Send className="h-5 w-5" />
            <span>{enviando ? "GUARDANDO RECLAMO..." : "ENVIAR RECLAMO AL BANQUERO"}</span>
          </Button>
        </form>

        {/* HISTORIAL DE RECLAMOS DEL JUGADOR */}
        <section className="space-y-3">
          <div className="flex items-center justify-between border-b border-[#00ff66]/30 pb-2">
            <h3 className="text-base sm:text-lg font-black text-white uppercase flex items-center gap-2">
              <span className="text-[#00ff66]">●</span> Mis Reclamos Enviados ({listaReclamos.length})
            </h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reclamosQ.isFetching}
              onClick={() => reclamosQ.refetch()}
              className="h-9 px-3 text-xs font-bold uppercase border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${reclamosQ.isFetching ? "animate-spin" : ""}`} />
              Actualizar
            </Button>
          </div>

          {reclamosQ.isLoading ? (
            <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-8 text-center text-xs text-[#00ff66] animate-pulse">
              Cargando tus reclamos...
            </div>
          ) : listaReclamos.length === 0 ? (
            <div className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-8 text-center text-xs text-slate-400">
              No has enviado ningún reclamo o queja todavía.
            </div>
          ) : (
            <div className="space-y-3">
              {listaReclamos.map((item) => {
                const fechaTexto = item.created_at
                  ? new Date(item.created_at).toLocaleString("es-VE")
                  : "";
                const catObj = CATEGORIAS_RECLAMO.find((c) => c.id === item.categoria);

                return (
                  <article
                    key={item.id}
                    className="rounded-2xl border-2 border-zinc-800 bg-[#060a08] p-4 space-y-3 hover:border-[#00ff66]/40 transition-colors"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-amber-400 uppercase block">
                          {catObj?.label || item.categoria}
                        </span>
                        <h4 className="text-sm sm:text-base font-black text-white mt-0.5">
                          {item.asunto}
                        </h4>
                      </div>
                      {renderBadgeEstado(item.estado)}
                    </div>

                    {item.referencia_ticket && (
                      <div className="inline-block px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-cyan-300 font-bold">
                        Ref: {item.referencia_ticket}
                      </div>
                    )}

                    <p className="text-xs sm:text-sm text-slate-200 bg-black/70 p-3 rounded-xl border border-zinc-900 whitespace-pre-line">
                      {item.mensaje}
                    </p>

                    {/* RESPUESTA DEL BANQUERO / ADMIN SI YA RESPONDIÓ */}
                    {item.respuesta_admin && (
                      <div className="rounded-xl border-2 border-[#00ff66]/60 bg-[#00ff66]/10 p-3 space-y-1">
                        <span className="text-[11px] font-black text-[#00ff66] uppercase flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4" /> Respuesta del Banquero / Soporte:
                        </span>
                        <p className="text-xs sm:text-sm text-white font-bold whitespace-pre-line">
                          {item.respuesta_admin}
                        </p>
                      </div>
                    )}

                    <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                      <span>Enviado: {fechaTexto}</span>
                      <span>ID: {item.id.slice(0, 8).toUpperCase()}</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default ReclamosPage;
