/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Trophy, Calendar, DollarSign, Shield, RefreshCw, ArrowLeft } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dupleta")({
  component: DupletaView,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function DupletaView() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.userId || session?.profile?.id;

  const [fecha, setFecha] = useState(todayISO);
  const [hip, setHip] = useState("GP");
  const [c1, setC1] = useState<number>(5);
  const [c2, setC2] = useState<number>(8);
  const [precioFijo, setPrecioFijo] = useState<number>(100);

  // 1. Cargar hipódromos disponibles
  const hipQuery = useQuery({
    queryKey: ["dupleta-hips", fecha],
    queryFn: async () => {
      const { data: progs } = await supabase.from("programa").select("idhip").eq("fecha", fecha);
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (!ids.length) return [{ idhip: "GP", nomhip: "GULFSTREAM PARK" }];
      return ids.map((id) => ({ idhip: id, nomhip: id }));
    },
  });
  const hipodromos = hipQuery.data ?? [];

  useEffect(() => {
    if (!hip && hipodromos.length > 0) setHip(hipodromos[0].idhip);
  }, [hip, hipodromos]);

  const porcRet = 15;

  // 2. Buscar en dupletas_config el registro exacto
  const configQuery = useQuery({
    enabled: !!hip && !!fecha,
    queryKey: ["dupleta-config-exact", hip, fecha, c1, c2],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dupletas_config")
        .select("*")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .eq("carrera_1", c1)
        .eq("carrera_2", c2)
        .maybeSingle();

      if (error) console.error("Error consultando config:", error);
      return data;
    },
  });

  const dupletaConfig = configQuery.data;
  const precioDupletaActivo = Number(dupletaConfig?.precio_dupleta) || precioFijo;

  // Extraer y limpiar los idprog estrictamente como enteros
  const rawId1 = dupletaConfig?.idprog_1;
  const rawId2 = dupletaConfig?.idprog_2;
  const idProg1 = rawId1 ? Number(String(rawId1).split(":")[0]) : null;
  const idProg2 = rawId2 ? Number(String(rawId2).split(":")[0]) : null;

  // 3. Consultar detprog usando únicamente enteros limpios (con depuración por consola)
  const horsesQuery = useQuery({
    enabled: !!idProg1 && !!idProg2 && !isNaN(idProg1) && !isNaN(idProg2),
    queryKey: ["dupleta-horses-detprog-limpio", idProg1, idProg2],
    queryFn: async () => {
      console.log("🔍 [DETPROG QUERY] Buscando caballos para idprog_1:", idProg1, "e idprog_2:", idProg2);

      const [res1, res2] = await Promise.all([
        supabase.from("detprog").select("numero, ejemplar, retirado").eq("idprog", idProg1),
        supabase.from("detprog").select("numero, ejemplar, retirado").eq("idprog", idProg2),
      ]);

      const formatHorses = (list: any[]) =>
        (list ?? [])
          .map((item) => ({
            numero: Number(item.numero),
            nombre: item.ejemplar || "SIN NOMBRE",
            retirado: !!item.retirado,
          }))
          .sort((a, b) => a.numero - b.numero);

      return {
        caballosC1: formatHorses(res1.data ?? []),
        caballosC2: formatHorses(res2.data ?? []),
      };
    },
  });

  const { caballosC1, caballosC2 } = horsesQuery.data || { caballosC1: [], caballosC2: [] };

  // Apuestas realizadas
  const apuestasQuery = useQuery({
    enabled: !!dupletaConfig?.id,
    queryKey: ["dupleta-apuestas-lista", dupletaConfig?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("dupletas_apuestas")
        .select("*")
        .eq("dupleta_id", dupletaConfig.id);
      return data ?? [];
    },
  });
  const apuestas = apuestasQuery.data || [];

  // Saldo del usuario
  const userSaldoQuery = useQuery({
    enabled: !!userId,
    queryKey: ["user-saldo-dupleta", userId],
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("balance").eq("id", userId).single();
      return Number(data?.balance) || 0;
    },
  });
  const saldoActual = userSaldoQuery.data || 0;

  // Rol de admin
  const rolQuery = useQuery({
    enabled: !!userId,
    queryKey: ["user-rol-dupleta", userId],
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
      return (data ?? []).some((r) => r.role === "admin" || r.role === "superadmin");
    },
  });
  const isAdmin = rolQuery.data === true;

  // Botón Admin: Guardar Configuración y calcular idprog automáticamente
  const guardarConfigMutation = useMutation({
    mutationFn: async () => {
      const { data: progList, error: progErr } = await supabase
        .from("programa")
        .select("idprog, carrera")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .in("carrera", [Number(c1), Number(c2)]);

      if (progErr || !progList || progList.length < 2) {
        throw new Error("No se encontraron los IDs de programa para estas dos carreras.");
      }

      const progMap: Record<number, number> = {};
      progList.forEach((p) => {
        progMap[Number(p.carrera)] = Number(p.idprog);
      });

      const foundId1 = Number(progMap[Number(c1)]);
      const foundId2 = Number(progMap[Number(c2)]);

      const { data: existing } = await supabase
        .from("dupletas_config")
        .select("id")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .eq("carrera_1", c1)
        .eq("carrera_2", c2)
        .maybeSingle();

      if (existing?.id) {
        const { error } = await supabase
          .from("dupletas_config")
          .update({
            precio_dupleta: precioFijo,
            porc_retencion: porcRet,
            idprog_1: foundId1,
            idprog_2: foundId2,
          })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("dupletas_config").insert({
          fecha,
          idhip: hip,
          carrera_1: c1,
          carrera_2: c2,
          precio_dupleta: precioFijo,
          porc_retencion: porcRet,
          idprog_1: foundId1,
          idprog_2: foundId2,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("¡Dupleta abierta y vinculada con éxito!");
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  // RUTINA DE APUESTA: Inserta en dupletas_apuestas y debita saldo en profiles
  const apostarMutation = useMutation({
    mutationFn: async ({ num1, num2, retirado }: { num1: number; num2: number; retirado: boolean }) => {
      if (retirado) throw new Error("Este ejemplar está retirado.");
      if (!dupletaConfig?.id) throw new Error("El administrador debe abrir esta dupleta primero.");
      if (saldoActual < precioDupletaActivo) throw new Error("Saldo insuficiente para jugar.");

      console.log("🎲 [APUESTA] Insertando en dupletas_apuestas:", {
        dupleta_id: dupletaConfig.id,
        user_id: userId,
        caballo_c1: num1,
        caballo_c2: num2,
        monto: precioDupletaActivo,
      });

      const { error: errA } = await supabase.from("dupletas_apuestas").insert({
        dupleta_id: dupletaConfig.id,
        user_id: userId,
        caballo_c1: num1,
        caballo_c2: num2,
        monto: precioDupletaActivo,
      });
      if (errA) throw errA;

      const { error: errBal } = await supabase
        .from("profiles")
        .update({ balance: saldoActual - precioDupletaActivo })
        .eq("id", userId);
      if (errBal) throw errBal;
    },
    onSuccess: () => {
      toast.success(`¡Dupleta jugada con éxito! Bs. ${precioDupletaActivo.toFixed(2)} debitados.`);
      queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista"] });
      queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
    },
    onError: (e: any) => {
      console.error("❌ [ERROR APUESTA]:", e);
      toast.error(e.message);
    },
  });

  const montoTotalJugado = apuestas.reduce((acc, a) => acc + Number(a.monto), 0);
  const montoRetenido = (montoTotalJugado * porcRet) / 100;
  const premioTotal = montoTotalJugado - montoRetenido;

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-2 sm:px-4 pb-24">
      <div className="mx-auto w-full max-w-6xl space-y-4 pt-4">
        
        {/* BOTÓN VOLVER Y SALDO */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/carreras"
            className="h-10 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-emerald-500 font-extrabold text-xs flex items-center gap-2 shadow-md transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
          </Link>
          <span className="text-xs font-bold text-[#00ff66]">SALDO: Bs. {saldoActual.toLocaleString("es-VE")}</span>
        </div>

        {/* MARCADORES */}
        <div className="grid grid-cols-3 gap-2 bg-[#060a08] border-2 border-emerald-500/40 p-3 rounded-2xl text-center shadow-lg">
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-bold">MONTO JUGADO</span>
            <span className="text-sm sm:text-lg font-black text-white">Bs. {montoTotalJugado.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-bold">{porcRet}% RETENIDO</span>
            <span className="text-sm sm:text-lg font-black text-amber-400">Bs. {montoRetenido.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-slate-400 block font-bold">PREMIO ESTIMADO</span>
            <span className="text-sm sm:text-lg font-black text-[#00ff66]">Bs. {premioTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
          </div>
        </div>

        {/* CONTROLES */}
        <div className="bg-[#060a08] border border-emerald-500/30 p-3 rounded-2xl grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
          <div>
            <label className="text-[10px] uppercase text-slate-400 font-bold block">Fecha</label>
            <Input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className="bg-black border-emerald-500/40 text-[#00ff66] h-10 text-xs font-bold" />
          </div>
          <div>
            <label className="text-[10px] uppercase text-slate-400 font-bold block">Hipódromo</label>
            <select value={hip} onChange={(e) => setHip(e.target.value)} className="w-full bg-black border border-emerald-500/40 text-[#00ff66] h-10 rounded-md px-2 text-xs font-bold">
              {hipodromos.map((h) => (
                <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <div>
              <label className="text-[10px] uppercase text-slate-400 font-bold block">1ra Válida (Filas)</label>
              <Input type="number" value={c1} onChange={(e) => setC1(Number(e.target.value))} className="bg-black border-emerald-500/40 text-[#00ff66] h-10 text-xs text-center font-bold" />
            </div>
            <div>
              <label className="text-[10px] uppercase text-slate-400 font-bold block">2da Válida (Cols)</label>
              <Input type="number" value={c2} onChange={(e) => setC2(Number(e.target.value))} className="bg-black border-emerald-500/40 text-[#00ff66] h-10 text-xs text-center font-bold" />
            </div>
          </div>
          {isAdmin ? (
            <div className="space-y-1">
              <label className="text-[10px] uppercase text-amber-400 font-bold block">Precio Dupleta (Bs.)</label>
              <div className="flex gap-1">
                <Input type="number" value={precioFijo} onChange={(e) => setPrecioFijo(Number(e.target.value))} className="bg-black border-amber-400 text-amber-300 h-10 text-xs font-bold" />
                <Button onClick={() => guardarConfigMutation.mutate()} className="bg-amber-500 text-black font-black text-xs h-10">Abrir / Guardar</Button>
              </div>
            </div>
          ) : (
            <div className="text-center bg-black/60 p-2 rounded-xl border border-amber-400/40">
              <span className="text-[10px] uppercase text-amber-400 font-bold block">PRECIO DUPLETA</span>
              <span className="text-lg font-black text-amber-300">Bs. {precioDupletaActivo.toLocaleString("es-VE")}</span>
            </div>
          )}
        </div>

        {/* MATRIZ / GRID DE DUPLETA */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300 px-1">
            <span>🏁 CARRERA {c1}ª (Filas) vs CARRERA {c2}ª (Columnas) — Blindado y Limpio</span>
          </div>

          <div className="overflow-x-auto rounded-2xl border-2 border-emerald-500/40 bg-black p-2">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="p-2 border border-emerald-900 bg-emerald-950/60 text-[#00ff66] font-black uppercase w-28 text-left">
                    C{c1} \ C{c2}
                  </th>
                  {caballosC2.map((h2) => (
                    <th key={h2.numero} className="p-2 border border-emerald-900 bg-emerald-950/40 text-center min-w-[90px]">
                      <div className="font-black text-amber-400 text-sm">#{h2.numero}</div>
                      <div className="text-[10px] font-bold truncate text-slate-100 max-w-[90px]">{h2.nombre}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {caballosC1.map((h1) => (
                  <tr key={h1.numero}>
                    <td className="p-2 border border-emerald-900 bg-emerald-950/40 font-bold">
                      <div className="font-black text-amber-400 text-sm">#{h1.numero}</div>
                      <div className="text-[10px] font-bold truncate text-slate-100 max-w-[110px]">{h1.nombre}</div>
                    </td>
                    {caballosC2.map((h2) => {
                      const isRetirado = h1.retirado || h2.retirado;
                      const miApuesta = apuestas.find((a) => a.caballo_c1 === h1.numero && a.caballo_c2 === h2.numero && a.user_id === userId);
                      const alguienJugo = apuestas.find((a) => a.caballo_c1 === h1.numero && a.caballo_c2 === h2.numero);

                      let cellBg = "bg-zinc-950 hover:bg-zinc-900 text-slate-300";
                      let cellText = `#${h1.numero}-${h2.numero}`;

                      if (isRetirado) {
                        cellBg = "bg-rose-950/80 border-rose-600 text-rose-300 cursor-not-allowed";
                        cellText = "RETIRADO";
                      } else if (miApuesta) {
                        cellBg = "bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.7)] font-black";
                        cellText = session?.profile?.display_name?.split(" ")[0] || "TÚ";
                      } else if (alguienJugo) {
                        cellBg = "bg-emerald-900/60 text-emerald-300";
                        cellText = "OCUPADO";
                      }

                      return (
                        <td key={h2.numero} className="p-1 border border-emerald-900/50 text-center">
                          <button
                            type="button"
                            disabled={isRetirado || apostarMutation.isPending}
                            onClick={() => apostarMutation.mutate({ num1: h1.numero, num2: h2.numero, retirado: isRetirado })}
                            className={`w-full h-14 rounded-xl border flex flex-col items-center justify-center p-1 transition-all ${cellBg}`}
                          >
                            <span className="text-[10px] font-bold uppercase">{cellText}</span>
                            {!miApuesta && !isRetirado && <span className="text-[9px] opacity-70">Bs. {precioDupletaActivo}</span>}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </main>
  );
}
