/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import {
  SlidersHorizontal,
  ArrowUpCircle,
  ArrowDownCircle,
  Calendar,
  Users,
  FileText,
  DollarSign,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { bs } from "@/lib/tabla";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/ajuste")({
  head: () => ({
    meta: [
      { title: "Ajuste de Movimientos — Admin" },
      {
        name: "description",
        content: "Registrar ajustes de crédito o débito directamente en movimientos.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["admin"]}>
      <AjusteAdminPage />
    </RoleGate>
  ),
});

function todayCaracasISO() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function buildCaracasTimestamp(fechaISO: string) {
  const baseDate = fechaISO || todayCaracasISO();
  const nowCaracasHora = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Caracas",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
  return `${baseDate}T${nowCaracasHora}-04:00`;
}

function AjusteAdminPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  const [selectedPlayerId, setSelectedPlayerId] = useState<string>("");
  const [fechaAjuste, setFechaAjuste] = useState(todayCaracasISO);
  const [operacion, setOperacion] = useState<"acreditar" | "debitar">("acreditar");
  const [montoStr, setMontoStr] = useState("");
  const [concepto, setConcepto] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Igual que en banquero_jugadores_2.tsx
  const playersQ = useQuery({
    queryKey: ["ajuste-players-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance, banquero_id")
        .order("display_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const players = playersQ.data ?? [];

  useEffect(() => {
    if (players.length > 0 && !selectedPlayerId) {
      setSelectedPlayerId(players[0].id);
    }
  }, [players, selectedPlayerId]);

  const playersMap = useMemo(() => {
    const map: Record<string, any> = {};
    players.forEach((p: any) => {
      map[p.id] = p;
    });
    return map;
  }, [players]);

  const jugadorActivo = playersMap[selectedPlayerId] || null;
  const nombreJugadorActivo = jugadorActivo?.display_name || jugadorActivo?.email || "JUGADOR";

  // Últimos movimientos de ajuste registrados
  const ultimosAjustesQ = useQuery({
    queryKey: ["admin-ultimos-ajustes", selectedPlayerId || "todos"],
    enabled: !!session?.userId,
    queryFn: async () => {
      let q = supabase
        .from("movimientos")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30);
      if (selectedPlayerId) {
        q = q.eq("player_id", selectedPlayerId);
      }
      const { data, error } = await q;
      if (error) return [];
      const rows = data ?? [];
      const soloAjustes = rows.filter((m: any) => {
        const sub = String(m.sub_tipo || "").toLowerCase();
        const tip = String(m.tipo || "").toLowerCase();
        return sub === "ajuste" || tip.includes("ajuste");
      });
      return (soloAjustes.length > 0 ? soloAjustes : rows).slice(0, 15);
    },
  });

  async function handleGuardarAjuste(e: React.FormEvent) {
    e.preventDefault();

    if (!selectedPlayerId) {
      toast.error("Selecciona un jugador");
      return;
    }

    const limpio = montoStr.replace(/\s+/g, "").replace(",", ".");
    const montoNum = Number(limpio);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      toast.error("Ingresa un monto mayor a cero");
      return;
    }

    const conceptoLimpio = concepto.trim();
    if (!conceptoLimpio) {
      toast.error("Escribe el concepto del ajuste");
      return;
    }

    setSubmitting(true);
    try {
      const esAcreditar = operacion === "acreditar";
      const montoFirmado = esAcreditar ? Math.abs(montoNum) : -Math.abs(montoNum);
      const createdAtCaracas = buildCaracasTimestamp(fechaAjuste);

      const payload: Record<string, any> = {
        player_id: selectedPlayerId,
        tipo: esAcreditar ? "ajuste_credito" : "ajuste_debito",
        sub_tipo: "ajuste",
        monto: montoFirmado,
        descripcion: conceptoLimpio,
        estado: "completado",
        created_at: createdAtCaracas,
      };

      if (jugadorActivo?.banquero_id) {
        payload.banquero_id = jugadorActivo.banquero_id;
      }

      // ÚNICAMENTE inserta en `movimientos` (no toca `profiles.balance`)
      const { error } = await supabase.from("movimientos").insert(payload);
      if (error) throw error;

      toast.success(
        esAcreditar
          ? `Crédito de Bs. ${bs(Math.abs(montoNum))} registrado en movimientos`
          : `Débito de Bs. ${bs(Math.abs(montoNum))} registrado en movimientos`
      );

      setMontoStr("");
      setConcepto("");
      await Promise.all([
        ultimosAjustesQ.refetch(),
        qc.invalidateQueries({ queryKey: ["banquero-resumen-movimientos"] }),
        qc.invalidateQueries({ queryKey: ["banquero-player-movimientos"] }),
      ]);
    } catch (err: any) {
      console.error("Error al registrar ajuste:", err);
      toast.error(err?.message || "No se pudo guardar el ajuste");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-6 pb-24">
      <div className="mx-auto w-full max-w-4xl space-y-6 pt-4">
        <AppNav title="Ajuste de Movimientos" subtitle="Panel Administrativo" />

        <div className="rounded-2xl border-2 border-amber-400/50 bg-[#060a08] p-4 sm:p-6 shadow-[0_0_25px_rgba(251,191,36,0.12)] space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-400/30 pb-4">
            <div>
              <div className="flex items-center gap-2 text-amber-400">
                <SlidersHorizontal className="h-6 w-6" />
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-wide">
                  AJUSTE MANUAL EN MOVIMIENTOS
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Registra créditos o débitos solo en{" "}
                <span className="text-amber-300 font-bold">movimientos</span> sin alterar el saldo
                de perfil.
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => {
                playersQ.refetch();
                ultimosAjustesQ.refetch();
              }}
              className="h-11 px-4 border-2 border-amber-400/60 bg-amber-950/30 text-amber-300 hover:bg-amber-400 hover:text-black font-black text-xs sm:text-sm uppercase"
            >
              <RefreshCw
                className={`h-4 w-4 mr-2 ${
                  playersQ.isFetching || ultimosAjustesQ.isFetching ? "animate-spin" : ""
                }`}
              />
              Refrescar
            </Button>
          </div>

          <form onSubmit={handleGuardarAjuste} className="space-y-5">
            {/* JUGADOR Y FECHA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs sm:text-sm uppercase font-black text-amber-300 flex items-center gap-1.5">
                  <Users className="h-4 w-4" /> Seleccionar Jugador:
                </Label>
                <select
                  value={selectedPlayerId}
                  onChange={(e) => setSelectedPlayerId(e.target.value)}
                  className="h-12 w-full rounded-xl border-2 border-amber-400/50 bg-black px-3 text-xs sm:text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                  required
                >
                  {players.map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.display_name ?? p.email} (Saldo: Bs. {bs(Number(p.balance || 0))})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm uppercase font-black text-amber-300 flex items-center gap-1.5">
                  <Calendar className="h-4 w-4" /> Fecha del Ajuste:
                </Label>
                <Input
                  type="date"
                  value={fechaAjuste}
                  onChange={(e) => setFechaAjuste(e.target.value)}
                  className="h-12 text-base font-bold bg-black border-2 border-amber-400/50 text-white px-3 rounded-xl"
                  required
                />
              </div>
            </div>

            {/* ACREDITAR O DEBITAR */}
            <div className="space-y-2">
              <Label className="text-xs sm:text-sm uppercase font-black text-amber-300 block">
                Tipo de Ajuste:
              </Label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setOperacion("acreditar")}
                  className={`h-14 rounded-xl border-2 font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 transition-all ${
                    operacion === "acreditar"
                      ? "border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] shadow-[0_0_15px_rgba(0,255,102,0.25)]"
                      : "border-zinc-700 bg-black text-slate-400 hover:border-zinc-500"
                  }`}
                >
                  <ArrowUpCircle className="h-5 w-5" />
                  Acreditar (+)
                </button>

                <button
                  type="button"
                  onClick={() => setOperacion("debitar")}
                  className={`h-14 rounded-xl border-2 font-black text-sm sm:text-base uppercase flex items-center justify-center gap-2 transition-all ${
                    operacion === "debitar"
                      ? "border-rose-500 bg-rose-950/50 text-rose-300 shadow-[0_0_15px_rgba(244,63,94,0.25)]"
                      : "border-zinc-700 bg-black text-slate-400 hover:border-zinc-500"
                  }`}
                >
                  <ArrowDownCircle className="h-5 w-5" />
                  Debitar (-)
                </button>
              </div>
            </div>

            {/* MONTO Y CONCEPTO */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs sm:text-sm uppercase font-black text-amber-300 flex items-center gap-1.5">
                  <DollarSign className="h-4 w-4" /> Monto (Bs.):
                </Label>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="Ej. 5000.00"
                  value={montoStr}
                  onChange={(e) => setMontoStr(e.target.value)}
                  className="h-12 text-lg font-black bg-black border-2 border-amber-400/50 text-white px-3 rounded-xl"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label className="text-xs sm:text-sm uppercase font-black text-amber-300 flex items-center gap-1.5">
                  <FileText className="h-4 w-4" /> Concepto del Ajuste:
                </Label>
                <Input
                  type="text"
                  placeholder="Ej. Corrección cuadre carrera #5"
                  value={concepto}
                  onChange={(e) => setConcepto(e.target.value)}
                  className="h-12 text-base font-bold bg-black border-2 border-amber-400/50 text-white px-3 rounded-xl"
                  required
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full h-13 bg-amber-400 hover:bg-amber-300 text-black font-black uppercase tracking-wider text-base rounded-xl shadow-[0_0_20px_rgba(251,191,36,0.3)]"
            >
              <CheckCircle2 className="h-5 w-5 mr-2" />
              {submitting ? "Guardando en movimientos..." : "Registrar Ajuste en Movimientos"}
            </Button>
          </form>

          {/* HISTORIAL RECIENTE DE AJUSTES */}
          <div className="space-y-3 pt-4 border-t border-amber-400/25">
            <h2 className="text-base sm:text-lg font-black text-white">
              Últimos Ajustes Registrados ({(ultimosAjustesQ.data ?? []).length})
            </h2>

            {(ultimosAjustesQ.data ?? []).length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center border border-dashed border-zinc-800 rounded-xl">
                No hay ajustes recientes para mostrar.
              </p>
            ) : (
              <div className="space-y-2.5">
                {(ultimosAjustesQ.data ?? []).map((mov: any) => {
                  const pInfo = playersMap[mov.player_id];
                  const nombreJugador = pInfo?.display_name ?? pInfo?.email ?? mov.player_id;
                  const esPositivo = Number(mov.monto || 0) >= 0;
                  const fechaFmt = mov.created_at
                    ? new Date(mov.created_at).toLocaleString("es-VE", {
                        timeZone: "America/Caracas",
                      })
                    : "";

                  return (
                    <div
                      key={mov.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-black/90 p-3.5"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-black uppercase border ${
                              esPositivo
                                ? "bg-emerald-950 text-[#00ff66] border-[#00ff66]/40"
                                : "bg-rose-950 text-rose-300 border-rose-500/40"
                            }`}
                          >
                            {esPositivo ? "CRÉDITO (+)" : "DÉBITO (-)"}
                          </span>
                          <span className="text-sm font-black text-white truncate">
                            {nombreJugador}
                          </span>
                        </div>
                        <p className="text-sm text-slate-200 font-semibold break-words">
                          {mov.descripcion}
                        </p>
                        <p className="text-xs text-slate-400">📅 {fechaFmt}</p>
                      </div>

                      <div className="text-left sm:text-right shrink-0">
                        <span
                          className={`text-base sm:text-lg font-black ${
                            esPositivo ? "text-[#00ff66]" : "text-rose-400"
                          }`}
                        >
                          {esPositivo ? "+" : "-"}Bs. {bs(Math.abs(Number(mov.monto || 0)))}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
