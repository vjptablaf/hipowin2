/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Send, ArrowDownCircle, ArrowUpCircle, Ticket, FileSpreadsheet, Wallet, Trophy, TrendingDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type MovimientoRow = {
  id: string;
  player_id: string;
  banquero_id?: string;
  tipo: string;
  monto: number;
  descripcion: string;
  estado: string;
  referencia_id?: string;
  created_at: string;
};

export const Route = createFileRoute("/_authenticated/movimientos")({
  head: () => ({
    meta: [
      { title: "Movimientos — Tabla Fija" },
      { name: "description", content: "Historial de jugadas, depósitos y retiros." },
    ],
  }),
  component: MovimientosPage,
});

function MovimientosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  const [filtroTipo, setFiltroTipo] = useState<string>("todos");
  const [filtroDesde, setFiltroDesde] = useState("");
  const [filtroHasta, setFiltroHasta] = useState("");

  const userId = session?.userId || session?.profile?.id;
  const nombreJugador = session?.profile?.display_name || session?.profile?.email || session?.email || "JUGADOR";

  const movimientosQ = useQuery({
    queryKey: ["movimientos-tabla", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("movimientos")
        .select("*")
        .eq("player_id", userId)
        .order("created_at", { ascending: true });

      if (error) {
        console.error("Error al cargar movimientos:", error);
        return [];
      }
      return (data ?? []) as MovimientoRow[];
    },
  });

  const movimientos = movimientosQ.data ?? [];
  const isLoading = movimientosQ.isFetching;

  async function handleRefresh() {
    await movimientosQ.refetch();
    toast.success("Movimientos actualizados");
  }

  const movimientosFiltrados = useMemo(() => {
    return movimientos.filter((m) => {
      const tipoLower = String(m.tipo || "").toLowerCase();

      if (filtroTipo !== "todos") {
        if (filtroTipo === "deposito" && !tipoLower.includes("deposito") && !tipoLower.includes("reembolso")) return false;
        if (filtroTipo === "retiro" && !tipoLower.includes("retiro")) return false;
        if (filtroTipo === "ticket" && !tipoLower.includes("apuesta") && !tipoLower.includes("ticket") && !tipoLower.includes("jugada") && !tipoLower.includes("remate")) return false;
      }

      if (!m.created_at) return true;
      const fechaMov = m.created_at.split("T")[0] ?? "";
      if (filtroDesde && fechaMov < filtroDesde) return false;
      if (filtroHasta && fechaMov > filtroHasta) return false;

      return true;
    });
  }, [movimientos, filtroTipo, filtroDesde, filtroHasta]);

  // CÁLCULO CLASIFICADO CORRECTAMENTE PARA LAS TARJETAS
  const resumenTotales = useMemo(() => {
    let depositos = 0;
    let retiros = 0;
    let jugadas = 0;
    let ganadas = 0;

    movimientosFiltrados.forEach((m) => {
      const tipo = String(m.tipo || "").toLowerCase();
      const desc = String(m.descripcion || "").toLowerCase();
      const monto = Number(m.monto || 0);

      if (tipo.includes("deposito") || tipo.includes("reembolso")) {
        depositos += Math.abs(monto);
      } else if (tipo.includes("retiro")) {
        retiros += Math.abs(monto);
      } else if (tipo.includes("ganador") || tipo.includes("premio") || tipo.includes("cobrar") || tipo.includes("pago") || desc.includes("pagado") || desc.includes("ganador")) {
        ganadas += Math.abs(monto);
      } else if (tipo.includes("apuesta") || tipo.includes("ticket") || tipo.includes("jugada") || tipo.includes("remate") || monto < 0) {
        jugadas += Math.abs(monto);
      }
    });

    const saldoNeto = (depositos + ganadas) - (retiros + jugadas);

    return {
      depositos,
      retiros,
      jugadas,
      ganadas,
      perdidas: jugadas > ganadas ? jugadas - ganadas : 0,
      saldoNeto,
    };
  }, [movimientosFiltrados]);

  function exportarAExcel() {
    if (movimientosFiltrados.length === 0) {
      toast.error("No hay datos para exportar con los filtros seleccionados.");
      return;
    }

    try {
      const rangoDesde = filtroDesde || "INICIO";
      const rangoHasta = filtroHasta || "HOY";

      let csvContent = "ESTADO DE CUENTA - TABLA FIJA SOLUTORRES\n";
      csvContent += `JUGADOR: ${nombreJugador.toUpperCase()}\n`;
      csvContent += `RANGO DE FECHAS: DESDE ${rangoDesde} HASTA ${rangoHasta}\n\n`;
      csvContent += "FECHA;HORA;CONCEPTO;DEPOSITO;RETIRO;JUGADAS;TICKETS;COBRAR;SALDO\n";

      const startRow = 6;

      movimientosFiltrados.forEach((m, index) => {
        const rowNum = startRow + index;
        const dt = m.created_at ? new Date(m.created_at) : null;
        const fecha = dt ? dt.toISOString().split("T")[0] : "";
        const hora = dt ? dt.toLocaleTimeString("es-VE") : "";
        const monto = Number(m.monto || 0);

        let deposito = 0;
        let retiro = 0;
        let jugada = 0;
        let ticketVal = 0;
        let cobrar = 0;

        const tipo = String(m.tipo || "").toLowerCase();

        if (tipo.includes("deposito") || tipo.includes("reembolso")) {
          deposito = monto;
        } else if (tipo.includes("retiro")) {
          retiro = monto;
        } else if (tipo.includes("ganador") || tipo.includes("pago") || tipo.includes("cobrar")) {
          cobrar = monto;
        } else {
          jugada = monto;
        }

        const formulaSaldo = rowNum === startRow
          ? `=D${rowNum}-E${rowNum}-F${rowNum}-G${rowNum}+H${rowNum}`
          : `=I${rowNum - 1}+D${rowNum}-E${rowNum}-F${rowNum}-G${rowNum}+H${rowNum}`;

        const conceptoLimpio = (m.descripcion || m.tipo).replace(/;/g, " ");

        csvContent += `${fecha};${hora};"${conceptoLimpio}";${deposito};${retiro};${jugada};${ticketVal};${cobrar};"${formulaSaldo}"\n`;
      });

      const blob = new Blob(["\ufeff" + csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const nombreArchivo = `Movimientos_${nombreJugador.replace(/\s+/g, "_")}_${rangoDesde}_${rangoHasta}.csv`;

      link.setAttribute("href", url);
      link.setAttribute("download", nombreArchivo);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success("Archivo Excel/CSV descargado con éxito");
    } catch (err: any) {
      console.error("Error al exportar:", err);
      toast.error("Ocurrió un error al generar el archivo.");
    }
  }

  function enviarMovimientosWhatsApp() {
    if (movimientosFiltrados.length === 0) {
      toast.error("No hay movimientos en los filtros seleccionados para enviar.");
      return;
    }

    let mensaje = `*RESUMEN DE CUENTA - TABLA FIJA*%0A`;
    mensaje += `Jugador: ${nombreJugador}%0A`;
    mensaje += `📥 Depósitos: Bs ${bs(resumenTotales.depositos)}%0A`;
    mensaje += `📤 Retiros: Bs ${bs(resumenTotales.retiros)}%0A`;
    mensaje += `🎟️ Jugadas: Bs ${bs(resumenTotales.jugadas)}%0A`;
    mensaje += `🏆 Ganadas: Bs ${bs(resumenTotales.ganadas)}%0A`;
    mensaje += `----------------------------------%0A`;

    movimientosFiltrados.forEach((m, index) => {
      const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
      const tipoIcono = m.tipo.includes("deposito") ? "📥" : m.tipo.includes("retiro") ? "📤" : "🎟️";

      mensaje += `${index + 1}. ${tipoIcono} *${m.tipo.toUpperCase()}* | ${fechaCorta}%0A`;
      mensaje += `   ${m.descripcion}%0A`;
      mensaje += `   Monto: Bs ${bs(Number(m.monto))} | _${m.estado.toUpperCase()}_%0A`;
      mensaje += `----------------------------------%0A`;
    });

    window.open(`https://api.whatsapp.com/send?text=${mensaje}`, "_blank");
  }

  const movimientosVisuales = useMemo(() => {
    return [...movimientosFiltrados].reverse();
  }, [movimientosFiltrados]);

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20 select-none">
      <div className="mx-auto w-full max-w-2xl space-y-5 pt-4">
        
        <AppNav title="Movimientos" subtitle="Historial Financiero" />

        <div className="flex flex-wrap items-center justify-between border-b border-[#00ff66]/30 pb-3 gap-2">
          <h2 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight flex items-center gap-2">
            <span className="text-[#00ff66] drop-shadow-[0_0_8px_rgba(0,255,102,0.6)]">●</span>
            Resumen de Cuenta
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.1)] transition-all gap-1.5"
              onClick={exportarAExcel}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#00ff66]" />
              <span>Excel</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.1)] transition-all gap-1.5"
              onClick={enviarMovimientosWhatsApp}
            >
              <Send className="h-3.5 w-3.5" />
              <span>WhatsApp</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-9 px-3 text-xs font-bold uppercase tracking-wider border-[#00ff66]/40 bg-black/80 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.1)] transition-all gap-1.5"
              disabled={isLoading}
              onClick={handleRefresh}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
              <span>Actualizar</span>
            </Button>
          </div>
        </div>

        {/* 🌟 TARJETAS DE RESUMEN CLARAS */}
        <section className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-950/20 p-3.5 shadow-[0_0_15px_rgba(0,255,102,0.15)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-emerald-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Depósitos</span>
              <ArrowDownCircle className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-emerald-300 truncate">
              Bs. {bs(resumenTotales.depositos)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-rose-500/60 bg-rose-950/20 p-3.5 shadow-[0_0_15px_rgba(244,63,94,0.15)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-rose-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Retiros</span>
              <ArrowUpCircle className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-rose-300 truncate">
              Bs. {bs(resumenTotales.retiros)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-amber-500/60 bg-amber-950/20 p-3.5 shadow-[0_0_15px_rgba(245,158,11,0.15)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-amber-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Jugadas</span>
              <Ticket className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-amber-300 truncate">
              Bs. {bs(resumenTotales.jugadas)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-[#00ff66]/80 bg-[#00ff66]/10 p-3.5 shadow-[0_0_15px_rgba(0,255,102,0.2)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#00ff66] mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Ganadas</span>
              <Trophy className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-[#00ff66] truncate">
              Bs. {bs(resumenTotales.ganadas)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-orange-500/60 bg-orange-950/20 p-3.5 shadow-[0_0_15px_rgba(249,115,22,0.15)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-orange-400 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Pérdidas</span>
              <TrendingDown className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-orange-300 truncate">
              Bs. {bs(resumenTotales.perdidas)}
            </span>
          </div>

          <div className="rounded-2xl border-2 border-cyan-400 bg-cyan-950/30 p-3.5 shadow-[0_0_20px_rgba(34,211,238,0.25)] flex flex-col justify-between col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-cyan-300 mb-1">
              <span className="text-[11px] font-black uppercase tracking-wider">Movimiento Neto</span>
              <Wallet className="h-5 w-5" />
            </div>
            <span className="text-base sm:text-lg font-black font-mono text-cyan-200 truncate">
              Bs. {bs(resumenTotales.saldoNeto)}
            </span>
          </div>
        </section>

        {/* CONTROLES DE FILTROS */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-4 sm:p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)] space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tipo" className="text-xs uppercase font-bold text-[#00ff66] tracking-wider block">
              Filtrar por tipo
            </Label>
            <select
              id="tipo"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="h-11 w-full rounded-xl border border-[#00ff66]/40 bg-black px-3 text-xs text-white font-mono focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66]"
            >
              <option value="todos">Todos los movimientos</option>
              <option value="deposito">Depósitos</option>
              <option value="retiro">Retiros</option>
              <option value="ticket">Jugadas / Tickets</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="desde" className="text-xs uppercase font-bold text-slate-300 tracking-wider block">
                Desde la fecha
              </Label>
              <Input
                id="desde"
                type="date"
                value={filtroDesde}
                onChange={(e) => setFiltroDesde(e.target.value)}
                className="h-11 bg-black border-[#00ff66]/40 text-white font-mono text-xs focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="hasta" className="text-xs uppercase font-bold text-slate-300 tracking-wider block">
                Hasta la fecha
              </Label>
              <Input
                id="hasta"
                type="date"
                value={filtroHasta}
                onChange={(e) => setFiltroHasta(e.target.value)}
                className="h-11 bg-black border-[#00ff66]/40 text-white font-mono text-xs focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl"
              />
            </div>
          </div>

          {(filtroTipo !== "todos" || filtroDesde || filtroHasta) && (
            <div className="flex justify-end pt-1">
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-slate-400 hover:text-[#00ff66] hover:bg-transparent uppercase tracking-wider underline transition-colors"
                onClick={() => {
                  setFiltroTipo("todos");
                  setFiltroDesde("");
                  setFiltroHasta("");
                }}
              >
                Limpiar todos los filtros
              </Button>
            </div>
          )}
        </section>

        {/* LISTA DE MOVIMIENTOS */}
        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-4 sm:p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <ul className="divide-y divide-[#00ff66]/20 overflow-hidden rounded-xl border border-[#00ff66]/30 bg-black/60">
            {movimientosVisuales.map((m) => {
              const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
              const horaCorta = m.created_at ? new Date(m.created_at).toLocaleTimeString() : "";
              const tipoLower = String(m.tipo || "").toLowerCase();
              const isDeposito = tipoLower.includes("deposito") || tipoLower.includes("reembolso");
              const isRetiro = tipoLower.includes("retiro");

              return (
                <li key={m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 hover:bg-[#00ff66]/5 transition-colors">
                  <div className="min-w-0 flex items-start gap-3">
                    <div className="mt-0.5">
                      {isDeposito ? (
                        <ArrowDownCircle className="h-6 w-6 text-[#00ff66]" />
                      ) : isRetiro ? (
                        <ArrowUpCircle className="h-6 w-6 text-red-400" />
                      ) : (
                        <Ticket className="h-6 w-6 text-amber-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-100 text-sm">{m.descripcion}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {fechaCorta} {horaCorta && `· ${horaCorta}`} ·{" "}
                        <span className="font-bold uppercase text-[#00ff66]">{m.estado}</span>
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-9 sm:pl-0">
                    <span
                      className={`font-mono text-base font-black ${
                        isDeposito
                          ? "text-[#00ff66]"
                          : isRetiro
                          ? "text-red-400"
                          : "text-amber-400"
                      }`}
                    >
                      {isDeposito ? "+" : isRetiro ? "-" : ""} Bs. {bs(Number(m.monto))}
                    </span>
                  </div>
                </li>
              );
            })}

            {movimientosVisuales.length === 0 && (
              <li className="px-4 py-10 text-center text-xs text-slate-400 font-mono">
                No se encontraron movimientos registrados con los filtros seleccionados.
              </li>
            )}
          </ul>
        </section>

      </div>
    </main>
  );
}
