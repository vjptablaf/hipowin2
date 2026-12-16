/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Layers, RefreshCw, Calendar as CalendarIcon, Trophy, Wallet, Award, Share2, Sparkles, Eye, Ban, Tv, ArrowLeft, FileText, X, Check, Ticket as TicketIcon, User, MessageCircle } from "lucide-react";
import type { Race } from "@/lib/tabla";
import { bs } from "@/lib/tabla";

export const Route = createFileRoute("/_authenticated/monitorear-remates")({
  head: () => ({
    meta: [
      { title: "Monitor de Remates Hípicos" },
      { name: "description", content: "Vista para monitorear remates de Tabla Fija en tiempo real y gestionar retiros." },
    ],
  }),
  component: MonitorearRematesView,
});

type RemateRow = {
  id: string;
  carrera_id: string;
  admin_id: string;
  numero: number;
  nombre: string;
  retirado: boolean;
  precio1: number;
  apostador1?: string;
  created_at: string;
};

type PlayerRow = {
  id: string;
  display_name: string | null;
  email: string | null;
  banquero_id?: string | null;
  admin_id?: string | null;
};

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function horaActualCaracas() {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}

function MonitorearRematesView() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  const userId = session?.userId || session?.profile?.id;
  const userName = session?.profile?.display_name || session?.email || "OBSERVADOR";

  const [fecha, setFecha] = useState(todayISO);
  const [hip, setHip] = useState("");
  const [raceId, setRaceId] = useState<string>("");
  const [detalleCarreraModal, setDetalleCarreraModal] = useState<any>(null);
  const [selectedGlobalPlayerId, setSelectedGlobalPlayerId] = useState<string>("todos");
  const [showPlayerReportModal, setShowPlayerReportModal] = useState(false);

  const [poteCasaConfirmado, setPoteCasaConfirmado] = useState<number>(0);

  const [touchStartY, setTouchStartY] = useState(0);
  const [pulling, setPulling] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY === 0) {
      setTouchStartY(e.touches[0].clientY);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const currentY = e.touches[0].clientY;
    if (window.scrollY === 0 && currentY - touchStartY > 80) {
      setPulling(true);
    }
  };

  const handleTouchEnd = () => {
    if (pulling) {
      void rematesQ.refetch();
      void carrerasQuery.refetch();
      toast.success("¡Monitor actualizado!");
    }
    setPulling(false);
    setTouchStartY(0);
  };

  const { data: redJugadoresData = { jugadores: [] as PlayerRow[], loggedAdminId: "" } } = useQuery({
    queryKey: ["monitorear-remates-players", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data: authData } = await supabase.auth.getUser();
      const loggedAdminId = String(authData?.user?.id || userId || "").trim();
      if (!loggedAdminId) {
        return { jugadores: [] as PlayerRow[], loggedAdminId: "" };
      }

      const [{ data: perfiles, error: pErr }, { data: rolesData, error: rErr }] = await Promise.all([
        supabase.from("profiles").select("id, display_name, email, banquero_id, admin_id"),
        supabase.from("user_roles").select("user_id, role"),
      ]);

      if (pErr) throw pErr;
      if (rErr) throw rErr;

      const rolesPorUsuario = new Map<string, string[]>();
      for (const r of rolesData ?? []) {
        const uid = String(r.user_id || "").trim();
        const role = String(r.role || "").trim().toLowerCase();
        if (uid && role) {
          rolesPorUsuario.set(uid, [...(rolesPorUsuario.get(uid) ?? []), role]);
        }
      }

      const todosPerfiles = (perfiles ?? []) as PlayerRow[];

      const banquerosDelAdminIds = new Set(
        todosPerfiles
          .filter((p) => {
            const pid = String(p.id || "").trim();
            const roles = rolesPorUsuario.get(pid) ?? [];
            const esBanquero = roles.some((r) => r.includes("banquero"));
            const perteneceAlAdmin = String(p.admin_id || "").trim() === loggedAdminId;
            return esBanquero && perteneceAlAdmin;
          })
          .map((b) => String(b.id || "").trim())
      );

      const jugadoresFiltrados = todosPerfiles.filter((p) => {
        const pid = String(p.id || "").trim();
        const roles = rolesPorUsuario.get(pid) ?? [];
        const esAdminOSuper = roles.includes("admin") || roles.includes("superadmin");
        const esBanquero = roles.some((r) => r.includes("banquero"));
        if (esAdminOSuper || esBanquero) return false;

        const banqueroId = String(p.banquero_id || "").trim();
        return Boolean(banqueroId && banquerosDelAdminIds.has(banqueroId));
      });

      return {
        jugadores: jugadoresFiltrados,
        loggedAdminId,
      };
    },
  });

  const allPlayers = redJugadoresData.jugadores;

  useEffect(() => {
    if (
      selectedGlobalPlayerId !== "todos" &&
      !allPlayers.some((p) => String(p.id) === String(selectedGlobalPlayerId))
    ) {
      setSelectedGlobalPlayerId("todos");
      setShowPlayerReportModal(false);
    }
  }, [allPlayers, selectedGlobalPlayerId]);

  const perfilesQ = useQuery({
    queryKey: ["all-profiles-map-relacion"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("id, display_name, email");
      if (error) throw error;
      const map: Record<string, string> = {};
      (data || []).forEach((p: any) => {
        const label = p.display_name || p.email?.split("@")[0] || p.email || p.id;
        map[p.id] = label;
      });
      return map;
    },
  });
  const perfilesMap = perfilesQ.data || {};

  const obtenerNombreApostador = (raw: string | undefined) => {
    if (!raw) return "CASA";
    const clean = raw.trim();
    const upper = clean.toUpperCase();
    if (!clean || upper === "CASA" || upper.includes("CASA@GMAIL.COM")) {
      return "CASA";
    }
    return perfilesMap[clean] || perfilesMap[raw] || clean;
  };

  const hipQuery = useQuery({
    queryKey: ["remates-hips", fecha],
    queryFn: async () => {
      const { data: progs, error: progError } = await supabase.from("programa").select("idhip").eq("fecha", fecha).eq("valida_remate", 1);
      if (progError) throw progError;
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (!ids.length) return [];
      const { data, error } = await supabase.from("hipodromos").select("idhip, nomhip, tipo, porc_ret_rem").in("idhip", ids).eq("activo", true).order("nomhip");
      if (error) throw error;
      return data ?? [];
    },
  });

  const hipodromos = hipQuery.data ?? [];

  useEffect(() => {
    if (!hip && hipodromos.length > 0) {
      setHip(hipodromos[0].idhip);
    }
  }, [hip, hipodromos]);

  const carrerasQuery = useQuery({
    enabled: !!hip,
    queryKey: ["remates-carreras", hip, fecha],
    refetchInterval: 5000,
    queryFn: async () => {
      if (!hip) return [];
      const { data: progData, error: progErr } = await supabase
        .from("programa")
        .select("idprog, carrera, hora, bloquea_ok, remate_cerrado, remate_ganador, pote_casa, valida_remate")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .eq("valida_remate", 1)
        .order("carrera");

      if (progErr) throw progErr;
      
      return (progData ?? []).map((p) => ({
        id: String(p.idprog),
        race_number: p.carrera,
        track: hip,
        status: p.bloquea_ok ? "closed" : "open",
        race_date: fecha,
        remate_cerrado: !!(p as any).remate_cerrado,
        remate_ganador: (p as any).remate_ganador ?? null,
        pote_casa: Number((p as any).pote_casa) || 0,
        hora: p.hora,
        bloquea_ok: p.bloquea_ok,
      })) as Race[];
    },
  });

  const carreras = carrerasQuery.data ?? [];

  useEffect(() => {
    if (carreras.length === 0) return;
    if (!raceId || !carreras.some((c) => String(c.id) === String(raceId))) {
      const ahora = horaActualCaracas();
      const proxima = carreras.find((c: any) => !c.remate_cerrado && !c.bloquea_ok && String(c.hora ?? "").slice(0, 5) >= ahora) || carreras.find((c: any) => !c.remate_cerrado) || carreras[0];
      if (proxima) {
        setRaceId(String(proxima.id));
      }
    }
  }, [carreras, raceId]);

  const hipSeleccionado = hipodromos.find((h) => h.idhip === hip);
  const porcRetRem = Math.min(100, Math.max(0, Number((hipSeleccionado as any)?.porc_ret_rem) || 0));
  const carreraSeleccionada = carreras.find((c) => String(c.id) === String(raceId));
  const remateCerrado = (carreraSeleccionada as any)?.remate_cerrado === true;
  const remateGanador: string | null = (carreraSeleccionada as any)?.remate_ganador ?? null;

  useEffect(() => {
    if (carreraSeleccionada) {
      setPoteCasaConfirmado(Number((carreraSeleccionada as any).pote_casa) || 0);
    }
  }, [carreraSeleccionada]);

  const rolQ = useQuery({
    enabled: !!userId,
    queryKey: ["remates-rol", userId],
    refetchInterval: 5000,
    queryFn: async () => {
      const [{ data: roles }, { data: perfil }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", userId),
        supabase.from("profiles").select("balance, tabla").eq("id", userId).maybeSingle(),
      ]);
      return {
        isAdmin: (roles ?? []).some((x: any) => x.role === "admin" || x.role === "superadmin"),
        saldoActual: Number((perfil as any)?.balance) || 0,
        puedeVerTablaFija: Number((perfil as any)?.tabla) === 1,
      };
    },
  });
  
  const isAdmin = rolQ.data?.isAdmin === true;
  const saldoActualUsuario = rolQ.data?.saldoActual ?? 0;
  const puedeVerTablaFija =
    rolQ.data?.puedeVerTablaFija ?? Number((session?.profile as any)?.tabla) === 1;

  const allRematesJornadaQ = useQuery({
    queryKey: ["remates-jornada-todos", hip, fecha, carreras.map(c => c.id).join(",")],
    enabled: !!hip && carreras.length > 0,
    queryFn: async () => {
      const raceIds = carreras.map(c => c.id);
      const { data, error } = await supabase
        .from("remates")
        .select("*")
        .in("carrera_id", raceIds);
      if (error) throw error;
      return (data ?? []) as RemateRow[];
    },
  });

  const todosRematesJornada = allRematesJornadaQ.data ?? [];

  const ganadorMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      if (remateGanador) {
        const claveIngresada = prompt("⚠️ Esta carrera ya tiene un ganador declarado. Ingrese la clave de administrador para volver a premiar:");
        if (claveIngresada !== "871EN adm23") {
          throw new Error("Clave de autorización incorrecta.");
        }
      } else {
        if (!window.confirm(`¿Declarar ganador #${r.numero} ${r.nombre} y acreditar al instante el premio (Bs. ${totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })})?`)) {
          return null;
        }
      }
      
      const rawApostador = (r.apostador1 || "").trim();
      
      if (!rawApostador || rawApostador.toUpperCase() === "CASA") {
        await supabase.from("programa").update({ remate_ganador: r.id, premio_remate: totalTabla1 }).eq("idprog", Number(raceId));
        return { pagado: totalTabla1, nombreApostador: "CASA" };
      }

      const { data: perfilesList } = await supabase.from("profiles").select("id, display_name, email, balance");
      const upperKey = rawApostador.toUpperCase();

      let winnerProf = (perfilesList || []).find((p: any) => {
        const pId = String(p.id || "").trim().toUpperCase();
        const pEmail = String(p.email || "").trim().toUpperCase();
        const pName = String(p.display_name || "").trim().toUpperCase();
        const pPrefijo = pEmail.split("@")[0].trim().toUpperCase();
        return pId === upperKey || pEmail === upperKey || pName === upperKey || pPrefijo === upperKey;
      });

      if (winnerProf) {
        const targetId = winnerProf.id;
        const saldoActual = Number(winnerProf.balance) || 0;
        const nuevoBalance = saldoActual + totalTabla1;

        const { error: upBalErr } = await supabase
          .from("profiles")
          .update({ balance: nuevoBalance })
          .eq("id", targetId);

        if (upBalErr) throw upBalErr;

        try {
          await supabase.from("movimientos").insert({
            player_id: targetId,
            tipo: "premio_remate",
            monto: totalTabla1,
            descripcion: `Premio remate - Caballo #${r.numero} ${r.nombre}`,
            created_at: new Date().toISOString(),
          });
        } catch (mErr) {
          console.warn("⚠️ Advertencia al registrar movimiento de premio:", mErr);
        }
      } else {
        console.warn(`⚠️ No se encontró perfil de usuario para acreditar el premio al apostador: "${rawApostador}"`);
      }

      const { error: progUpErr } = await supabase
        .from("programa")
        .update({ remate_ganador: r.id, premio_remate: totalTabla1 })
        .eq("idprog", Number(raceId));

      if (progUpErr) throw progUpErr;

      return { pagado: totalTabla1 };
    },
    onSuccess: (d) => {
      if (!d) return;
      toast.success(`¡Ganador declarado con éxito! Se acreditó Bs. ${totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })} al saldo del apostador.`);
      queryClient.invalidateQueries({ queryKey: ["remates-monitor"] });
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
      queryClient.invalidateQueries({ queryKey: ["all-profiles-map-relacion"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const retirarEjemplarMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      const msg = remateCerrado
        ? `¿Retirar al ejemplar #${r.numero} ${r.nombre}? Su tabla quedará en 0 y se reembolsará el monto al saldo del apostador.`
        : `¿Retirar al ejemplar #${r.numero} ${r.nombre}? (Remate abierto).`;

      if (!window.confirm(msg)) return null;

      const precioOriginal = Number(r.precio1) || 0;
      const rawApostador = (r.apostador1 || "").trim();

      const { error: rpcErr } = await supabase.rpc("retirar_ejemplar_admin", {
        p_remate_id: r.id,
        p_carrera_id: Number(r.carrera_id),
        p_monto_reembolso: remateCerrado ? precioOriginal : 0,
        p_apostador: rawApostador,
      });

      if (rpcErr) throw new Error(rpcErr.message);

      return { r, reembolsadoOk: remateCerrado && precioOriginal > 0, montoReembolsado: precioOriginal };
    },
    onSuccess: (res) => {
      if (!res) return;
      const { r, reembolsadoOk, montoReembolsado } = res;
      if (reembolsadoOk) {
        toast.success(`Ejemplar #${r.numero} retirado. Se reembolsaron Bs. ${montoReembolsado.toLocaleString("es-VE")} al saldo del apostador.`);
      } else {
        toast.success(`Ejemplar #${r.numero} retirado correctamente.`);
      }
      queryClient.invalidateQueries({ queryKey: ["remates-monitor"] });
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-jornada-todos"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
      queryClient.invalidateQueries({ queryKey: ["all-profiles-map-relacion"] });
    },
    onError: (e: Error) => {
      console.error("❌ Error en retiro:", e.message);
      toast.error(e.message);
    },
  });

  const rematesQ = useQuery({
    queryKey: ["remates-monitor", hip, fecha, raceId],
    enabled: !!raceId && raceId !== "",
    refetchInterval: 3000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", raceId)
        .order("numero", { ascending: true });

      if (error) throw error;
      return (data ?? []) as RemateRow[];
    },
  });

  const remates = rematesQ.data ?? [];
  const isRefreshing = rematesQ.isFetching;

  const { totalTabla1, montoJugadoUsuario, brutoTotal } = useMemo(() => {
    let t1 = 0, usuarioTotal = 0;

    remates.forEach((r) => {
      const p1 = Number(r.precio1) || 0;
      t1 += p1;

      const apName = obtenerNombreApostador(r.apostador1);
      const esUsuarioActual = r.apostador1 === userId || String(r.apostador1 || "").toUpperCase() === String(userName).toUpperCase();
      if (esUsuarioActual && apName !== "CASA") {
        usuarioTotal += p1;
      }
    });

    const neto = (v: number) => Math.round((v + poteCasaConfirmado) * (1 - porcRetRem / 100) * 100) / 100;
    return {
      totalTabla1: neto(t1),
      montoJugadoUsuario: usuarioTotal,
      brutoTotal: t1 + poteCasaConfirmado,
    };
  }, [remates, userId, userName, porcRetRem, poteCasaConfirmado, perfilesMap]);

  const resumenGeneralJornada = useMemo(() => {
    let sumaJugadoGral = 0;
    let sumaRetenidoGral = 0;
    let sumaRepartirGral = 0;
    let sumaCasaGral = 0;

    const carrerasResumen = carreras.map((c) => {
      const rematesCarrera = todosRematesJornada.filter((r) => String(r.carrera_id) === String(c.id));
      
      let jugadoCarrera = 0;
      let casaRematesCarrera = 0;

      rematesCarrera.forEach((r) => {
        if (r.retirado) return;
        const p1 = Number(r.precio1) || 0;
        jugadoCarrera += p1;

        const rawAp = r.apostador1;
        const upper = String(rawAp || "").trim().toUpperCase();
        const esCasa = !rawAp || upper === "CASA" || upper.includes("CASA@GMAIL.COM") || upper.includes("3D71993F");

        if (esCasa) {
          casaRematesCarrera += p1;
        }
      });

      const poteC = Number((c as any).pote_casa) || 0;
      const brutoCarrera = jugadoCarrera + poteC;
      const retenidoCarrera = Math.round(brutoCarrera * (porcRetRem / 100) * 100) / 100;
      const repartirCarrera = Math.round((brutoCarrera - retenidoCarrera) * 100) / 100;
      const casaCarrera = poteC + casaRematesCarrera;

      sumaJugadoGral += jugadoCarrera;
      sumaRetenidoGral += retenidoCarrera;
      sumaRepartirGral += repartirCarrera;
      sumaCasaGral += casaCarrera;

      const rematesOrdenados = [...rematesCarrera].sort((a, b) => Number(a.numero) - Number(b.numero));

      return {
        id: c.id,
        carreraNum: c.race_number,
        jugado: jugadoCarrera,
        repartir: repartirCarrera,
        casa: casaCarrera,
        poteCasa: poteC,
        rematesCarrera: rematesOrdenados,
      };
    });

    const totalGanancia = sumaJugadoGral - sumaRepartirGral;

    return {
      carrerasResumen,
      sumaJugadoGral,
      sumaRetenidoGral,
      sumaRepartirGral,
      sumaCasaGral,
      totalGanancia,
    };
  }, [carreras, todosRematesJornada, porcRetRem, perfilesMap]);

  const compartirWhatsApp = () => {
    if (!hipSeleccionado || !carreraSeleccionada) {
      toast.error("Selecciona un hipódromo y carrera primero.");
      return;
    }

    let texto = `🏇 *MONITOR DE REMATES* 🏇\n`;
    texto += `📌 *Hipódromo:* ${hipSeleccionado.nomhip.trim()}\n`;
    texto += `🏁 *Carrera:* ${carreraSeleccionada.race_number}ª Carrera\n`;
    texto += `📅 *Fecha:* ${fecha}\n`;
    if (poteCasaConfirmado > 0) texto += `🏠 *POTE CASA:* Bs. ${poteCasaConfirmado.toLocaleString("es-VE")}\n`;
    texto += `\n💰 *TOTAL NETO TABLA:* Bs. ${totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })}\n`;
    texto += `----------------------------\n`;
    texto += `📋 *EJEMPLARES:*\n`;

    remates.forEach((r) => {
      if (r.retirado) {
        texto += `#${r.numero} ${r.nombre} - (RETIRADO)\n`;
      } else {
        texto += `#${r.numero} ${r.nombre} - Bs. ${r.precio1 || 0} (${obtenerNombreApostador(r.apostador1)})\n`;
      }
    });

    const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
    window.open(url, "_blank");
  };

  return (
    <main 
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="min-h-screen bg-black text-slate-100 pb-8 select-none"
    >
      <style>{`
        :root {
          --neon-green: #00ff66;
          --neon-border: rgba(0, 255, 102, 0.4);
        }
        .bg-neon-card {
          background: #060a08;
          border: 1px solid var(--neon-border);
          box-shadow: 0 0 15px rgba(0, 255, 102, 0.08);
        }
        .neon-input {
          background: #030504 !important;
          border: 2px solid var(--neon-border) !important;
          color: #00ff66 !important;
        }
      `}</style>

      <div className="mx-auto w-full max-w-[1600px] px-3 sm:px-6 pt-3">
        {pulling && (
          <div className="py-2 text-center text-xs font-mono text-[#00ff66] animate-pulse bg-emerald-950/40 rounded-lg mb-2">
            ↓ Suelta para actualizar monitor...
          </div>
        )}

        {/* SELECT DE JUGADORES AFUERA (GLOBAL - SOLO JUGADORES DE BANQUEROS DEL ADMIN) */}
        <div className="my-3 rounded-2xl border-2 border-[#00ff66] bg-[#060a08] p-4 shadow-[0_0_25px_rgba(0,255,102,0.15)] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="w-full sm:flex-1 space-y-1.5">
            <label className="text-xs uppercase font-black text-[#00ff66] flex items-center gap-1.5 font-mono">
              <User className="h-4 w-4" /> Seleccionar Jugador para Reporte de Remates por WhatsApp
            </label>
            <select
              value={selectedGlobalPlayerId}
              onChange={(e) => {
                setSelectedGlobalPlayerId(e.target.value);
                if (e.target.value !== "todos") {
                  setShowPlayerReportModal(true);
                }
              }}
              className="h-12 w-full rounded-xl border border-[#00ff66]/60 bg-black px-4 text-sm text-white font-mono font-bold focus:border-[#00ff66] focus:outline-none"
            >
              <option value="todos">👥 Selecciona un jugador para ver su reporte...</option>
              {allPlayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.display_name || p.email}
                </option>
              ))}
            </select>
          </div>

          {selectedGlobalPlayerId !== "todos" && (
            <Button
              onClick={() => setShowPlayerReportModal(true)}
              className="w-full sm:w-auto h-12 px-6 mt-auto bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black uppercase text-xs shadow-[0_0_15px_rgba(0,255,102,0.3)] font-mono"
            >
              Ver Reporte
            </Button>
          )}
        </div>

        <div className="my-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link
            to="/admin"
            className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-emerald-500 font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all font-mono"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="uppercase tracking-wide">VOLVER</span>
          </Link>

          {puedeVerTablaFija && (
            <Link
              to="/monitorear_TABLA_FIJA"
              className="h-12 px-4 rounded-xl border border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/10 font-bold text-sm flex items-center justify-center gap-2 transition-all font-mono"
            >
              <Tv className="h-5 w-5 text-[#00ff66]" />
              <span className="uppercase tracking-wide">MONITOREAR TABLA FIJA</span>
            </Link>
          )}
        </div>

        <div className="my-3 flex items-center justify-between gap-2 flex-wrap font-mono">
          <div className="text-base font-mono text-slate-300 truncate flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 bg-blue-950/40 border border-blue-500/50 px-2.5 py-1 rounded-full text-blue-400">
              <Eye className="h-4 w-4" />
              <span className="text-xs uppercase font-bold">Monitor</span>
            </div>
            <div>
              Usuario: <strong className="text-[#00ff66] text-lg">{userName}</strong> {isAdmin && <span className="text-amber-400 font-bold ml-1 text-sm">(ADMIN)</span>}
            </div>
            <div className="bg-emerald-950/60 border border-emerald-500/60 px-3 py-1 rounded-full flex items-center gap-1.5 shadow-[0_0_10px_rgba(0,255,102,0.15)]">
              <Wallet className="h-4 w-4 text-[#00ff66]" />
              <span className="text-xs uppercase font-bold text-slate-300">Saldo:</span>
              <strong className="text-[#00ff66] text-base font-mono">Bs. {saldoActualUsuario.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</strong>
            </div>
          </div>
          
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-11 px-3 bg-black border-emerald-500 text-[#00ff66] hover:bg-emerald-950 font-black text-sm font-mono"
              onClick={compartirWhatsApp}
            >
              <Share2 className="h-4 w-4 text-[#00ff66] mr-1" />
              WhatsApp
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-11 px-3 bg-black border-emerald-500 text-[#00ff66] hover:bg-emerald-950 font-black text-sm font-mono"
              disabled={isRefreshing}
              onClick={() => { void rematesQ.refetch(); void carrerasQuery.refetch(); void allRematesJornadaQ.refetch(); }}
            >
              <RefreshCw className={`h-4 w-4 text-[#00ff66] mr-1 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "..." : "Sincronizar"}
            </Button>
          </div>
        </div>

        {/* SELECTOR DE FECHA */}
        <div className="my-3 space-y-2 rounded-2xl border-2 border-emerald-500/40 bg-neon-card p-4 font-mono">
          <div className="max-w-xs space-y-1">
            <label className="block text-xs uppercase tracking-widest text-[#00ff66] font-bold flex items-center gap-1">
              <CalendarIcon className="h-4 w-4" /> Fecha
            </label>
            <Input
              type="date"
              value={fecha}
              onChange={(e) => {
                setFecha(e.target.value);
                setHip("");
                setRaceId("");
              }}
              className="neon-input h-12 text-base font-bold"
            />
          </div>
        </div>

        {/* SELECTOR DE HIPÓDROMOS */}
        <div className="my-3 space-y-2 font-mono">
          <label className="block text-xs uppercase tracking-widest text-amber-400 font-bold mb-1">
            Selecciona Hipódromo
          </label>
          <div className="flex flex-wrap gap-3">
            {hipodromos.map((h) => {
              const activo = hip === h.idhip;
              const nomUpper = h.nomhip.trim().toUpperCase();
              const esInt = h.tipo === "internacional" || nomUpper.includes("GULFSTREAM") || nomUpper.includes("INT");

              return (
                <button
                  key={h.idhip}
                  type="button"
                  onClick={() => {
                    setHip(h.idhip);
                    setRaceId("");
                  }}
                  className={`flex items-center justify-between px-5 py-3.5 rounded-2xl font-black text-sm transition-all border-2 ${
                    activo
                      ? "bg-[#00ff66] text-black border-[#00ff66] shadow-[0_0_20px_rgba(0,255,102,0.4)] scale-105"
                      : "bg-[#0d1310] text-slate-200 border-emerald-500/30 hover:border-emerald-500/70"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className="uppercase">{nomUpper}</span>
                    <span className="text-xs">{esInt ? "🌐 [INT]" : "🇻🇪 [NAC]"}</span>
                  </div>
                  {activo && (
                    <span className="ml-3 grid h-6 w-6 place-items-center rounded-full bg-black text-[#00ff66]">
                      <Check className="h-4 w-4 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* SELECTOR DE CARRERAS */}
        <div className="my-3 space-y-2 font-mono">
          <label className="block text-xs uppercase tracking-widest text-amber-400 font-bold mb-1">
            Selecciona la Carrera
          </label>
          <div className="flex flex-wrap gap-2.5">
            {carreras.map((c: any) => {
              const activo = String(raceId) === String(c.id);
              const cerrada = c.status === "closed" || c.bloquea_ok;

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setRaceId(String(c.id))}
                  className={`h-12 px-5 rounded-xl font-black text-sm transition-all border-2 flex items-center gap-2 ${
                    activo
                      ? "bg-amber-400 text-black border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.5)] scale-105"
                      : cerrada
                      ? "bg-zinc-900/80 text-zinc-500 border-zinc-800"
                      : "bg-black text-slate-200 border-zinc-700 hover:border-amber-400/60"
                  }`}
                >
                  <span>C{c.race_number}</span>
                  {cerrada && <span className="text-[10px] text-rose-400 font-normal">(Cerrada)</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 my-4">
          <div className="rounded-2xl border-4 border-amber-400 bg-gradient-to-b from-amber-950/60 via-black to-black p-5 shadow-[0_0_35px_rgba(251,191,36,0.35)] space-y-4 font-mono flex flex-col justify-between">
            <div className="flex items-center justify-between border-b border-amber-500/40 pb-3">
              <h3 className="text-xl sm:text-2xl font-black uppercase text-amber-300 flex items-center gap-2.5 drop-shadow-[0_0_10px_rgba(251,191,36,0.6)]">
                <Sparkles className="h-7 w-7 text-amber-400 animate-pulse" /> POTE DE LA CASA
              </h3>
              <span className="text-xs font-mono font-black bg-amber-500 text-black px-3 py-1 rounded-full uppercase tracking-wider">
                MONITOR
              </span>
            </div>

            <div className="w-full text-center bg-black py-4 rounded-xl border-2 border-amber-400 shadow-[inset_0_0_15px_rgba(251,191,36,0.2)]">
              <span className="font-mono font-black text-3xl sm:text-5xl text-amber-300 tracking-tight drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                Bs. {poteCasaConfirmado.toLocaleString("es-VE")}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border-2 border-emerald-500 bg-[#040806] p-4 shadow-[0_0_20px_rgba(0,255,102,0.15)] space-y-3 font-mono flex flex-col justify-between">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-500/30 pb-3">
              <h4 className="text-base font-black uppercase text-[#00ff66] flex items-center gap-2">
                <Trophy className="h-5 w-5" /> Resumen de la Tabla
              </h4>
              <div className="flex items-center gap-2 text-sm font-mono text-slate-200 bg-black/80 px-3 py-1.5 rounded-full border border-emerald-500/40">
                <Wallet className="h-4 w-4 text-[#00ff66]" />
                <span>Tu monto global: <strong className="text-[#00ff66] font-black text-base">Bs. {montoJugadoUsuario.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</strong></span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 text-center">
              <div className="rounded-xl bg-black border-2 border-emerald-500/50 p-4 shadow-inner">
                <span className="text-sm uppercase font-mono text-slate-400 font-bold block mb-1">TOTAL TABLA NETA A REPARTIR</span>
                <span className="font-display text-3xl sm:text-4xl font-black text-[#00ff66] block">
                  Bs. {totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
            <div className="text-center text-xs font-mono text-slate-300">
              Retención {porcRetRem.toLocaleString("es-VE")}% · Bruto Acumulado Bs. {brutoTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2 font-mono">
            <h3 className="text-sm font-black uppercase flex items-center gap-2 text-slate-200">
              <Layers className="w-4 h-4 text-[#00ff66]" /> Ejemplares en Pizarra ({remates.length})
            </h3>
            <span className="text-xs text-emerald-400 font-mono font-bold flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" /> Actualizando en vivo
            </span>
          </div>

          {rematesQ.isLoading && (
            <div className="flex justify-center py-8">
              <RefreshCw className="w-8 h-8 text-[#00ff66] animate-spin" />
            </div>
          )}

          {!rematesQ.isLoading && remates.length === 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-neon-card p-8 text-center text-sm text-slate-400 font-mono">
              {!raceId ? "Por favor selecciona una carrera." : "No hay ejemplares registrados en esta carrera."}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4 font-mono">
            {remates.map((r) => {
              const precioNum = Number(r.precio1) || 0;
              const apostadorNombre = obtenerNombreApostador(r.apostador1);

              return (
                <div key={r.id} className="rounded-2xl border-2 border-emerald-500/40 bg-black p-4 flex flex-col justify-between shadow-[0_4px_15px_rgba(0,0,0,0.5)]">
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-3 mb-3">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl font-mono text-xl font-black bg-emerald-500 text-black border-2 border-emerald-400 shadow-[0_0_10px_rgba(0,255,102,0.3)]">
                        {r.numero}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-black text-lg uppercase truncate text-white leading-tight">{r.nombre}</p>
                        {r.retirado ? (
                          <span className="text-[10px] font-black text-rose-400 bg-rose-950/50 px-2 py-0.5 rounded border border-rose-500 mt-1 inline-block">
                            RETIRADO
                          </span>
                        ) : remateGanador === r.id ? (
                          <span className="text-[10px] font-black text-yellow-900 bg-yellow-400 px-2 py-0.5 rounded mt-1 inline-flex items-center gap-1">
                            <Award className="w-3 h-3" /> GANADOR OFICIAL
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isAdmin && remateCerrado && !r.retirado && (
                        <button
                          type="button"
                          title="Declarar ganador y acreditar"
                          disabled={ganadorMutation.isPending}
                          onClick={() => ganadorMutation.mutate(r)}
                          className={`rounded-lg border-2 p-2.5 transition-all shadow-md cursor-pointer ${
                            remateGanador === r.id 
                              ? "border-yellow-400 bg-yellow-400 text-black shadow-[0_0_12px_rgba(250,204,21,0.5)]" 
                              : "border-yellow-500/80 bg-yellow-950/40 text-yellow-400 hover:bg-yellow-900 hover:text-white"
                          }`}
                        >
                          <Award className="h-5 w-5" />
                        </button>
                      )}

                      {isAdmin && !r.retirado && (
                        <button
                          type="button"
                          title="Retirar Ejemplar"
                          disabled={retirarEjemplarMutation.isPending}
                          onClick={() => retirarEjemplarMutation.mutate(r)}
                          className="rounded-lg border-2 border-rose-500 bg-rose-950/40 p-2.5 text-rose-400 hover:bg-rose-900 hover:text-white transition-all shadow-[0_0_10px_rgba(244,63,94,0.3)] cursor-pointer"
                        >
                          <Ban className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-zinc-950 border-2 border-amber-500/30 p-3 text-center">
                    <span className="text-[10px] uppercase text-amber-300/70 font-mono font-black tracking-widest block mb-1">
                      MONITOREO ACTUAL
                    </span>
                    <span className="font-mono font-black text-2xl text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.3)] block">
                      Bs. {precioNum.toLocaleString("es-VE")}
                    </span>
                    <div className="mt-2 pt-2 border-t border-zinc-800 space-y-0.5">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">
                        Seudónimo Jugador
                      </span>
                      <div className={`text-sm font-black font-mono uppercase truncate max-w-full ${apostadorNombre === "CASA" ? "text-amber-300" : "text-[#00ff66]"}`}>
                        {r.retirado ? "---" : apostadorNombre}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* RESUMEN GENERAL DE CARRERAS */}
        <div className="my-4 rounded-2xl border-2 border-cyan-500/60 bg-[#060a08] p-4 sm:p-5 shadow-[0_0_25px_rgba(6,182,212,0.15)] space-y-4 font-mono">
          <div className="flex items-center justify-between border-b border-cyan-500/30 pb-3">
            <h4 className="text-base sm:text-lg font-black uppercase text-cyan-300 flex items-center gap-2">
              <FileText className="h-5 w-5 text-cyan-400" /> RESUMEN GENERAL DE CARRERAS
            </h4>
            <span className="text-xs bg-cyan-950 text-cyan-300 border border-cyan-500/40 px-2.5 py-0.5 rounded font-bold">
              TÉRMICO
            </span>
          </div>

          <div className="text-xs sm:text-sm space-y-1 text-slate-300 bg-black p-3.5 rounded-xl border border-cyan-500/30">
            <p>FECHA: {fecha.split("-").reverse().join("/")}</p>
            <p>RESUMEN GENERAL DE CARRERAS</p>
            <p>HIPÓDROMO: {hipSeleccionado ? hipSeleccionado.nomhip.trim().toUpperCase() : "N/D"}</p>
            <p className="text-cyan-500">----------------------------------------</p>

            <div className="overflow-x-auto py-1">
              <table className="w-full text-left text-xs sm:text-sm whitespace-nowrap">
                <thead>
                  <tr className="border-b border-zinc-800 text-cyan-400">
                    <th className="py-1 pr-3">Car</th>
                    <th className="py-1 px-3">Jugado</th>
                    <th className="py-1 px-3">Repartir</th>
                    <th className="py-1 pl-3 flex items-center justify-between">
                      <span>Casa</span>
                      <span className="text-[10px] text-zinc-500 font-normal ml-3">Detalle</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {resumenGeneralJornada.carrerasResumen.map((item) => (
                    <tr key={item.id} className="hover:bg-cyan-950/20">
                      <td className="py-1.5 pr-3 font-bold text-white">{item.carreraNum} |</td>
                      <td className="py-1.5 px-3 text-emerald-400">{item.jugado.toLocaleString("es-VE", { minimumFractionDigits: 2 })} |</td>
                      <td className="py-1.5 px-3 text-cyan-300">{item.repartir.toLocaleString("es-VE", { minimumFractionDigits: 2 })} |</td>
                      <td className="py-1.5 pl-3 text-amber-300 flex items-center justify-between gap-4">
                        <span>{item.casa.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => setDetalleCarreraModal(item)}
                          className="h-7 w-7 border-cyan-500/50 bg-black text-cyan-400 hover:bg-cyan-500 hover:text-black shadow-[0_0_8px_rgba(6,182,212,0.3)] cursor-pointer"
                          title="Ver detalle de la carrera en la Casa / Remates"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-cyan-500">----------------------------------------</p>
            <p className="font-bold text-white pt-1">TOTALES GENERALES:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 pl-1 text-xs sm:text-sm">
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Total Jugado:</span>
                <span className="font-bold text-white">Bs. {resumenGeneralJornada.sumaJugadoGral.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Total Retenido:</span>
                <span className="font-bold text-rose-400">Bs. {resumenGeneralJornada.sumaRetenidoGral.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Total Repartir:</span>
                <span className="font-bold text-[#00ff66]">Bs. {resumenGeneralJornada.sumaRepartirGral.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Total Casa:</span>
                <span className="font-bold text-amber-400">Bs. {resumenGeneralJornada.sumaCasaGral.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Total Ganancia:</span>
                <span className="font-bold text-cyan-300">Bs. {resumenGeneralJornada.totalGanancia.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Rematador:</span>
                <span className="font-bold text-white">0,00</span>
              </div>
              <div className="flex justify-between gap-2 bg-zinc-950/80 px-2 py-1.5 rounded-lg border border-zinc-900">
                <span className="text-slate-400">Adicional:</span>
                <span className="font-bold text-white">0,00</span>
              </div>
            </div>
            <p className="text-cyan-500">----------------------------------------</p>
            <div className="text-center pt-2 pb-1">
              <p className="font-bold uppercase tracking-widest text-amber-300 text-sm">¡CIERRE DE JORNADA!</p>
              <p className="text-[10px] text-slate-500 tracking-widest mt-1">x x x . .</p>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DETALLE DE CARRERA Y CASA */}
      {detalleCarreraModal && (
        <Dialog open onOpenChange={(open) => { if (!open) setDetalleCarreraModal(null); }}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-[#060a08] border-2 border-cyan-500 text-white font-mono shadow-[0_0_40px_rgba(6,182,212,0.3)]">
            <DialogHeader className="border-b border-cyan-500/30 pb-3 flex flex-row items-center justify-between">
              <div>
                <DialogTitle className="text-lg sm:text-xl font-black text-cyan-300 flex items-center gap-2">
                  <FileText className="h-6 w-6 text-cyan-400" /> Detalle Carrera #{detalleCarreraModal.carreraNum} — {hipSeleccionado?.nomhip}
                </DialogTitle>
                <p className="text-xs text-slate-400 mt-1">Fecha: {fecha} · Pote Casa: Bs. {detalleCarreraModal.poteCasa.toLocaleString("es-VE")}</p>
              </div>
            </DialogHeader>

            <div className="space-y-4 mt-4">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="bg-black p-3 rounded-xl border border-cyan-500/30">
                  <span className="block text-[10px] text-slate-400 uppercase">Jugado Carrera</span>
                  <span className="font-black text-emerald-400 text-base">Bs. {detalleCarreraModal.jugado.toLocaleString("es-VE")}</span>
                </div>
                <div className="bg-black p-3 rounded-xl border border-cyan-500/30">
                  <span className="block text-[10px] text-slate-400 uppercase">A Repartir</span>
                  <span className="font-black text-cyan-300 text-base">Bs. {detalleCarreraModal.repartir.toLocaleString("es-VE")}</span>
                </div>
                <div className="bg-black p-3 rounded-xl border border-cyan-500/30">
                  <span className="block text-[10px] text-slate-400 uppercase">Total Casa</span>
                  <span className="font-black text-amber-300 text-base">Bs. {detalleCarreraModal.casa.toLocaleString("es-VE")}</span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider block">Listado de Remates en esta Carrera (Ordenados por Número):</span>
                {detalleCarreraModal.rematesCarrera.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No hay remates registrados en esta carrera.</p>
                ) : (
                  detalleCarreraModal.rematesCarrera.map((rm: any) => {
                    const ap = obtenerNombreApostador(rm.apostador1);
                    return (
                      <div key={rm.id} className="bg-black p-3 rounded-xl border border-zinc-800 flex items-center justify-between text-sm">
                        <div>
                          <span className="font-black text-white">#{rm.numero} {rm.nombre}</span>
                          <span className={`block text-xs font-bold mt-0.5 ${ap === "CASA" ? "text-amber-400" : "text-[#00ff66]"}`}>
                            Apostador: {ap} {rm.retirado ? " [RETIRADO]" : ""}
                          </span>
                        </div>
                        <span className="font-black text-amber-300 text-base">Bs. {Number(rm.precio1 || 0).toLocaleString("es-VE")}</span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="border-t border-cyan-500/30 pt-4 flex justify-end">
              <Button
                onClick={() => setDetalleCarreraModal(null)}
                className="bg-cyan-500 hover:bg-cyan-400 text-black font-black h-10 px-6 text-sm"
              >
                Cerrar Detalle
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL DE REPORTE GENERAL DE REMATES */}
      {showPlayerReportModal && selectedGlobalPlayerId !== "todos" && (
        <PlayerRematesReportModal
          playerId={selectedGlobalPlayerId}
          fecha={fecha}
          hipId={hip}
          players={allPlayers}
          carreras={carreras}
          onClose={() => setShowPlayerReportModal(false)}
        />
      )}
    </main>
  );
}

function PlayerRematesReportModal({
  playerId,
  fecha,
  hipId,
  players,
  carreras,
  onClose,
}: {
  playerId: string;
  fecha: string;
  hipId: string;
  players: PlayerRow[];
  carreras: any[];
  onClose: () => void;
}) {
  const playerObj = players.find((p) => p.id === playerId);
  const playerName = playerObj?.display_name || playerObj?.email || "Jugador";

  const reportQ = useQuery({
    queryKey: ["player-remates-carrera-por-carrera-report-v8", playerId, fecha, hipId],
    queryFn: async () => {
      const raceIds = carreras.map((c) => c.id);
      if (!raceIds.length) return { carrerasReporte: [], saldoJugador: 0 };

      const { data: perfilData } = await supabase
        .from("profiles")
        .select("balance")
        .eq("id", playerId)
        .maybeSingle();

      const saldoJugador = Number(perfilData?.balance || 0);

      const { data: programaData, error: progErr } = await supabase
        .from("programa")
        .select("idprog, carrera, remate_ganador, premio_remate, pote_casa")
        .in("idprog", raceIds.map((id) => Number(id)));

      if (progErr) throw progErr;

      const programaMap = new Map();
      (programaData ?? []).forEach((p) => {
        programaMap.set(String(p.idprog), {
          remateGanadorId: p.remate_ganador ? String(p.remate_ganador) : null,
          premioRemate: Number(p.premio_remate || 0),
          poteCasa: Number(p.pote_casa || 0),
        });
      });

      const { data: rematesData, error: rErr } = await supabase
        .from("remates")
        .select("*")
        .in("carrera_id", raceIds)
        .order("numero", { ascending: true });

      if (rErr) throw rErr;
      if (!rematesData || rematesData.length === 0) return { carrerasReporte: [], saldoJugador };

      const userUpper = String(playerId || "").trim().toUpperCase();
      const emailUpper = String(playerObj?.email || "").trim().toUpperCase();
      const nameUpper = String(playerObj?.display_name || "").trim().toUpperCase();
      const prefijoUpper = emailUpper.split("@")[0].trim().toUpperCase();

      const rematesDelJugador = rematesData.filter((r) => {
        const rawAp = String(r.apostador1 || "").trim().toUpperCase();
        if (!rawAp || rawAp === "CASA") return false;
        return (
          rawAp === userUpper ||
          rawAp === emailUpper ||
          rawAp === nameUpper ||
          rawAp === prefijoUpper ||
          playerId === r.apostador1
        );
      });

      if (!rematesDelJugador.length) return { carrerasReporte: [], saldoJugador };

      const carrerasMap = new Map();
      carreras.forEach((c) => {
        const progInfo = programaMap.get(String(c.id));
        carrerasMap.set(String(c.id), {
          raceNumber: c.race_number,
          track: hipId,
          remates: [],
          remateGanadorId: progInfo?.remateGanadorId ?? null,
          premioRemate: progInfo?.premioRemate ?? 0,
        });
      });

      rematesDelJugador.forEach((r) => {
        const carreraInfo = carrerasMap.get(String(r.carrera_id));
        if (carreraInfo) {
          const esGanador = carreraInfo.remateGanadorId === String(r.id);
          const montoPremio = esGanador ? carreraInfo.premioRemate : 0;

          carreraInfo.remates.push({
            ...r,
            esGanador,
            montoPremio,
          });
        }
      });

      const carrerasReporte = Array.from(carrerasMap.values()).filter((c) => c.remates.length > 0);
      return { carrerasReporte, saldoJugador };
    },
  });

  const dataRes = reportQ.data;
  const carrerasReporte = dataRes?.carrerasReporte ?? [];
  const saldoJugador = dataRes?.saldoJugador ?? 0;

  let totalGeneralRemates = 0;
  let totalPremiosRemates = 0;
  carrerasReporte.forEach((c) => {
    c.remates.forEach((r: any) => {
      totalGeneralRemates += Number(r.precio1 || 0);
      if (r.esGanador) {
        totalPremiosRemates += Number(r.montoPremio || 0);
      }
    });
  });

  const resultadoRemates = totalPremiosRemates - totalGeneralRemates;

  const handleEnviarWhatsAppRemates = () => {
    let msg = `🏇 *ESTADO DE CUENTA DE REMATES - SOLUTORRES* 🏇\n` +
              `👤 Jugador: ${playerName}\n` +
              `📅 Fecha: ${fecha}\n` +
              `💰 Resultado Remates: Bs. ${bs(resultadoRemates)}\n\n` +
              `🏁 *DETALLE DE REMATES CARRERA POR CARRERA:*\n`;

    carrerasReporte.forEach((c) => {
      msg += `\n📌 *${c.raceNumber}ª Carrera*\n`;
      c.remates.forEach((r: any) => {
        const precio = Number(r.precio1 || 0);
        msg += `   • Caballo #${r.numero} ${r.nombre}\n` +
               `     💵 Precio Tabla: Bs. ${bs(precio)}\n` +
               `     💰 Premio Pagado: Bs. ${bs(r.montoPremio)}\n`;
      });
    });

    msg += `\n----------------------------\n` +
           `💰 *TOTAL REMATES:* Bs. ${bs(totalGeneralRemates)}\n` +
           `🏆 *TOTAL PREMIOS:* Bs. ${bs(totalPremiosRemates)}\n` +
           `🎯 *RESULTADO JORNADA:* Bs. ${bs(resultadoRemates)}`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    toast.success("¡Reporte con resultado de remates generado para WhatsApp!");
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto bg-[#060a08] border-2 border-[#00ff66]/70 text-white font-mono shadow-[0_0_40px_rgba(0,255,102,0.25)]">
        <DialogHeader className="border-b border-[#00ff66]/30 pb-3 flex flex-row items-center justify-between">
          <div>
            <DialogTitle className="text-lg sm:text-xl font-black text-[#00ff66] flex items-center gap-2">
              <Trophy className="h-6 w-6" /> Reporte de Remates — {playerName}
            </DialogTitle>
            <div className="flex items-center gap-2 mt-1 text-xs">
              <span className="text-slate-400">Jornada: {fecha}</span>
              <span className={`px-2.5 py-0.5 rounded-full border font-bold ${resultadoRemates >= 0 ? "text-[#00ff66] bg-emerald-950/60 border-emerald-500/40" : "text-rose-400 bg-rose-950/60 border-rose-500/40"}`}>
                Resultado: Bs. {bs(resultadoRemates)}
              </span>
            </div>
          </div>
        </DialogHeader>

        {reportQ.isLoading ? (
          <p className="py-12 text-center text-[#00ff66] animate-pulse">Cargando remates y cálculo de la jornada...</p>
        ) : carrerasReporte.length === 0 ? (
          <p className="py-12 text-center text-slate-400">No se encontraron remates adjudicados para este jugador en esta fecha.</p>
        ) : (
          <div className="space-y-4 mt-3">
            <Button
              onClick={handleEnviarWhatsAppRemates}
              className="w-full bg-[#25D366] hover:bg-[#20ba5a] text-black font-black uppercase text-xs h-12 shadow-[0_0_20px_rgba(37,211,102,0.3)] flex items-center justify-center gap-2 font-mono"
            >
              <MessageCircle className="h-5 w-5 fill-black" /> 📱 Enviar Reporte de Remates por WhatsApp
            </Button>

            {carrerasReporte.map((c: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-[#00ff66]/30 bg-black p-4 space-y-3 font-mono">
                <h3 className="text-sm font-black text-amber-400 uppercase border-b border-[#00ff66]/20 pb-1">
                  🏁 {c.raceNumber}ª Carrera
                </h3>
                <div className="space-y-2.5">
                  {c.remates.map((r: any, rIdx: number) => {
                    const precio = Number(r.precio1 || 0);
                    return (
                      <div key={rIdx} className="rounded-lg bg-zinc-950 p-3 border border-zinc-800 space-y-1.5 text-xs font-mono">
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-[#00ff66] text-sm">
                            🐎 Caballo #${r.numero} ${r.nombre}
                          </span>
                          <span className={`font-black uppercase ${r.esGanador ? "text-[#00ff66]" : r.retirado ? "text-rose-400" : "text-amber-300"}`}>
                            {r.esGanador ? "🏆 GANADOR" : r.retirado ? "[RETIRADO]" : "ADJUDICADO"}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-slate-300 pt-1 border-t border-zinc-900">
                          <div>Precio Tabla: <strong className="text-amber-400 font-mono">Bs. {bs(precio)}</strong></div>
                          <div>Premio Pagado: <strong className="text-[#00ff66] font-mono font-black text-sm">Bs. {bs(r.montoPremio)}</strong></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-[#00ff66]/30 pt-4 mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 font-mono bg-black/60 p-3 rounded-xl">
          <div className="text-xs space-y-0.5 text-slate-300">
            <div>Total Remates: <strong className="text-amber-400">Bs. {bs(totalGeneralRemates)}</strong></div>
            <div>Total Premios: <strong className="text-[#00ff66]">Bs. {bs(totalPremiosRemates)}</strong></div>
            <div>Resultado Jornada: <strong className={`font-black text-sm ${resultadoRemates >= 0 ? "text-[#00ff66]" : "text-rose-400"}`}>Bs. {bs(resultadoRemates)}</strong></div>
          </div>
          <Button onClick={onClose} className="bg-[#00ff66] hover:bg-[#00ff66]/80 text-black font-black h-11 px-6 uppercase text-xs">
            Cerrar Ventana
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
