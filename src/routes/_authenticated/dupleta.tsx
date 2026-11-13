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
import { Trophy, Calendar, DollarSign, Shield, RefreshCw, ArrowLeft, Printer, MessageCircle, Award, CheckCircle, Lock } from "lucide-react";

export const Route = createFileRoute("/_authenticated/dupleta")({
  head: () => ({ meta: [
    { title: "Dupleta | Softhípico" },
    { name: "description", content: "Carreras, ejemplares y jugadas de Dupleta en Softhípico." },
    { property: "og:title", content: "Dupleta | Softhípico" },
    { property: "og:description", content: "Consulta las válidas y combinaciones de Dupleta." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: DupletaView,
});

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function seleccionarValidas(carreras: number[], c1: number, c2: number) {
  const disponibles = [...new Set(carreras)].filter(n => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  const primera = disponibles.includes(c1) ? c1 : disponibles[0] ?? 0;
  const segunda = disponibles.includes(c2) && c2 !== primera ? c2 : disponibles.find(n => n !== primera) ?? 0;
  return { c1: primera, c2: segunda };
}

function DupletaView() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.userId || session?.profile?.id;
  const banqueroIdUsuario = session?.profile?.banquero_id || null;

  const [fecha, setFecha] = useState(todayISO);
  const [hip, setHip] = useState("GP");
  const [c1, setC1] = useState<number>(5);
  const [c2, setC2] = useState<number>(8);
  const [precioFijo, setPrecioFijo] = useState<number>(100);
  const [ticketModal, setTicketModal] = useState<any | null>(null);

  const [showPremiacionModal, setShowPremiacionModal] = useState(false);

  // 1. Cargar hipódromos disponibles
  const hipQuery = useQuery({
    queryKey: ["dupleta-hips", fecha],
    queryFn: async () => {
      const { data: progs, error } = await supabase.from("programa").select("idhip, carrera").eq("fecha", fecha);
      if (error) throw error;
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      return ids.map((id) => ({ idhip: id, nomhip: id, carreras: (progs ?? []).filter(p => p.idhip === id).map(p => Number(p.carrera)) }));
    },
  });
  const hipodromos = hipQuery.data ?? [];

  useEffect(() => {
    if (!hipQuery.data) return;
    const seleccionado = hipodromos.find(h => h.idhip === hip) ?? hipodromos[0];
    if (!seleccionado) { setHip(""); setC1(0); setC2(0); return; }
    const validas = seleccionarValidas(seleccionado.carreras, c1, c2);
    if (hip !== seleccionado.idhip) setHip(seleccionado.idhip);
    if (c1 !== validas.c1) setC1(validas.c1);
    if (c2 !== validas.c2) setC2(validas.c2);
  }, [hipQuery.data, hip, c1, c2]);

  const porcRet = 15;

  // Rol de admin
  const rolQuery = useQuery({
    enabled: !!userId,
    queryKey: ["user-rol-dupleta", userId],
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
      return (data ?? []).some((r) => r.role === "admin" || r.role === "superadmin");
    },
  });
  const isAdmin = rolQuery.role === true || rolQuery.data === true;

  // 4. Configuración de dupleta
  const configQuery = useQuery({
    enabled: !!hip && !!fecha && !!c1 && !!c2,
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
      if (error) throw error;
      return data;
    },
  });

  const dupletaConfig = configQuery.data;
  const precioDupletaActivo = Number(dupletaConfig?.precio_dupleta) || precioFijo;

  const ganadorC1 = dupletaConfig?.caballo_ganador_1 !== null && dupletaConfig?.caballo_ganador_1 !== undefined ? Number(dupletaConfig.caballo_ganador_1) : null;
  const ganadorC2 = dupletaConfig?.caballo_ganador_2 !== null && dupletaConfig?.caballo_ganador_2 !== undefined ? Number(dupletaConfig.caballo_ganador_2) : null;

  // 2. Buscar IDs de programa y estado de bloqueo
  const progIdsQuery = useQuery({
    enabled: !!hip && !!fecha && !!c1 && !!c2,
    queryKey: ["dupleta-prog-ids-direct", hip, fecha, c1, c2],
    queryFn: async () => {
      const { data: progList, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, bloquea_ok")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .in("carrera", [Number(c1), Number(c2)]);

      if (error) throw error;

      const progMap: Record<number, number> = {};
      let cerrada = false;

      (progList ?? []).forEach((p) => {
        progMap[Number(p.carrera)] = Number(p.idprog);
        if (p.bloquea_ok) cerrada = true;
      });

      return {
        idProg1: progMap[Number(c1)] ?? null,
        idProg2: progMap[Number(c2)] ?? null,
        carreraCerrada: cerrada,
      };
    },
  });

  const { idProg1, idProg2, carreraCerrada } = progIdsQuery.data || { 
    idProg1: null, 
    idProg2: null, 
    carreraCerrada: false 
  };

  // 3. Consultar caballos de detprog
  const horsesQuery = useQuery({
    enabled: !!idProg1 && !!idProg2,
    queryKey: ["dupleta-horses-unificada-v2", idProg1, idProg2],
    queryFn: async () => {
      const { data: allHorses, error } = await supabase
        .from("detprog")
        .select("idprog, numero:nroejem, ejemplar:nombreeje, retirado:ret_ok")
        .in("idprog", [idProg1, idProg2]);

      if (error) {
        console.error("Error en detprog unificado:", error);
        throw error;
      }

      const formatHorses = (list: any[]) =>
        (list ?? [])
          .map((item) => ({
            numero: Number(item.numero),
            nombre: item.ejemplar || "SIN NOMBRE",
            retirado: Boolean(item.retirado),
          }))
          .sort((a, b) => a.numero - b.numero);

      const lista1 = (allHorses ?? []).filter((h) => Number(h.idprog) === Number(idProg1));
      const lista2 = (allHorses ?? []).filter((h) => Number(h.idprog) === Number(idProg2));

      return {
        caballosC1: formatHorses(lista1),
        caballosC2: formatHorses(lista2),
      };
    },
  });

  const { caballosC1, caballosC2 } = horsesQuery.data || { caballosC1: [], caballosC2: [] };

  // Apuestas realizadas
  const apuestasQuery = useQuery({
    enabled: !!dupletaConfig?.id,
    queryKey: ["dupleta-apuestas-lista-limpia", dupletaConfig?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dupletas_apuestas")
        .select("*")
        .eq("dupleta_id", dupletaConfig.id);
      if (error) {
        console.error("Error cargando apuestas:", error);
        return [];
      }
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

  // SUSCRIPCIÓN EN TIEMPO REAL
  useEffect(() => {
    const channel = supabase
      .channel("dupleta-realtime-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "dupletas_apuestas" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dupletas_config" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "programa" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-prog-ids-direct"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
        queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  // REEMBOLSO AUTOMÁTICO RETIRADOS
  useEffect(() => {
    if (!apuestas.length || (!caballosC1.length && !caballosC2.length)) return;

    const procesarRetirados = async () => {
      const retiradosC1Set = new Set(caballosC1.filter(h => h.retirado).map(h => h.numero));
      const retiradosC2Set = new Set(caballosC2.filter(h => h.retirado).map(h => h.numero));

      for (const ap of apuestas) {
        const esRetirado1 = retiradosC1Set.has(Number(ap.caballo_c1));
        const esRetirado2 = retiradosC2Set.has(Number(ap.caballo_c2));

        if (esRetirado1 || esRetirado2) {
          const { error: errDel } = await supabase.from("dupletas_apuestas").delete().eq("id", ap.id);
          if (errDel) continue;

          const { data: profData } = await supabase.from("profiles").select("balance").eq("id", ap.user_id).single();
          const saldoAnterior = Number(profData?.balance) || 0;
          const montoReembolso = Number(ap.monto);

          await supabase.from("profiles").update({ balance: saldoAnterior + montoReembolso }).eq("id", ap.user_id);

          await supabase.from("movimientos").insert({
            player_id: ap.user_id,
            banquero_id: banqueroIdUsuario || null,
            tipo: "reembolso",
            monto: montoReembolso,
            descripcion: `Reembolso Dupleta por Retirado C${c1}(#${ap.caballo_c1}) x C${c2}(#${ap.caballo_c2}) [${hip} - ${fecha}]`,
            created_at: new Date().toISOString(),
          });

          toast.info(`Se reembolsó Bs. ${montoReembolso} por ejemplar retirado en Dupleta.`);
          queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
          queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
        }
      }
    };

    procesarRetirados();
  }, [apuestas, caballosC1, caballosC2]);

  const actualizarGanadoresMutation = useMutation({
    mutationFn: async ({ g1, g2 }: { g1: number | null; g2: number | null }) => {
      if (!dupletaConfig?.id) throw new Error("No hay configuración de dupleta guardada.");
      const { error } = await supabase
        .from("dupletas_config")
        .update({
          caballo_ganador_1: g1,
          caballo_ganador_2: g2,
        })
        .eq("id", dupletaConfig.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
    },
    onError: (e: any) => toast.error("Error al guardar ganador: " + e.message),
  });

  const guardarConfigMutation = useMutation({
    mutationFn: async () => {
      if (!idProg1 || !idProg2) {
        throw new Error("No se pudieron resolver los IDs de programa para guardar la configuración.");
      }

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
            idprog_1: idProg1,
            idprog_2: idProg2,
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
          idprog_1: idProg1,
          idprog_2: idProg2,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("¡Dupleta abierta y guardada con éxito!");
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const cerrarDupletaMutation = useMutation({
    mutationFn: async () => {
      if (!idProg1 || !idProg2) throw new Error("Programas no encontrados.");
      const { error } = await supabase
        .from("programa")
        .update({ bloquea_ok: true })
        .in("idprog", [idProg1, idProg2]);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("🔒 ¡Dupleta cerrada correctamente!");
      queryClient.invalidateQueries({ queryKey: ["dupleta-prog-ids-direct"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const apostarMutation = useMutation({
    mutationFn: async ({ num1, num2, retirado, nom1, nom2 }: { num1: number; num2: number; retirado: boolean; nom1: string; nom2: string }) => {
      if (carreraCerrada) throw new Error("Esta dupleta ya se encuentra cerrada.");
      if (retirado) throw new Error("Este ejemplar o combinación está retirada.");
      if (!dupletaConfig?.id) throw new Error("El administrador debe abrir/guardar esta dupleta primero.");
      
      const yaOcupada = apuestas.some((a) => Number(a.caballo_c1) === Number(num1) && Number(a.caballo_c2) === Number(num2));
      if (yaOcupada) {
        throw new Error("¡Esta combinación ya fue comprada por otro jugador!");
      }

      if (saldoActual < precioDupletaActivo) throw new Error("Saldo insuficiente para jugar.");

      const { error: errA } = await supabase.from("dupletas_apuestas").insert({
        dupleta_id: dupletaConfig.id,
        user_id: userId,
        caballo_c1: num1,
        caballo_c2: num2,
        monto: precioDupletaActivo,
      });
      if (errA) throw errA;

      await supabase.from("movimientos").insert({
        player_id: userId,
        banquero_id: banqueroIdUsuario || null,
        tipo: "jugada",
        monto: precioDupletaActivo,
        descripcion: `Compra Dupleta C${c1}(#${num1}) x C${c2}(#${num2}) [${hip} - ${fecha}]`,
        created_at: new Date().toISOString(),
      });

      const { error: errBal } = await supabase
        .from("profiles")
        .update({ balance: saldoActual - precioDupletaActivo })
        .eq("id", userId);
      if (errBal) throw errBal;

      return { num1, num2, nom1, nom2, monto: precioDupletaActivo };
    },
    onSuccess: (data) => {
      toast.success(`¡Dupleta comprada con éxito! Bs. ${precioDupletaActivo.toFixed(2)} debitados.`);
      queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
      queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
      setTicketModal(data);
    },
    onError: (e: any) => {
      toast.error(e.message);
    },
  });

  const acreditarPremioMutation = useMutation({
    mutationFn: async ({ ganadorUserId, montoPremio }: { ganadorUserId: string; montoPremio: number }) => {
      const { data: profileData } = await supabase.from("profiles").select("balance").eq("id", ganadorUserId).single();
      const saldoGanador = Number(profileData?.balance) || 0;

      const { error: errBal } = await supabase
        .from("profiles")
        .update({ balance: saldoGanador + montoPremio })
        .eq("id", ganadorUserId);
      if (errBal) throw errBal;

      const { error: errMov } = await supabase.from("movimientos").insert({
        player_id: ganadorUserId,
        banquero_id: banqueroIdUsuario || null,
        tipo: "premio",
        monto: montoPremio,
        descripcion: `Premio Acertado Dupleta C${c1}xC${c2} [${hip} - ${fecha}]`,
        created_at: new Date().toISOString(),
      });
      if (errMov) {
        await supabase.from("movimientos").insert({
          player_id: ganadorUserId,
          banquero_id: banqueroIdUsuario || null,
          tipo: "reembolso",
          monto: montoPremio,
          descripcion: `Premio Acertado Dupleta C${c1}xC${c2} [${hip} - ${fecha}]`,
          created_at: new Date().toISOString(),
        });
      }
    },
    onSuccess: () => {
      toast.success("¡Premio acreditado exitosamente y registrado en movimientos!");
      setShowPremiacionModal(false);
      queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
      queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
    },
    onError: (e: any) => {
      toast.error("Error al acreditar premio: " + e.message);
    },
  });

  const montoTotalJugado = apuestas.reduce((acc, a) => acc + Number(a.monto), 0);
  const montoRetenido = (montoTotalJugado * porcRet) / 100;
  const premioTotal = montoTotalJugado - montoRetenido;

  const apuestasGanadoras = (ganadorC1 !== null && ganadorC2 !== null)
    ? apuestas.filter((a) => Number(a.caballo_c1) === Number(ganadorC1) && Number(a.caballo_c2) === Number(ganadorC2))
    : [];

  const errorCarga = hipQuery.error || configQuery.error || progIdsQuery.error || horsesQuery.error;
  const cargando = hipQuery.isLoading || configQuery.isLoading || progIdsQuery.isLoading || horsesQuery.isLoading;

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-2 sm:px-4 pb-24">
      <div className="mx-auto w-full max-w-6xl space-y-4 pt-4">
        
        {/* NOTA INFORMATIVA */}
        <div className="bg-amber-950/40 border-2 border-amber-500/60 p-3 rounded-2xl text-amber-300 text-xs font-bold text-center shadow-md">
          ⚠️ <strong className="text-amber-400">NOTA IMPORTANTE:</strong> Caballo ganador es el que pase la raya en 1er lugar y se acredita el premio al aceptar los ganadores en las dos válidas.
        </div>

        {/* BARRA SUPERIOR: VOLVER, BOTÓN GANADORES AL LADO Y SALDO */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to="/carreras"
              className="h-12 px-5 rounded-xl border border-zinc-700 bg-black/90 text-zinc-200 hover:text-white hover:border-emerald-500 font-extrabold text-sm flex items-center gap-2 shadow-md transition-all"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
            </Link>

            {/* BOTÓN DE GANADORES UBICADO AL LADO DE VOLVER A CARRERAS */}
            {ganadorC1 !== null && ganadorC2 !== null && (
              <Button
                onClick={() => setShowPremiacionModal(true)}
                className="bg-amber-500 hover:bg-amber-400 text-black font-black text-xs h-12 px-4 shadow-[0_0_15px_rgba(245,158,11,0.5)] animate-pulse"
              >
                <Award className="h-5 w-5 mr-1" /> {isAdmin ? "Ver Ganadores / Acreditar" : "🏆 Ver Ganadores"}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isAdmin && (
              <Button
                onClick={() => cerrarDupletaMutation.mutate()}
                disabled={carreraCerrada || cerrarDupletaMutation.isPending}
                className={`font-black text-xs h-12 px-4 shadow-md ${carreraCerrada ? 'bg-red-950 text-red-300 border border-red-500' : 'bg-rose-600 hover:bg-rose-500 text-white'}`}
              >
                <Lock className="h-4 w-4 mr-1" /> {carreraCerrada ? "DUPLETA CERRADA" : "CERRAR REMATE"}
              </Button>
            )}
            <div className="bg-emerald-950/60 border border-emerald-500/50 px-4 py-2 rounded-xl text-right">
              <span className="text-[10px] uppercase text-emerald-400 block font-bold">SALDO DISPONIBLE</span>
              <span className="text-lg font-black text-[#00ff66]">Bs. {saldoActual.toLocaleString("es-VE")}</span>
            </div>
          </div>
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
        <div className="bg-[#060a08] border border-emerald-500/30 p-4 rounded-2xl grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
          <div>
            <label className="text-xs uppercase text-emerald-400 font-black block mb-1">Fecha</label>
            <Input 
              type="date" 
              value={fecha} 
              disabled={!isAdmin} 
              onChange={(e) => setFecha(e.target.value)} 
              className="bg-black border-emerald-500/60 text-[#00ff66] h-12 text-sm font-black disabled:opacity-90 disabled:cursor-not-allowed" 
            />
          </div>
          <div>
            <label className="text-xs uppercase text-emerald-400 font-black block mb-1">Hipódromo</label>
            <select 
              value={hip} 
              disabled={!isAdmin} 
              onChange={(e) => setHip(e.target.value)} 
              className="w-full bg-black border border-emerald-500/60 text-[#00ff66] h-12 rounded-md px-3 text-sm font-black disabled:opacity-90 disabled:cursor-not-allowed"
            >
              {hipodromos.map((h) => (
                <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs uppercase text-emerald-400 font-black block mb-1">1ra Válida</label>
              <Input 
                type="number" 
                value={c1} 
                disabled={!isAdmin} 
                onChange={(e) => setC1(Number(e.target.value))} 
                className="bg-black border-emerald-500/60 text-[#00ff66] h-12 text-base text-center font-black disabled:opacity-90 disabled:cursor-not-allowed" 
              />
            </div>
            <div>
              <label className="text-xs uppercase text-emerald-400 font-black block mb-1">2da Válida</label>
              <Input 
                type="number" 
                value={c2} 
                disabled={!isAdmin} 
                onChange={(e) => setC2(Number(e.target.value))} 
                className="bg-black border-emerald-500/60 text-[#00ff66] h-12 text-base text-center font-black disabled:opacity-90 disabled:cursor-not-allowed" 
              />
            </div>
          </div>
          {isAdmin ? (
            <div className="space-y-1">
              <label className="text-xs uppercase text-amber-400 font-black block mb-1">Precio Dupleta (Bs.)</label>
              <div className="flex gap-2">
                <Input type="number" value={precioFijo} onChange={(e) => setPrecioFijo(Number(e.target.value))} className="bg-black border-amber-400 text-amber-300 h-12 text-sm font-black" />
                <Button onClick={() => guardarConfigMutation.mutate()} className="bg-amber-500 text-black font-black text-xs h-12 px-4">Abrir / Guardar</Button>
              </div>
            </div>
          ) : (
            <div className="text-center bg-black/80 p-3 rounded-xl border border-amber-400/50">
              <span className="text-[10px] uppercase text-amber-400 font-bold block">PRECIO DUPLETA</span>
              <span className="text-xl font-black text-amber-300">Bs. {precioDupletaActivo.toLocaleString("es-VE")}</span>
            </div>
          )}
        </div>

        {/* MATRIZ / GRID DE DUPLETA */}
        <div className="space-y-2">
          {errorCarga ? (
            <p role="alert">No se pudo cargar la dupleta: {errorCarga.message}</p>
          ) : cargando ? (
            <p role="status">Cargando dupleta…</p>
          ) : !hipodromos.length ? (
            <p role="status">No hay carreras programadas para esta fecha.</p>
          ) : !idProg1 || !idProg2 ? (
            <p role="status">Se necesitan dos carreras programadas para cargar la dupleta.</p>
          ) : !caballosC1.length || !caballosC2.length ? (
            <p role="status">No hay ejemplares registrados en una de las válidas seleccionadas.</p>
          ) : null}
          <div className="flex items-center justify-between text-xs font-bold text-slate-300 px-1">
            <span>🏁 CARRERA {c1}ª (Filas) vs CARRERA {c2}ª (Columnas) {isAdmin ? "— [ADMIN: Haz clic en el nombre para asignar 🏆 Ganador]" : carreraCerrada ? "— 🔒 [CARRERA CERRADA]" : ""}</span>
          </div>

          <div className="overflow-x-auto rounded-2xl border-2 border-emerald-500/40 bg-black p-2">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr>
                  <th className="p-2 border border-emerald-900 bg-emerald-950/60 text-[#00ff66] font-black uppercase w-28 text-left">
                    C{c1} \ C{c2}
                  </th>
                  {caballosC2.map((h2) => {
                    const esGanador2 = ganadorC2 === h2.numero;
                    return (
                      <th 
                        key={h2.numero} 
                        className={`p-2 border border-emerald-900 text-center min-w-[90px] ${h2.retirado ? 'bg-rose-950/90 text-rose-300' : esGanador2 ? 'bg-amber-900/80 border-amber-400 text-amber-300 animate-pulse' : 'bg-emerald-950/40'}`}
                      >
                        <div className={`font-black text-sm ${h2.retirado ? 'text-rose-400 line-through' : 'text-amber-400'}`}>#{h2.numero}</div>
                        <div 
                          onClick={() => {
                            if (isAdmin && !h2.retirado) {
                              const nuevoG2 = esGanador2 ? null : h2.numero;
                              actualizarGanadoresMutation.mutate({ g1: ganadorC1, g2: nuevoG2 });
                              toast.success(esGanador2 ? `Se quitó el trofeo de C${c2}` : `🏆 ¡Caballo #${h2.numero} marcado como GANADOR en C${c2}!`);
                            }
                          }}
                          className={`text-[10px] font-bold truncate max-w-[90px] ${isAdmin && !h2.retirado ? 'cursor-pointer hover:underline' : ''} ${h2.retirado ? 'text-rose-200' : esGanador2 ? 'text-amber-300 font-black text-xs' : 'text-slate-100'}`}
                          title={isAdmin ? "Haz clic para marcar/desmarcar ganador" : ""}
                        >
                          {h2.retirado ? 'RETIRADO' : `${esGanador2 ? '🏆 ' : ''}${h2.nombre}`}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {caballosC1.map((h1) => {
                  const esGanador1 = ganadorC1 === h1.numero;
                  return (
                    <tr key={h1.numero}>
                      <td 
                        className={`p-2 border border-emerald-900 font-bold ${h1.retirado ? 'bg-rose-950/90 text-rose-300' : esGanador1 ? 'bg-amber-900/80 border-amber-400 text-amber-300 animate-pulse' : 'bg-emerald-950/40'}`}
                      >
                        <div className={`font-black text-sm ${h1.retirado ? 'text-rose-400 line-through' : 'text-amber-400'}`}>#{h1.numero}</div>
                        <div 
                          onClick={() => {
                            if (isAdmin && !h1.retirado) {
                              const nuevoG1 = esGanador1 ? null : h1.numero;
                              actualizarGanadoresMutation.mutate({ g1: nuevoG1, g2: ganadorC2 });
                              toast.success(esGanador1 ? `Se quitó el trofeo de C${c1}` : `🏆 ¡Caballo #${h1.numero} marcado como GANADOR en C${c1}!`);
                            }
                          }}
                          className={`text-[10px] font-bold truncate max-w-[110px] ${isAdmin && !h1.retirado ? 'cursor-pointer hover:underline' : ''} ${h1.retirado ? 'text-rose-200' : esGanador1 ? 'text-amber-300 font-black text-xs' : 'text-slate-100'}`}
                          title={isAdmin ? "Haz clic para marcar/desmarcar ganador" : ""}
                        >
                          {h1.retirado ? 'RETIRADO' : `${esGanador1 ? '🏆 ' : ''}${h1.nombre}`}
                        </div>
                      </td>
                      {caballosC2.map((h2) => {
                        const isRetirado = h1.retirado || h2.retirado;
                        const miApuesta = apuestas.find((a) => Number(a.caballo_c1) === h1.numero && Number(a.caballo_c2) === h2.numero && a.user_id === userId);
                        const alguienJugo = apuestas.find((a) => Number(a.caballo_c1) === h1.numero && Number(a.caballo_c2) === h2.numero);

                        const esFilaGanadora = ganadorC1 === h1.numero;
                        const esColumnaGanadora = ganadorC2 === h2.numero;
                        const esCeldaGanadora = esFilaGanadora && esColumnaGanadora;

                        let cellBg = "bg-zinc-950 hover:bg-zinc-900 text-slate-300";
                        let cellText = `#${h1.numero}-${h2.numero}`;
                        let subText = `Bs. ${precioDupletaActivo.toLocaleString("es-VE")}`;

                        if (isRetirado) {
                          cellBg = "bg-rose-950/90 border-rose-600 text-rose-300 cursor-not-allowed";
                          cellText = "RETIRADO";
                          subText = "";
                        } else if (esCeldaGanadora) {
                          cellBg = "bg-amber-500 text-black shadow-[0_0_20px_rgba(245,158,11,0.8)] font-black animate-pulse";
                          cellText = "GANADOR";
                          subText = alguienJugo ? `Bs. ${Number(alguienJugo.monto).toLocaleString("es-VE")}` : "";
                        } else if (miApuesta) {
                          cellBg = "bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.7)] font-black";
                          cellText = "COMPRADO (TÚ)";
                          subText = `Bs. ${Number(miApuesta.monto).toLocaleString("es-VE")}`;
                        } else if (alguienJugo) {
                          cellBg = "bg-emerald-900/60 text-emerald-300 cursor-not-allowed";
                          cellText = "OCUPADO";
                          subText = `Bs. ${Number(alguienJugo.monto).toLocaleString("es-VE")}`;
                        }

                        return (
                          <td 
                            key={h2.numero} 
                            className={`p-1 border text-center ${esFilaGanadora || esColumnaGanadora ? 'border-amber-400 bg-amber-950/30' : 'border-emerald-900/50'}`}
                          >
                            <button
                              type="button"
                              disabled={carreraCerrada || isRetirado || !!alguienJugo || apostarMutation.isPending}
                              onClick={() => apostarMutation.mutate({ num1: h1.numero, num2: h2.numero, retirado: isRetirado, nom1: h1.nombre, nom2: h2.nombre })}
                              className={`w-full h-14 rounded-xl border flex flex-col items-center justify-center p-1 transition-all ${cellBg}`}
                            >
                              <span className="text-[10px] font-bold uppercase truncate max-w-[85px]">{cellText}</span>
                              {subText && <span className="text-[8px] truncate max-w-[85px] font-bold opacity-90">{subText}</span>}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      {/* MODAL TICKET */}
      {ticketModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#060a08] border-2 border-[#00ff66] p-6 rounded-2xl max-w-sm w-full space-y-4 text-center shadow-[0_0_25px_rgba(0,255,102,0.4)]">
            <h3 className="text-lg font-black text-[#00ff66] uppercase">🎟️ TICKET DE DUPLETA</h3>
            <div className="bg-black p-4 rounded-xl border border-emerald-500/40 text-xs text-left space-y-2 font-mono">
              <p className="text-zinc-300"><strong>Fecha:</strong> {fecha}</p>
              <p className="text-zinc-300"><strong>Hipódromo:</strong> {hip}</p>
              <p className="text-amber-400"><strong>1ra Válida (C{c1}):</strong> #{ticketModal.num1} - {ticketModal.nom1}</p>
              <p className="text-amber-400"><strong>2da Válida (C{c2}):</strong> #{ticketModal.num2} - {ticketModal.nom2}</p>
              <p className="text-[#00ff66] font-black text-sm"><strong>Monto:</strong> Bs. {ticketModal.monto.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button 
                onClick={() => window.print()} 
                className="bg-emerald-600 hover:bg-emerald-500 text-black font-black text-xs flex items-center justify-center gap-2 h-10"
              >
                <Printer className="h-4 w-4" /> Imprimir
              </Button>
              <Button 
                onClick={() => {
                  const texto = encodeURIComponent(`🎟️ *TICKET DE DUPLETA* 🎟️\n📅 Fecha: ${fecha}\n🏟️ Hipódromo: ${hip}\n🐎 C${c1}: #${ticketModal.num1} (${ticketModal.nom1})\n🐎 C${c2}: #${ticketModal.num2} (${ticketModal.nom2})\n💰 Monto: Bs. ${ticketModal.monto}`);
                  window.open(`https://wa.me/?text=${texto}`, '_blank');
                }} 
                className="bg-[#25D366] hover:bg-[#20ba5a] text-black font-black text-xs flex items-center justify-center gap-2 h-10"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </Button>
            </div>
            <Button 
              onClick={() => setTicketModal(null)} 
              variant="outline" 
              className="w-full border-zinc-700 text-zinc-300 hover:text-white h-10 text-xs font-bold"
            >
              Cerrar
            </Button>
          </div>
        </div>
      )}

      {/* MODAL DE PREMIACIÓN */}
      {showPremiacionModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#060a08] border-2 border-amber-500 p-6 rounded-2xl max-w-lg w-full space-y-4 shadow-[0_0_30px_rgba(245,158,11,0.5)]">
            <div className="flex items-center justify-between border-b border-amber-500/40 pb-3">
              <h3 className="text-base font-black text-amber-400 uppercase flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" /> Resultados y Premiación Dupleta
              </h3>
              <button onClick={() => setShowPremiacionModal(false)} className="text-zinc-400 hover:text-white font-bold text-sm">✕</button>
            </div>

            <div className="space-y-2 text-xs font-mono">
              <div className="bg-black p-3 rounded-xl border border-amber-500/30">
                <p className="text-amber-300 font-bold">🏆 Ganador 1ra Válida (C{c1}): #{ganadorC1}</p>
                <p className="text-amber-300 font-bold">🏆 Ganador 2da Válida (C{c2}): #{ganadorC2}</p>
                <p className="text-[#00ff66] font-bold mt-1">💰 Pozo / Premio Estimado: Bs. {premioTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</p>
              </div>

              <div className="space-y-1">
                <span className="text-[11px] uppercase text-zinc-400 font-bold block">Jugadores Acertados (Ganadores):</span>
                {apuestasGanadoras.length === 0 ? (
                  <div className="p-4 text-center text-rose-400 bg-rose-950/40 rounded-xl border border-rose-800 font-bold">
                    No hay apuestas registradas para esta combinación ganadora.
                  </div>
                ) : (
                  apuestasGanadoras.map((ap) => {
                    const identificadorJugador = "Jugador ID: " + ap.user_id.slice(0, 8);
                    return (
                      <div key={ap.id} className="bg-zinc-950 p-3 rounded-xl border border-emerald-500/50 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-black text-amber-400 text-sm animate-pulse">GANADOR: {identificadorJugador}</p>
                          <p className="text-[10px] text-zinc-400">Jugó: Bs. {Number(ap.monto).toFixed(2)}</p>
                        </div>
                        {isAdmin && (
                          <Button
                            onClick={() => {
                              if (confirm(`¿Confirma acreditar el premio de Bs. ${premioTotal.toFixed(2)} a este jugador?`)) {
                                acreditarPremioMutation.mutate({ ganadorUserId: ap.user_id, montoPremio: premioTotal });
                              }
                            }}
                            disabled={acreditarPremioMutation.isPending}
                            className="bg-[#00ff66] hover:bg-emerald-400 text-black font-black text-xs px-4 h-10"
                          >
                            <CheckCircle className="h-4 w-4 mr-1" /> Acreditar Premio
                          </Button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <Button 
              onClick={() => setShowPremiacionModal(false)} 
              variant="outline" 
              className="w-full border-zinc-700 text-zinc-300 hover:text-white h-10 text-xs font-bold mt-2"
            >
              Cerrar Ventana
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}
