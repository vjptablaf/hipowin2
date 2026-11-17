/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Layers, RefreshCw, Calendar as CalendarIcon, Trophy, Wallet, Lock, Unlock, Save, Award, Ban, BookOpen, Share2, X, TrendingUp, Home, PlusCircle, Info, Sparkles, Check } from "lucide-react";
import type { Race } from "@/lib/tabla";

export const Route = createFileRoute("/_authenticated/remates")({
  head: () => ({
    meta: [
      { title: "Gestión de Remates Hípicos" },
      { name: "description", content: "Pizarra de remates de Tabla Fija con tablas configuradas por carrera y resultados hípicos." },
      { property: "og:title", content: "Remates Hípicos | Tabla Fija" },
      { property: "og:description", content: "Tablas de remates y resultados por carrera en Softhípico." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RematesView,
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

function calcularProximoPrecio(precioActual: number): number {
  const actual = Number(precioActual) || 0;
  if (actual < 1000) return actual + 200;
  if (actual < 10000) return actual + 500;
  if (actual < 20000) return actual + 1000;
  if (actual < 30000) return actual + 2000;
  return actual + 2500;
}

function RematesView() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();

  const userId = session?.userId || session?.profile?.id;
  const userName = session?.profile?.display_name || session?.email || "JUGADOR";

  const isUsuarioCasa = userName.trim().toUpperCase() === "CASA" || userName.trim().toUpperCase().includes("CASA");

  const [fecha, setFecha] = useState(todayISO);
  const [hip, setHip] = useState("");
  const [raceId, setRaceId] = useState<string>("");

  const [montoPoteCasa, setMontoPoteCasa] = useState<string>("0");
  const [poteCasaConfirmado, setPoteCasaConfirmado] = useState<number>(0);

  const [inputsLocales, setInputsLocales] = useState<Record<string, { p1: string }>>({});
  const [showReglasModal, setShowReglasModal] = useState(false);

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
      toast.success("¡Pizarra actualizada!");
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
  const carreraCerrada = carreraSeleccionada?.status === "closed" || (carreraSeleccionada as any)?.bloquea_ok === true || remateCerrado;

  useEffect(() => {
    if (carreraSeleccionada) {
      const val = Number((carreraSeleccionada as any).pote_casa) || 0;
      setPoteCasaConfirmado(val);
      setMontoPoteCasa(String(val));
    }
  }, [carreraSeleccionada]);

  const rolQ = useQuery({
    enabled: !!userId,
    queryKey: ["remates-rol", userId],
    refetchInterval: 3000,
    queryFn: async () => {
      const [{ data: roles }, { data: perfil }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", userId),
        supabase.from("profiles").select("remate_sin_saldo, balance").eq("id", userId).maybeSingle(),
      ]);
      return {
        isAdmin: (roles ?? []).some((x: any) => x.role === "admin" || x.role === "superadmin"),
        sinSaldo: Number((perfil as any)?.remate_sin_saldo) || 0,
        saldoActual: Number((perfil as any)?.balance) || 0,
      };
    },
  });
  const isAdmin = rolQ.data?.isAdmin === true;
  const saldoActualUsuario = rolQ.data?.saldoActual ?? 0;
  const bloqueadoSinSaldo = !isAdmin && (rolQ.data?.sinSaldo ?? 0) >= 3;

  const guardarPoteCasaMutation = useMutation({
    mutationFn: async (monto: number) => {
      const { error } = await supabase.from("programa").update({ pote_casa: monto }).eq("idprog", Number(raceId));
      if (error) throw error;
      return monto;
    },
    onSuccess: (m) => {
      setPoteCasaConfirmado(m);
      toast.success(`Pote de Casa fijado en Bs. ${m.toLocaleString("es-VE")}`);
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cerrarRemateMutation = useMutation({
    mutationFn: async () => {
      if (!raceId) throw new Error("No hay ninguna carrera seleccionada.");
      if (!window.confirm("¿Cerrar el remate de esta carrera? Se debita saldo de las tablas y el Pote de la Casa.")) return null;

      const numRaceId = Number(raceId);

      const { error: progErr } = await supabase
        .from("programa")
        .update({ remate_cerrado: true })
        .eq("idprog", numRaceId);

      if (progErr) throw new Error(`Error al cerrar programa: ${progErr.message}`);

      const { data: rematesList, error: rematesErr } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", numRaceId)
        .eq("retirado", false);

      if (rematesErr) throw new Error(`Error al leer remates: ${rematesErr.message}`);

      const { data: perfilesList, error: perfErr } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance, remate_sin_saldo");

      if (perfErr) throw new Error(`Error al leer perfiles: ${perfErr.message}`);

      const totalesPorUsuario: Record<string, number> = {};
      const jugadasPorUsuario: Array<{ remate_id: string; tabla: string; monto: number; targetId: string; numero: number }> = [];

      for (const r of rematesList || []) {
        const precio = Number(r.precio1) || 0;
        const rawKey = (r.apostador1 || "").trim();

        if (precio > 0 && rawKey && rawKey.toUpperCase() !== "CASA") {
          const upperKey = rawKey.toUpperCase();

          let resolvedProfile = (perfilesList || []).find((p: any) => {
            const pId = String(p.id || "").trim().toUpperCase();
            const pEmail = String(p.email || "").trim().toUpperCase();
            const pName = String(p.display_name || "").trim().toUpperCase();
            const pPrefijo = pEmail.split("@")[0].trim().toUpperCase();

            return pId === upperKey || pEmail === upperKey || pName === upperKey || pPrefijo === upperKey;
          });

          const targetId = resolvedProfile ? resolvedProfile.id : null;

          if (targetId) {
            totalesPorUsuario[targetId] = (totalesPorUsuario[targetId] || 0) + precio;
            jugadasPorUsuario.push({
              remate_id: r.id,
              tabla: "p1",
              monto: precio,
              targetId: targetId,
              numero: r.numero,
            });
          }
        }
      }

      let v_cobrados = 0;
      let v_sin_saldo = 0;

      for (const [targetId, montoTotalJugado] of Object.entries(totalesPorUsuario)) {
        const { data: freshProf } = await supabase
          .from("profiles")
          .select("balance, remate_sin_saldo")
          .eq("id", targetId)
          .single();

        if (!freshProf) continue;
        const saldoActual = Number(freshProf.balance) || 0;

        if (saldoActual >= montoTotalJugado) {
          const { error: rpcErr } = await supabase.rpc("debitar_saldo_jugador", {
            _player_id: targetId,
            _monto: montoTotalJugado,
          });

          if (rpcErr) {
            await supabase
              .from("profiles")
              .update({ balance: saldoActual - montoTotalJugado })
              .eq("id", targetId);
          }

          try {
            await supabase.from("movimientos").insert({
              player_id: targetId,
              tipo: "remate",
              monto: -montoTotalJugado,
              descripcion: `Cobro cierre de remate Carrera #${carreraSeleccionada?.race_number || raceId}`,
              created_at: `${fecha}T12:00:00.000Z`,
            });
          } catch (mErr) {
            console.warn("⚠️ No se pudo insertar en movimientos:", mErr);
          }

          v_cobrados++;
        } else {
          const jugadasDelUser = jugadasPorUsuario.filter((j) => j.targetId === targetId);
          for (const j of jugadasDelUser) {
            await supabase.from("remates").update({ precio1: 0, apostador1: "CASA" }).eq("id", j.remate_id);
          }

          await supabase
            .from("profiles")
            .update({ remate_sin_saldo: (Number(freshProf.remate_sin_saldo) || 0) + 1 })
            .eq("id", targetId);

          v_sin_saldo++;
        }
      }

      return { cobrados: v_cobrados, sin_saldo: v_sin_saldo };
    },
    onSuccess: (d) => {
      if (!d) return;
      toast.success(`Remate cerrado con éxito. Jugadores cobrados: ${d.cobrados} · Sin saldo: ${d.sin_saldo}`);
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
      queryClient.invalidateQueries({ queryKey: ["all-profiles-map"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const abrirRemateMutation = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("Solo el administrador puede abrir el remate.");
      if (!window.confirm("¿Abrir nuevamente el remate para esta carrera?")) return null;
      
      const { error } = await supabase
        .from("programa")
        .update({ remate_cerrado: false, remate_ganador: null, premio_remate: 0 })
        .eq("idprog", Number(raceId));

      if (error) throw error;
      return true;
    },
    onSuccess: (res) => {
      if (!res) return;
      toast.success("Remate abierto con éxito. ¡Ya se puede seleccionar y pujar de nuevo!");
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // MUTACIÓN DE GANADOR ACTUALIZADA CON LA FECHA DE LA CARRERA EN CREATED_AT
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

        const { error: movErr } = await supabase.from("movimientos").insert({
          player_id: targetId,
          tipo: "remate",
          monto: totalTabla1,
          descripcion: `Pago de Remate Ganador de la Última Carrera - Caballo #${r.numero} ${r.nombre}`,
          created_at: `${fecha}T12:00:00.000Z`,
        });

        if (movErr) {
          console.error("❌ Error al insertar movimiento de premio:", movErr);
          throw new Error(`Se actualizó el saldo pero falló el registro en movimientos: ${movErr.message}`);
        }
      } else {
        throw new Error(`No se encontró perfil de usuario para acreditar el premio al apostador: "${rawApostador}"`);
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
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
      queryClient.invalidateQueries({ queryKey: ["all-profiles-map"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const retirarEjemplarMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      if (!isAdmin) throw new Error("Solo el administrador puede retirar ejemplares.");
      if (!window.confirm(`¿Retirar al ejemplar #${r.numero} ${r.nombre}? Su tabla quedará en 0 y se reembolsará el dinero si el remate ya estaba cerrado.`)) return null;

      const { error: retErr } = await supabase
        .from("remates")
        .update({
          retirado: true,
          precio1: 0, apostador1: "CASA",
        })
        .eq("id", r.id);

      if (retErr) throw retErr;

      let reembolsosContador = 0;

      if (remateCerrado) {
        const precio = Number(r.precio1) || 0;
        const rawKey = (r.apostador1 || "").trim();

        if (precio > 0 && rawKey && rawKey.toUpperCase() !== "CASA") {
          const { data: perfilesList } = await supabase.from("profiles").select("id, display_name, email, balance");
          const upperKey = rawKey.toUpperCase();

          let resolvedProfile = (perfilesList || []).find((p: any) => {
            const pId = String(p.id || "").trim().toUpperCase();
            const pEmail = String(p.email || "").trim().toUpperCase();
            const pName = String(p.display_name || "").trim().toUpperCase();
            return pId === upperKey || pEmail === upperKey || pName === upperKey;
          });

          const targetId = resolvedProfile ? resolvedProfile.id : null;

          if (targetId) {
            const { data: freshProf } = await supabase.from("profiles").select("balance").eq("id", targetId).single();
            const saldoActual = Number(freshProf?.balance) || 0;
            const nuevoBalance = saldoActual + precio;

            await supabase.from("profiles").update({ balance: nuevoBalance }).eq("id", targetId);

            try {
              await supabase.from("movimientos").insert({
                player_id: targetId,
                tipo: "reembolso",
                monto: precio,
                descripcion: `Reembolso por retiro de ejemplar #${r.numero} ${r.nombre}`,
                created_at: `${fecha}T12:00:00.000Z`,
              });
            } catch (e) {
              console.warn("⚠️ No se insertó reembolso en movimientos:", e);
            }

            reembolsosContador++;
          }
        }
      }

      return { r, reembolsos: reembolsosContador };
    },
    onSuccess: ({ r, reembolsos }) => {
      toast.success(remateCerrado ? `Ejemplar #${r.numero} retirado con ${reembolsos} reembolso.` : `Ejemplar #${r.numero} retirado.`);
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rematesQ = useQuery({
    queryKey: ["remates-admin", hip, fecha, raceId],
    enabled: !!raceId && raceId !== "",
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", raceId)
        .order("numero", { ascending: true });

      if (error) throw error;
      
      const map: Record<string, { p1: string }> = {};
      (data ?? []).forEach((r: RemateRow) => {
        map[r.id] = {
          p1: String(r.precio1 ?? 0),
        };
      });
      setInputsLocales(map);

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

  // MUTACIÓN DE PUJA CON VALIDACIÓN DE SALDO EN TIEMPO REAL
  const incrementarProximoPrecioMutation = useMutation({
    mutationFn: async ({ r, nuevoPrecio }: { r: RemateRow; nuevoPrecio: number }) => {
      if (!isAdmin && carreraCerrada) throw new Error("Esta carrera está cerrada.");
      if (!userId) throw new Error("Usuario no autenticado.");

      if (!isAdmin) {
        const { data: perfilFresh, error: perfErr } = await supabase
          .from("profiles")
          .select("balance")
          .eq("id", userId)
          .single();

        if (perfErr || !perfilFresh) {
          throw new Error("No se pudo verificar tu saldo actual.");
        }

        const saldoActualJugador = Number(perfilFresh.balance) || 0;
        if (saldoActualJugador < nuevoPrecio) {
          throw new Error(`Saldo insuficiente. Tienes Bs. ${saldoActualJugador.toLocaleString("es-VE")} y la puja requiere Bs. ${nuevoPrecio.toLocaleString("es-VE")}.`);
        }
      }

      const payload = {
        precio1: nuevoPrecio,
        apostador1: userId,
      };

      const { error: updateRemateErr } = await supabase.from("remates").update(payload).eq("id", r.id);
      if (updateRemateErr) throw updateRemateErr;

      return { r, nuevoPrecio };
    },
    onSuccess: ({ r, nuevoPrecio }) => {
      toast.success(`¡Puja exitosa de Bs. ${nuevoPrecio.toLocaleString("es-VE")} en #${r.numero} ${r.nombre}!`);
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const compartirWhatsApp = () => {
    if (!hipSeleccionado || !carreraSeleccionada) {
      toast.error("Selecciona un hipódromo y carrera primero.");
      return;
    }

    let texto = `🏇 *PIZARRA DE REMATES* 🏇\n`;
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
            ↓ Suelta para actualizar pizarra...
          </div>
        )}

        <AppNav title="Pizarra de Remates en Vivo" />

        <div className="my-3 flex items-center justify-between gap-2 flex-wrap">
          <div className="text-base font-mono text-slate-300 truncate flex items-center gap-3 flex-wrap">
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
              className="h-11 px-3 bg-black border-amber-500 text-amber-400 hover:bg-amber-950 font-black text-sm"
              onClick={() => setShowReglasModal(true)}
            >
              <BookOpen className="h-4 w-4 text-amber-400 mr-1" />
              Reglas
            </Button>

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
              {isRefreshing ? "..." : "Refrescar"}
            </Button>
          </div>
        </div>

        <div className="my-3 rounded-xl border-2 border-amber-500 bg-amber-950/30 p-3 text-center shadow-[0_0_15px_rgba(245,158,11,0.2)]">
          <div className="flex items-center justify-center gap-1.5 text-amber-400 font-black text-xs sm:text-sm uppercase mb-1">
            <Info className="h-4 w-4 shrink-0" />
            <span>Regla de Pujas por Tramos</span>
          </div>
          <p className="text-[11px] sm:text-xs font-mono font-extrabold text-amber-200 uppercase tracking-tight">
            Hasta 1.000: <span className="text-[#00ff66]">+200</span> | 1K a 10K: <span className="text-[#00ff66]">+500</span> | 10K a 20K: <span className="text-[#00ff66]">+1.000</span> | 20K a 30K: <span className="text-[#00ff66]">+2.000</span> | 30K+: <span className="text-[#00ff66]">+2.500</span>
          </p>
        </div>

        <div className="my-4 rounded-2xl border-4 border-amber-400 bg-gradient-to-b from-amber-950/60 via-black to-black p-5 shadow-[0_0_35px_rgba(251,191,36,0.35)] space-y-4">
          <div className="flex items-center justify-between border-b border-amber-500/40 pb-3">
            <h3 className="text-xl sm:text-2xl font-black uppercase text-amber-300 flex items-center gap-2.5 drop-shadow-[0_0_10px_rgba(251,191,36,0.6)]">
              <Sparkles className="h-7 w-7 text-amber-400 animate-pulse" /> CUADRO POTE DE LA CASA
            </h3>
            <span className="text-xs font-mono font-black bg-amber-500 text-black px-3 py-1 rounded-full uppercase tracking-wider">
              APORTACIÓN CASA
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-3">
            {isAdmin || isUsuarioCasa ? (
              <div className="relative w-full sm:flex-1">
                <Input
                  type="number"
                  step="100"
                  inputMode="decimal"
                  disabled={carreraCerrada}
                  value={montoPoteCasa}
                  onChange={(e) => setMontoPoteCasa(e.target.value)}
                  placeholder="Monto a dar por Casa"
                  className="h-16 text-3xl font-black text-amber-300 bg-black border-2 border-amber-400 text-center rounded-xl shadow-[inset_0_0_15px_rgba(251,191,36,0.2)] focus:border-amber-300"
                />
              </div>
            ) : (
              <div className="w-full text-center bg-black py-3 rounded-xl border-2 border-amber-400 shadow-[inset_0_0_15px_rgba(251,191,36,0.2)] sm:flex-1">
                <span className="font-mono font-black text-3xl sm:text-4xl text-amber-300 tracking-tight drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                  {Number(montoPoteCasa || 0).toLocaleString("es-VE")}
                </span>
              </div>
            )}

            {(isAdmin || isUsuarioCasa) && (
              <Button
                disabled={carreraCerrada || guardarPoteCasaMutation.isPending}
                onClick={() => guardarPoteCasaMutation.mutate(Number(montoPoteCasa) || 0)}
                className="w-full sm:w-auto h-16 px-8 bg-amber-400 hover:bg-amber-300 text-black font-black text-lg uppercase rounded-xl flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(251,191,36,0.4)] active:scale-95"
              >
                <PlusCircle className="h-7 w-7" /> FIJAR POTE
              </Button>
            )}
          </div>

          {poteCasaConfirmado > 0 && (
            <div className="rounded-xl bg-black border-2 border-amber-400/80 p-3 text-center shadow-[inset_0_0_15px_rgba(251,191,36,0.15)]">
              <span className="text-xs uppercase font-mono text-amber-400 font-bold tracking-widest block mb-0.5">
                POTE ACTUAL SUMADO A TABLA
              </span>
              <span className="font-display text-3xl sm:text-4xl font-black text-amber-300 tracking-tight font-mono drop-shadow-[0_0_12px_rgba(251,191,36,0.5)]">
                Bs. {poteCasaConfirmado.toLocaleString("es-VE")}
              </span>
            </div>
          )}
        </div>

        {showReglasModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-2xl border-2 border-amber-500 bg-[#0c0802] p-6 shadow-[0_0_30px_rgba(245,158,11,0.3)]">
              <div className="flex items-center justify-between border-b border-amber-500/30 pb-3 mb-4">
                <h3 className="text-base font-black uppercase text-amber-400 flex items-center gap-2">
                  <BookOpen className="h-5 w-5" /> Reglamento General
                </h3>
                <button
                  onClick={() => setShowReglasModal(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-black/80 p-4 text-center">
                <p className="text-base font-extrabold leading-relaxed text-amber-200 uppercase tracking-wide">
                  JUGADOR QUE REALIZE JUGADA SIN SALDO A LA 3ERA OPORTUNIDAD SE BLOQUEARA PARA LA JUGADA DEL REMATE.
                </p>
              </div>
              <div className="mt-5 flex justify-end">
                <Button
                  className="w-full h-12 bg-amber-500 hover:bg-amber-400 text-black font-black uppercase text-base"
                  onClick={() => setShowReglasModal(false)}
                >
                  ENTENDIDO
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="my-3 space-y-3 rounded-2xl border-2 border-emerald-500/40 bg-neon-card p-4">
          <div className="space-y-1 max-w-xs">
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

          <div className="space-y-2 pt-2">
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
            {hipodromos.length === 0 && (
              <p className="text-xs font-mono text-slate-500">No hay hipódromos con remates válidos para esta fecha.</p>
            )}
          </div>

          <div className="space-y-2 pt-2">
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
            {carreras.length === 0 && (
              <p className="text-xs font-mono text-slate-500">Selecciona un hipódromo para ver las carreras disponibles.</p>
            )}
          </div>

          {carreraCerrada && (
            <div className="rounded-xl bg-rose-950/70 border-2 border-rose-500 p-3 text-center text-sm font-extrabold text-rose-200 flex items-center justify-center gap-2 mt-3">
              <Lock className="h-5 w-5" /> {remateCerrado ? "Remate cerrado." : "Carrera cerrada por el admin."} Solo lectura.
            </div>
          )}
          {bloqueadoSinSaldo && (
            <div className="rounded-xl bg-rose-950/70 border-2 border-rose-500 p-3 text-center text-sm font-extrabold text-rose-200 mt-3">
              Bloqueado en remates: jugaste 3 veces sin saldo.
            </div>
          )}
          {isAdmin && raceId && (
            <div className="flex gap-2 pt-2">
              {!remateCerrado ? (
                <Button
                  className="flex-1 h-12 bg-rose-600 hover:bg-rose-500 text-white font-black text-sm gap-2"
                  disabled={cerrarRemateMutation.isPending}
                  onClick={() => cerrarRemateMutation.mutate()}
                >
                  <Lock className="h-5 w-5" /> {cerrarRemateMutation.isPending ? "CERRANDO..." : "CERRAR REMATE (DEBITAR SALDO Y POTE)"}
                </Button>
              ) : (
                <Button
                  className="flex-1 h-12 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm gap-2"
                  disabled={abrirRemateMutation.isPending}
                  onClick={() => abrirRemateMutation.mutate()}
                >
                  <Unlock className="h-5 w-5" /> {abrirRemateMutation.isPending ? "ABRIENDO..." : "ABRIR CARRERA / REMATE"}
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="my-4 rounded-2xl border-2 border-emerald-500 bg-[#040806] p-4 shadow-[0_0_20px_rgba(0,255,102,0.15)] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-500/30 pb-3">
            <h4 className="text-base font-black uppercase text-[#00ff66] flex items-center gap-2">
              <Trophy className="h-5 w-5" /> Resumen General
            </h4>
            <div className="flex items-center gap-2 text-sm font-mono text-slate-200 bg-black/80 px-3 py-1.5 rounded-full border border-emerald-500/40">
              <Wallet className="h-4 w-4 text-[#00ff66]" />
              <span>Tu monto: <strong className="text-[#00ff66] font-black text-base">Bs. {montoJugadoUsuario.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-xl bg-black border-2 border-amber-400 p-2.5 shadow-[0_0_12px_rgba(251,191,36,0.3)]">
              <span className="text-xs uppercase font-mono text-amber-400 font-black block">CASA / POTE</span>
              <span className="font-display text-lg sm:text-2xl font-black text-amber-300 truncate block drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]">
                {poteCasaConfirmado.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="rounded-xl bg-black border-2 border-emerald-500/50 p-2.5 shadow-inner">
              <span className="text-xs uppercase font-mono text-slate-400 font-bold block">TABLA NETA</span>
              <span className="font-display text-lg sm:text-2xl font-black text-[#00ff66] truncate block">
                {totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
          <div className="text-center text-xs font-mono text-slate-300">
            Totales netos · Retención {porcRetRem.toLocaleString("es-VE")}% · Bruto Bs. {brutoTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })} · Retenido Bs. {(Math.round(brutoTotal * porcRetRem) / 100).toLocaleString("es-VE", { minimumFractionDigits: 2 })}
          </div>
        </div>

        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
            <h3 className="text-sm font-black uppercase flex items-center gap-2 text-slate-200">
              <Layers className="w-4 h-4 text-[#00ff66]" /> Ejemplares ({remates.length})
            </h3>
            <span className="text-xs text-emerald-400 font-mono font-bold">
              {isAdmin ? "Edita y guarda montos libremente." : "Pulsa el botón amarillo para ofertar."}
            </span>
          </div>

          {rematesQ.isLoading && (
            <div className="flex justify-center py-8">
              <RefreshCw className="w-8 h-8 text-[#00ff66] animate-spin" />
            </div>
          )}

          {!rematesQ.isLoading && remates.length === 0 && (
            <div className="rounded-2xl border border-zinc-800 bg-neon-card p-8 text-center text-sm text-slate-400 font-mono">
              {!raceId ? "Por favor selecciona una carrera." : "No hay ejemplares de remate cargados para esta carrera."}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4">
            {remates.map((r) => {
              const loc = inputsLocales[r.id] || { p1: "0" };
              const precioNum = Number(r.precio1) || 0;
              const apostadorNombre = obtenerNombreApostador(r.apostador1);
              const proximoValor = calcularProximoPrecio(precioNum);

              return (
                <div key={r.id} className="rounded-2xl border-2 border-emerald-500/40 bg-black p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg font-mono text-lg font-black bg-emerald-500 text-black border border-emerald-400">
                        {r.numero}
                      </span>
                      <p className="font-black text-base sm:text-lg uppercase truncate text-white">{r.nombre}</p>

                      <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                        {isAdmin && !r.retirado && (
                          <button
                            type="button"
                            title="Retirar Ejemplar"
                            disabled={retirarEjemplarMutation.isPending}
                            onClick={() => retirarEjemplarMutation.mutate(r)}
                            className="rounded-lg border border-rose-500/80 p-2 text-rose-400 hover:bg-rose-950/60 transition-colors"
                          >
                            <Ban className="h-5 w-5" />
                          </button>
                        )}

                        {isAdmin && !r.retirado && (
                          <button
                            type="button"
                            title="Declarar ganador y acreditar"
                            disabled={ganadorMutation.isPending}
                            onClick={() => ganadorMutation.mutate(r)}
                            className={`rounded-lg border-2 p-2 transition-all shadow-md cursor-pointer ${
                              remateGanador === r.id 
                                ? "border-yellow-400 bg-yellow-400 text-black shadow-[0_0_12px_rgba(250,204,21,0.5)]" 
                                : "border-yellow-500/80 bg-yellow-950/40 text-yellow-400 hover:bg-yellow-900 hover:text-white"
                            }`}
                          >
                            <Award className="h-5 w-5" />
                          </button>
                        )}
                      </div>

                      {remateGanador === r.id && (
                        <Award className="h-6 w-6 shrink-0 text-yellow-400 ml-1" aria-label="Ganador" />
                      )}

                      {r.retirado && (
                        <span className="text-xs font-black text-rose-400 bg-rose-950 px-2 py-1 rounded border border-rose-500 shrink-0">
                          RETIRADO
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 max-w-sm mx-auto">
                    <div className="rounded-xl bg-zinc-950 border-2 border-amber-500/60 p-4 flex flex-col items-center justify-between gap-3 shadow-[0_0_15px_rgba(245,158,11,0.2)]">
                      <span className="text-xs uppercase text-amber-300 font-mono font-black tracking-wider">TABLA OFICIAL</span>
                      
                      <div className="w-full text-center bg-black py-3 rounded-xl border-2 border-amber-400 shadow-[inset_0_0_15px_rgba(251,191,36,0.25)]">
                        <span className="font-mono font-black text-3xl sm:text-4xl text-amber-300 tracking-tight drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                          {Number(loc.p1 || 0).toLocaleString("es-VE")}
                        </span>
                      </div>

                      {(!carreraCerrada || isAdmin) && !r.retirado && (
                        <button
                          type="button"
                          disabled={incrementarProximoPrecioMutation.isPending}
                          onClick={() => {
                            incrementarProximoPrecioMutation.mutate({
                              r,
                              nuevoPrecio: proximoValor,
                            });
                          }}
                          className="w-full py-4 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-mono font-black text-base sm:text-lg flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(251,191,36,0.5)] active:scale-95"
                          title={`Subir a Bs. ${proximoValor.toLocaleString("es-VE")}`}
                        >
                          <TrendingUp className="h-6 w-6 shrink-0 stroke-[3]" />
                          <span>+ Bs. {proximoValor.toLocaleString("es-VE")}</span>
                        </button>
                      )}

                      <span className={`text-xs sm:text-sm font-black font-mono truncate max-w-full mt-1 ${apostadorNombre === "CASA" ? "text-slate-400" : "text-amber-400"}`}>
                        {r.retirado ? "RETIRO" : apostadorNombre}
                      </span>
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
