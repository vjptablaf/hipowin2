/* eslint-disable */
// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Layers, RefreshCw, Calendar as CalendarIcon, Trophy, Wallet, Award, Share2, Sparkles, Eye, Ban, Tv, ArrowLeft } from "lucide-react";
import type { Race } from "@/lib/tabla";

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

  const perfilesQ = useQuery({
    queryKey: ["all-profiles-map"],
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
    if (clean.toUpperCase() === "CASA") return "CASA";
    return perfilesMap[clean] || clean;
  };

  const hipQuery = useQuery({
    queryKey: ["remates-hips", fecha],
    queryFn: async () => {
      const { data: progs, error: progError } = await supabase.from("programa").select("idhip").eq("fecha", fecha);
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
        .select("idprog, carrera, hora, bloquea_ok, remate_cerrado, remate_ganador, pote_casa")
        .eq("idhip", hip)
        .eq("fecha", fecha)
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
        supabase.from("profiles").select("balance").eq("id", userId).maybeSingle(),
      ]);
      return {
        isAdmin: (roles ?? []).some((x: any) => x.role === "admin" || x.role === "superadmin"),
        saldoActual: Number((perfil as any)?.balance) || 0,
      };
    },
  });
  
  const isAdmin = rolQ.data?.isAdmin === true;
  const saldoActualUsuario = rolQ.data?.saldoActual ?? 0;

  // MUTACIÓN DE RETIRO CON CAPTURA EXacta DEL ERROR DE BASE DE DATOS
  const retirarEjemplarMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      const msg = remateCerrado
        ? `¿Retirar al ejemplar #${r.numero} ${r.nombre}? Su tabla quedará en 0 y se reembolsará el monto al saldo del apostador.`
        : `¿Retirar al ejemplar #${r.numero} ${r.nombre}? (Remate abierto).`;

      if (!window.confirm(msg)) return null;

      const precioOriginal = Number(r.precio1) || 0;
      const rawApostador = (r.apostador1 || "").trim();

      console.log("🔍 Intentando retirar ejemplar ID:", r.id, "Carrera ID:", r.carrera_id);

      // 1. Intentamos actualizar la tabla remates
      const { data: updateData, error: retErr } = await supabase
        .from("remates")
        .update({
          retirado: true,
          precio1: 0,
          apostador1: "CASA",
        })
        .eq("id", r.id)
        .select();

      if (retErr) {
        console.error("❌ Error devuelto por Supabase al hacer PATCH en remates:", retErr);
        throw new Error(retErr.message || "La base de datos rechazó el retiro del ejemplar.");
      }

      console.log("✅ Ejemplar actualizado con éxito en Supabase:", updateData);

      let reembolsadoOk = false;

      // 2. Si el remate está cerrado, acreditamos el saldo al apostador
      if (remateCerrado && precioOriginal > 0 && rawApostador && rawApostador.toUpperCase() !== "CASA") {
        const { data: perfilesList } = await supabase.from("profiles").select("id, display_name, email, balance");
        const upperKey = rawApostador.toUpperCase();

        let resolvedProfile = (perfilesList || []).find((p: any) => {
          const pId = String(p.id || "").trim().toUpperCase();
          const pEmail = String(p.email || "").trim().toUpperCase();
          const pName = String(p.display_name || "").trim().toUpperCase();
          const pPrefijo = pEmail.split("@")[0].trim().toUpperCase();
          return pId === upperKey || pEmail === upperKey || pName === upperKey || pPrefijo === upperKey;
        });

        if (resolvedProfile) {
          const targetId = resolvedProfile.id;
          const saldoActual = Number(resolvedProfile.balance) || 0;
          const nuevoBalance = saldoActual + precioOriginal;

          const { error: upBalErr } = await supabase
            .from("profiles")
            .update({ balance: nuevoBalance })
            .eq("id", targetId);

          if (upBalErr) throw upBalErr;

          try {
            await supabase.from("movimientos").insert({
              player_id: targetId,
              tipo: "reembolso",
              monto: precioOriginal,
              descripcion: `Reembolso por retiro de ejemplar #${r.numero} ${r.nombre}`,
              created_at: new Date().toISOString(),
            });
          } catch (mErr) {
            console.warn("⚠️ Advertencia al registrar movimiento de reembolso:", mErr);
          }

          reembolsadoOk = true;
        }
      }

      return { r, reembolsadoOk, montoReembolsado: precioOriginal };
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
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
      queryClient.invalidateQueries({ queryKey: ["all-profiles-map"] });
    },
    onError: (e: Error) => {
      console.error("❌ Error detallado en mutación de retiro:", e);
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

      if (r.apostador1 === userId || String(r.apostador1 || "").toUpperCase() === String(userName).toUpperCase()) {
        usuarioTotal += p1;
      }
    });

    const neto = (v: number) => Math.round((v + poteCasaConfirmado) * (1 - porcRetRem / 100) * 100) / 100;
    return {
      totalTabla1: neto(t1),
      montoJugadoUsuario: usuarioTotal,
      brutoTotal: t1 + poteCasaConfirmado,
    };
  }, [remates, userId, userName, porcRetRem, poteCasaConfirmado]);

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
      className="min-h-screen bg-black text-slate-100 pb-24 select-none"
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

      <div className="mx-auto w-full max-w-4xl px-2 sm:px-4 pt-2">
        {pulling && (
          <div className="py-2 text-center text-xs font-mono text-[#00ff66] animate-pulse bg-emerald-950/40 rounded-lg mb-2">
            ↓ Suelta para actualizar monitor...
          </div>
        )}

        <AppNav title="Monitor de Remates en Vivo" />

        <div className="my-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            to="/carreras"
            className="h-12 px-4 rounded-xl border border-zinc-700 bg-black/90 text-zinc-300 hover:text-white hover:border-emerald-500 font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
          </Link>

          <Link
            to="/monitorear_TABLA_FIJA"
            className="h-12 px-4 rounded-xl border border-[#00ff66]/40 bg-black text-[#00ff66] hover:bg-[#00ff66]/10 font-bold text-sm flex items-center justify-center gap-2 transition-all"
          >
            <Tv className="h-5 w-5 text-[#00ff66]" />
            <span className="uppercase tracking-wide">MONITOREAR TABLA FIJA</span>
          </Link>

          <Link
            to="/monitorear"
            className="h-12 px-4 rounded-xl border-2 border-[#00ff66] bg-[#00ff66]/20 text-[#00ff66] font-black text-sm flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(0,255,102,0.3)] transition-all"
          >
            <Tv className="h-5 w-5 text-[#00ff66]" />
            <span className="uppercase tracking-wide">MONITOREAR WIN</span>
          </Link>
        </div>

        <div className="my-3 flex items-center justify-between gap-2 flex-wrap">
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
              className="h-11 px-3 bg-black border-emerald-500 text-[#00ff66] hover:bg-emerald-950 font-black text-sm"
              onClick={compartirWhatsApp}
            >
              <Share2 className="h-4 w-4 text-[#00ff66] mr-1" />
              WhatsApp
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-11 px-3 bg-black border-emerald-500 text-[#00ff66] hover:bg-emerald-950 font-black text-sm"
              disabled={isRefreshing}
              onClick={() => { void rematesQ.refetch(); void carrerasQuery.refetch(); }}
            >
              <RefreshCw className={`h-4 w-4 text-[#00ff66] mr-1 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "..." : "Sincronizar"}
            </Button>
          </div>
        </div>

        <div className="my-3 space-y-3 rounded-2xl border-2 border-emerald-500/40 bg-neon-card p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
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

            <div className="space-y-1">
              <label className="block text-xs uppercase tracking-widest text-[#00ff66] font-bold">
                Hipódromo
              </label>
              <select
                value={hip}
                onChange={(e) => {
                  setHip(e.target.value);
                  setRaceId("");
                }}
                className="neon-input h-12 w-full rounded-md px-3 text-base font-bold focus:outline-none"
              >
                <option value="" className="bg-zinc-950 text-slate-300">Selecciona hipódromo</option>
                {hipodromos.map((h) => (
                  <option key={h.idhip} value={h.idhip} className="bg-zinc-950 text-[#00ff66]">
                    {h.nomhip.trim()}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs uppercase tracking-widest text-[#00ff66] font-bold">
                Carrera
              </label>
              <select
                value={raceId}
                onChange={(e) => setRaceId(e.target.value)}
                className="neon-input h-12 w-full rounded-md px-3 text-base font-bold focus:outline-none"
              >
                <option value="" className="bg-zinc-950 text-slate-300">Selecciona carrera</option>
                {carreras.map((c: any) => (
                  <option key={c.id} value={c.id} className="bg-zinc-950 text-[#00ff66]">
                    {c.race_number}ª Carrera {c.status === "closed" ? "(CERRADA)" : ""} {c.hora ? `(${c.hora})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="my-4 rounded-2xl border-4 border-amber-400 bg-gradient-to-b from-amber-950/60 via-black to-black p-5 shadow-[0_0_35px_rgba(251,191,36,0.35)] space-y-4">
          <div className="flex items-center justify-between border-b border-amber-500/40 pb-3">
            <h3 className="text-xl sm:text-2xl font-black uppercase text-amber-300 flex items-center gap-2.5 drop-shadow-[0_0_10px_rgba(251,191,36,0.6)]">
              <Sparkles className="h-7 w-7 text-amber-400 animate-pulse" /> POTE DE LA CASA
            </h3>
            <span className="text-xs font-mono font-black bg-amber-500 text-black px-3 py-1 rounded-full uppercase tracking-wider">
              MONITOR
            </span>
          </div>

          <div className="w-full text-center bg-black py-4 rounded-xl border-2 border-amber-400 shadow-[inset_0_0_15px_rgba(251,191,36,0.2)]">
            <span className="font-mono font-black text-4xl sm:text-5xl text-amber-300 tracking-tight drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]">
              Bs. {poteCasaConfirmado.toLocaleString("es-VE")}
            </span>
          </div>
        </div>

        <div className="my-4 rounded-2xl border-2 border-emerald-500 bg-[#040806] p-4 shadow-[0_0_20px_rgba(0,255,102,0.15)] space-y-3">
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
              <span className="font-display text-3xl sm:text-4xl font-black text-[#00ff66] truncate block">
                Bs. {totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
          <div className="text-center text-xs font-mono text-slate-300">
            Retención {porcRetRem.toLocaleString("es-VE")}% · Bruto Acumulado Bs. {brutoTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
          </div>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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

                    {isAdmin && !r.retirado && (
                      <button
                        type="button"
                        title="Retirar Ejemplar"
                        disabled={retirarEjemplarMutation.isPending}
                        onClick={() => retirarEjemplarMutation.mutate(r)}
                        className="shrink-0 rounded-lg border-2 border-rose-500 bg-rose-950/40 p-2.5 text-rose-400 hover:bg-rose-900 hover:text-white transition-all shadow-[0_0_10px_rgba(244,63,94,0.3)] cursor-pointer"
                      >
                        <Ban className="h-5 w-5" />
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl bg-zinc-950 border-2 border-amber-500/30 p-3 text-center">
                    <span className="text-[10px] uppercase text-amber-300/70 font-mono font-black tracking-widest block mb-1">
                      MONTO ACTUAL
                    </span>
                    <span className="font-mono font-black text-2xl text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.3)] block">
                      Bs. {precioNum.toLocaleString("es-VE")}
                    </span>
                    <div className={`text-xs font-black font-mono truncate max-w-full mt-2 pt-2 border-t border-zinc-800 ${apostadorNombre === "CASA" ? "text-slate-500" : "text-[#00ff66]"}`}>
                      {r.retirado ? "---" : apostadorNombre}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
