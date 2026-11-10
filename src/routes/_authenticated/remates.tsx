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
import { Layers, RefreshCw, Calendar as CalendarIcon, Trophy, Wallet, Lock, Unlock, Save, Award, Ban, BookOpen, Share2, X, TrendingUp, Home, PlusCircle, Info, Sparkles } from "lucide-react";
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
  precio2: number;
  precio3: number;
  precio4: number;
  apostador1?: string;
  apostador2?: string;
  apostador3?: string;
  apostador4?: string;
  created_at: string;
};

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function tablasHabilitadas(cantidad: unknown): number[] {
  const n = Number(cantidad);
  const total = Number.isInteger(n) && n >= 1 && n <= 4 ? n : 1;
  return Array.from({ length: total }, (_, i) => i + 1);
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

  const [inputsLocales, setInputsLocales] = useState<Record<string, { p1: string; p2: string; p3: string; p4: string }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const [showReglasModal, setShowReglasModal] = useState(false);

  // Estados y referencias para Pull-to-Refresh táctil en móviles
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
        .select("idprog, carrera, hora, bloquea_ok, remate_cerrado, remate_ganador, remate_tablas, pote_casa")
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
        remate_tablas: p.remate_tablas ?? 1,
        pote_casa: Number((p as any).pote_casa) || 0,
      })) as Race[];
    },
  });

  const carreras = carrerasQuery.data ?? [];
  const hipSeleccionado = hipodromos.find((h) => h.idhip === hip);
  const porcRetRem = Math.min(100, Math.max(0, Number((hipSeleccionado as any)?.porc_ret_rem) || 0));
  const carreraSeleccionada = carreras.find((c) => String(c.id) === String(raceId));
  const tablasVisibles = tablasHabilitadas((carreraSeleccionada as any)?.remate_tablas);
  const cantidadTablas = tablasVisibles.length;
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

  const configurarTablasMutation = useMutation({
    mutationFn: async ({ idprog, tablas }: { idprog: string; tablas: number }) => {
      if (!isAdmin) throw new Error("Solo el administrador puede configurar las tablas del remate.");
      const { data, error } = await supabase.rpc("configurar_remate_tablas", { _idprog: Number(idprog), _tablas: tablas });
      if (error) throw error;
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      toast.success("Cantidad de tablas guardada.");
    },
    onError: (e: Error) => toast.error(e.message),
  });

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

  // MUTACIÓN DE CIERRE DE REMATE: SUMATORIA AGRUPADA POR ID CON MUESTRA EN CONSOLA Y DÉBITO ÚNICO
  const cerrarRemateMutation = useMutation({
    mutationFn: async () => {
      if (!raceId) throw new Error("No hay ninguna carrera seleccionada.");
      if (!window.confirm("¿Cerrar el remate de esta carrera? Se debita saldo de las tablas y el Pote de la Casa.")) return null;

      const numRaceId = Number(raceId);

      // 1. Marcar el programa como cerrado
      const { error: progErr } = await supabase
        .from("programa")
        .update({ remate_cerrado: true, bloquea_ok: true })
        .eq("idprog", numRaceId);

      if (progErr) throw new Error(`Error al cerrar programa: ${progErr.message}`);

      // 2. Obtener todos los remates activos de esta carrera
      const { data: rematesList, error: rematesErr } = await supabase
        .from("remates")
        .select("*")
        .eq("carrera_id", numRaceId)
        .eq("retirado", false);

      if (rematesErr) throw new Error(`Error al leer remates: ${rematesErr.message}`);

      // 3. Traer la lista completa de perfiles para hacer match de ID / Email
      const { data: perfilesList, error: perfErr } = await supabase
        .from("profiles")
        .select("id, display_name, email, balance, remate_sin_saldo");

      if (perfErr) throw new Error(`Error al leer perfiles: ${perfErr.message}`);

      // Mapas para la SUMATORIA TOTAL por ID de usuario
      const totalesPorUsuario: Record<string, number> = {};
      const jugadasPorUsuario: Array<{ remate_id: string; tabla: string; monto: number; rawKey: string; numero: number }> = [];

      for (const r of rematesList || []) {
        const tablasACobrar = [
          { key: "p1", precio: Number(r.precio1) || 0, apostadorKey: r.apostador1 },
          { key: "p2", precio: Number(r.precio2) || 0, apostadorKey: r.apostador2 },
          { key: "p3", precio: Number(r.precio3) || 0, apostadorKey: r.apostador3 },
          { key: "p4", precio: Number(r.precio4) || 0, apostadorKey: r.apostador4 },
        ];

        for (const t of tablasACobrar) {
          const rawKey = (t.apostadorKey || "").trim();

          if (t.precio > 0 && rawKey && rawKey.toUpperCase() !== "CASA") {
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
              totalesPorUsuario[targetId] = (totalesPorUsuario[targetId] || 0) + t.precio;
              jugadasPorUsuario.push({
                remate_id: r.id,
                tabla: t.key,
                monto: t.precio,
                rawKey: targetId,
                numero: r.numero,
              });
            } else {
              console.warn(`⚠️ No se pudo resolver el ID del apostador: "${rawKey}"`);
            }
          }
        }
      }

      let v_cobrados = 0;
      let v_sin_saldo = 0;

      // PROCESAR SUMATORIA TOTAL POR CADA JUGADOR (DÉBITO ÚNICO POR ID)
      for (const [targetId, montoTotalJugado] of Object.entries(totalesPorUsuario)) {
        // CONSOLA: IMPRIMIR ID EXACTO Y MONTO TOTAL A DEBITAR
        console.log(`📌 [CIERRE REMATE] ID DEL JUGADOR: "${targetId}" | MONTO TOTAL A DEBITAR: Bs. ${montoTotalJugado}`);

        // Obtener saldo en tiempo real directamente de la base de datos
        const { data: freshProf, error: freshErr } = await supabase
          .from("profiles")
          .select("balance, remate_sin_saldo")
          .eq("id", targetId)
          .single();

        if (freshErr) {
          console.error(`Error al consultar saldo para ID ${targetId}:`, freshErr);
          continue;
        }

        const saldoActual = Number(freshProf.balance) || 0;

        if (saldoActual >= montoTotalJugado) {
          const nuevoSaldo = saldoActual - montoTotalJugado;

          // A) DEBITAR EL SALDO TOTAL DE UNA SOLA VEZ
          const { error: upBalErr } = await supabase
            .from("profiles")
            .update({ balance: nuevoSaldo })
            .eq("id", targetId);

          if (upBalErr) {
            console.error(`Error al actualizar saldo de ID ${targetId}:`, upBalErr);
            throw new Error(`No se pudo debitar el saldo del usuario ID: ${targetId}`);
          }

          // B) REGISTRAR UN ÚNICO MOVIMIENTO RESUMIDO
          await supabase.from("movimientos").insert({
            player_id: targetId,
            tipo: "remate",
            monto: -montoTotalJugado,
            descripcion: `Cobro cierre de remate (Carrera #${carreraSeleccionada?.race_number || raceId})`,
            created_at: new Date().toISOString(),
          });

          // C) REGISTRAR LOS DETALLES INDIVIDUALES EN DET_REMATE
          const jugadasDelUser = jugadasPorUsuario.filter((j) => j.rawKey === targetId);
          for (const j of jugadasDelUser) {
            await supabase.from("det_remate").insert({
              remate_id: j.remate_id,
              carrera_id: numRaceId,
              player_id: targetId,
              tabla: j.tabla,
              monto: j.monto,
              apostador: targetId,
              tipo_action: "cierre_cobro",
              created_at: new Date().toISOString(),
            });
          }

          v_cobrados++;
        } else {
          // Si no le alcanza el saldo total: se reinician sus tablas a CASA y 0
          console.warn(`❌ [SIN SALDO] ID: "${targetId}" tiene Bs. ${saldoActual} e intentó jugar Bs. ${montoTotalJugado}`);

          const jugadasDelUser = jugadasPorUsuario.filter((j) => j.rawKey === targetId);
          for (const j of jugadasDelUser) {
            const updateCol: Record<string, any> = {};
            if (j.tabla === "p1") { updateCol.precio1 = 0; updateCol.apostador1 = "CASA"; }
            if (j.tabla === "p2") { updateCol.precio2 = 0; updateCol.apostador2 = "CASA"; }
            if (j.tabla === "p3") { updateCol.precio3 = 0; updateCol.apostador3 = "CASA"; }
            if (j.tabla === "p4") { updateCol.precio4 = 0; updateCol.apostador4 = "CASA"; }

            await supabase.from("remates").update(updateCol).eq("id", j.remate_id);

            await supabase.from("det_remate").insert({
              remate_id: j.remate_id,
              carrera_id: numRaceId,
              player_id: targetId,
              tabla: j.tabla,
              monto: 0,
              apostador: targetId,
              tipo_action: "cierre_cero",
              created_at: new Date().toISOString(),
            });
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
      toast.success(`Remate cerrado con éxito. Jugadores cobrados: ${d.cobrados} · Jugadores sin saldo: ${d.sin_saldo}`);
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const abrirRemateMutation = useMutation({
    mutationFn: async () => {
      if (!isAdmin) throw new Error("Solo el administrador puede abrir el remate.");
      if (!window.confirm("¿Abrir nuevamente el remate para esta carrera?")) return null;
      
      const { error } = await supabase
        .from("programa")
        .update({ remate_cerrado: false, bloquea_ok: false })
        .eq("idprog", Number(raceId));

      if (error) throw error;
      return true;
    },
    onSuccess: (res) => {
      if (!res) return;
      toast.success("Remate abierto con éxito.");
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // MUTACIÓN DE GANADOR: PAGA EXACTAMENTE EL MONTO NETO DE LA TABLA 1 AL APOSTADOR
  const ganadorMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      if (!window.confirm(`¿Declarar ganador #${r.numero} ${r.nombre} y acreditar el premio de la Tabla 1 (Bs. ${totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })})?`)) return null;
      
      const rawApostador = (r.apostador1 || "").trim();
      
      if (!rawApostador || rawApostador.toUpperCase() === "CASA") {
        await supabase.from("programa").update({ remate_ganador: r.id }).eq("idprog", Number(raceId));
        return { pagado: totalTabla1 };
      }

      const { data: perfilesList } = await supabase.from("profiles").select("id, display_name, email, balance");
      const upperKey = rawApostador.toUpperCase();

      let winnerProf = (perfilesList || []).find((p: any) => {
        const pId = String(p.id || "").trim().toUpperCase();
        const pEmail = String(p.email || "").trim().toUpperCase();
        const pName = String(p.display_name || "").trim().toUpperCase();
        return pId === upperKey || pEmail === upperKey || pName === upperKey;
      });

      if (winnerProf) {
        const targetId = winnerProf.id;
        const { data: freshProf } = await supabase.from("profiles").select("balance").eq("id", targetId).single();
        const saldoActual = Number(freshProf?.balance) || 0;
        const nuevoBalance = saldoActual + totalTabla1;

        await supabase.from("profiles").update({ balance: nuevoBalance }).eq("id", targetId);
        await supabase.from("movimientos").insert({
          player_id: targetId,
          tipo: "premio_remate",
          monto: totalTabla1,
          descripcion: `Premio remate Tabla 1 - Caballo #${r.numero} ${r.nombre}`,
          created_at: new Date().toISOString(),
        });
      }

      await supabase.from("programa").update({ remate_ganador: r.id }).eq("idprog", Number(raceId));
      return { pagado: totalTabla1 };
    },
    onSuccess: (d) => {
      if (!d) return;
      const pagadoValor = d.pagado ? Number(d.pagado) : totalTabla1;
      toast.success(`Ganador declarado. Acreditado Bs. ${pagadoValor.toLocaleString("es-VE", { minimumFractionDigits: 2 })}`);
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // MUTACIÓN DE RETIRO DE EJEMPLAR (CON REEMBOLSO)
  const retirarEjemplarMutation = useMutation({
    mutationFn: async (r: RemateRow) => {
      if (!isAdmin) throw new Error("Solo el administrador puede retirar ejemplares.");
      if (!window.confirm(`¿Retirar al ejemplar #${r.numero} ${r.nombre}? Sus tablas quedarán en 0 y se reembolsará el dinero a los dueños si el remate ya estaba cerrado.`)) return null;

      const { error: retErr } = await supabase
        .from("remates")
        .update({
          retirado: true,
          precio1: 0, apostador1: "CASA",
          precio2: 0, apostador2: "CASA",
          precio3: 0, apostador3: "CASA",
          precio4: 0, apostador4: "CASA",
        })
        .eq("id", r.id);

      if (retErr) throw retErr;

      let reembolsosContador = 0;

      if (remateCerrado) {
        const tablasCompradas = [
          { key: "p1", precio: Number(r.precio1) || 0, apostadorKey: r.apostador1 },
          { key: "p2", precio: Number(r.precio2) || 0, apostadorKey: r.apostador2 },
          { key: "p3", precio: Number(r.precio3) || 0, apostadorKey: r.apostador3 },
          { key: "p4", precio: Number(r.precio4) || 0, apostadorKey: r.apostador4 },
        ];

        const { data: perfilesList, error: perfErr } = await supabase
          .from("profiles")
          .select("id, display_name, email, balance");

        if (perfErr) throw perfErr;

        for (const t of tablasCompradas) {
          const rawKey = (t.apostadorKey || "").trim();
          if (t.precio > 0 && rawKey && rawKey.toUpperCase() !== "CASA") {
            const upperKey = rawKey.toUpperCase();
            let resolvedProfile = (perfilesList || []).find((p: any) => {
              const pId = String(p.id || "").trim().toUpperCase();
              const pEmail = String(p.email || "").trim().toUpperCase();
              const pName = String(p.display_name || "").trim().toUpperCase();
              return pId === upperKey || pEmail === upperKey || pName === upperKey;
            });

            const targetId = resolvedProfile ? resolvedProfile.id : null;

            if (targetId) {
              const { data: freshProf } = await supabase
                .from("profiles")
                .select("balance")
                .eq("id", targetId)
                .single();

              const saldoActual = Number(freshProf?.balance) || 0;
              const nuevoBalance = saldoActual + t.precio;

              const { error: upBal } = await supabase
                .from("profiles")
                .update({ balance: nuevoBalance })
                .eq("id", targetId);

              if (upBal) throw upBal;

              await supabase.from("movimientos").insert({
                player_id: targetId,
                tipo: "reembolso",
                monto: t.precio,
                descripcion: `Reembolso por retiro de ejemplar #${r.numero} ${r.nombre} (Tabla ${t.key.toUpperCase()})`,
                created_at: new Date().toISOString(),
              });

              await supabase.from("det_remate").insert({
                remate_id: r.id,
                carrera_id: raceId,
                player_id: targetId,
                tabla: t.key,
                monto: t.precio,
                apostador: targetId,
                tipo_action: "reembolso_retiro",
                created_at: new Date().toISOString(),
              });

              reembolsosContador++;
            }
          }
        }
      }

      return { r, reembolsos: reembolsosContador };
    },
    onSuccess: ({ r, reembolsos }) => {
      const mensaje = remateCerrado 
        ? `Ejemplar #${r.numero} retirado. Tablas a 0 y se acreditaron ${reembolsos} reembolsos a los jugadores.` 
        : `Ejemplar #${r.numero} retirado. Tablas colocadas en 0.`;
      toast.success(mensaje);
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
      queryClient.invalidateQueries({ queryKey: ["remates-carreras"] });
      queryClient.invalidateQueries({ queryKey: ["remates-rol"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  useEffect(() => {
    if (carrerasQuery.isFetching) return;
    if (carreras.length === 0) {
      if (raceId) setRaceId("");
      return;
    }
    if (!raceId || !carreras.some((c) => String(c.id) === String(raceId))) {
      setRaceId(carreras[0].id);
    }
  }, [raceId, carreras, carrerasQuery.isFetching]);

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
      
      const map: Record<string, { p1: string; p2: string; p3: string; p4: string }> = {};
      (data ?? []).forEach((r: RemateRow) => {
        map[r.id] = {
          p1: String(r.precio1 ?? 0),
          p2: String(r.precio2 ?? 0),
          p3: String(r.precio3 ?? 0),
          p4: String(r.precio4 ?? 0),
        };
      });
      setInputsLocales(map);

      return (data ?? []) as RemateRow[];
    },
  });

  const remates = rematesQ.data ?? [];
  const isRefreshing = rematesQ.isFetching;

  const { totalTabla1, totalTabla2, totalTabla3, totalTabla4, montoJugadoUsuario, brutoTotal } = useMemo(() => {
    let t1 = 0, t2 = 0, t3 = 0, t4 = 0, usuarioTotal = 0;

    remates.forEach((r) => {
      const p1 = Number(r.precio1) || 0;
      const p2 = cantidadTablas >= 2 ? Number(r.precio2) || 0 : 0;
      const p3 = cantidadTablas >= 3 ? Number(r.precio3) || 0 : 0;
      const p4 = cantidadTablas >= 4 ? Number(r.precio4) || 0 : 0;

      t1 += p1;
      t2 += p2;
      t3 += p3;
      t4 += p4;

      if (r.apostador1 === userId || String(r.apostador1 || "").toUpperCase() === String(userName).toUpperCase()) usuarioTotal += p1;
      if (r.apostador2 === userId || String(r.apostador2 || "").toUpperCase() === String(userName).toUpperCase()) usuarioTotal += p2;
      if (r.apostador3 === userId || String(r.apostador3 || "").toUpperCase() === String(userName).toUpperCase()) usuarioTotal += p3;
      if (r.apostador4 === userId || String(r.apostador4 || "").toUpperCase() === String(userName).toUpperCase()) usuarioTotal += p4;
    });

    const partePotePorTabla = poteCasaConfirmado / (cantidadTablas || 1);

    const neto = (v: number) => Math.round((v + partePotePorTabla) * (1 - porcRetRem / 100) * 100) / 100;
    return {
      totalTabla1: neto(t1),
      totalTabla2: neto(t2),
      totalTabla3: neto(t3),
      totalTabla4: neto(t4),
      montoJugadoUsuario: usuarioTotal,
      brutoTotal: t1 + t2 + t3 + t4 + poteCasaConfirmado,
    };
  }, [remates, userId, userName, porcRetRem, cantidadTablas, poteCasaConfirmado]);

  // PUJAS: GUARDAN EL userId (UUID)
  const incrementarProximoPrecioMutation = useMutation({
    mutationFn: async ({ r, tablaKey, nuevoPrecio }: { r: RemateRow; tablaKey: string; nuevoPrecio: number }) => {
      if (!isAdmin && carreraCerrada) throw new Error("Esta carrera está cerrada.");
      if (!userId) throw new Error("Usuario no autenticado.");

      const payload: Record<string, any> = {};
      if (tablaKey === "p1") { payload.precio1 = nuevoPrecio; payload.apostador1 = userId; }
      else if (tablaKey === "p2") { payload.precio2 = nuevoPrecio; payload.apostador2 = userId; }
      else if (tablaKey === "p3") { payload.precio3 = nuevoPrecio; payload.apostador3 = userId; }
      else if (tablaKey === "p4") { payload.precio4 = nuevoPrecio; payload.apostador4 = userId; }

      const { error: updateRemateErr } = await supabase.from("remates").update(payload).eq("id", r.id);
      if (updateRemateErr) throw updateRemateErr;

      return { r, tablaKey, nuevoPrecio };
    },
    onSuccess: ({ r, nuevoPrecio }) => {
      toast.success(`¡Puja exitosa de Bs. ${nuevoPrecio.toLocaleString("es-VE")} en #${r.numero} ${r.nombre}!`);
      queryClient.invalidateQueries({ queryKey: ["remates-admin"] });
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
    texto += `\n💰 *TOTALES NETOS TABLAS:*\n`;
    texto += `T1: Bs. ${totalTabla1.toLocaleString("es-VE", { minimumFractionDigits: 2 })}\n`;
    if (cantidadTablas >= 2) texto += `T2: Bs. ${totalTabla2.toLocaleString("es-VE", { minimumFractionDigits: 2 })}\n`;
    if (cantidadTablas >= 3) texto += `T3: Bs. ${totalTabla3.toLocaleString("es-VE", { minimumFractionDigits: 2 })}\n`;
    if (cantidadTablas >= 4) texto += `T4: Bs. ${totalTabla4.toLocaleString("es-VE", { minimumFractionDigits: 2 })}\n`;
    texto += `----------------------------\n`;
    texto += `📋 *EJEMPLARES:*\n`;

    remates.forEach((r) => {
      if (r.retirado) {
        texto += `#${r.numero} ${r.nombre} - (RETIRADO)\n`;
      } else {
        texto += `#${r.numero} ${r.nombre}\n`;
        texto += `   T1: ${r.precio1 || 0} (${r.apostador1 || "CASA"})\n`;
        if (cantidadTablas >= 2) texto += `   T2: ${r.precio2 || 0} (${r.apostador2 || "CASA"})\n`;
        if (cantidadTablas >= 3) texto += `   T3: ${r.precio3 || 0} (${r.apostador3 || "CASA"})\n`;
        if (cantidadTablas >= 4) texto += `   T4: ${r.precio4 || 0} (${r.apostador4 || "CASA"})\n`;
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

        {/* LEYENDA SUPERIOR DE REGLA DE PUJES */}
        <div className="my-3 rounded-xl border-2 border-amber-500 bg-amber-950/30 p-3 text-center shadow-[0_0_15px_rgba(245,158,11,0.2)]">
          <div className="flex items-center justify-center gap-1.5 text-amber-400 font-black text-xs sm:text-sm uppercase mb-1">
            <Info className="h-4 w-4 shrink-0" />
            <span>Regla de Pujas por Tramos</span>
          </div>
          <p className="text-[11px] sm:text-xs font-mono font-extrabold text-amber-200 uppercase tracking-tight">
            Hasta 1.000: <span className="text-[#00ff66]">+200</span> | 1K a 10K: <span className="text-[#00ff66]">+500</span> | 10K a 20K: <span className="text-[#00ff66]">+1.000</span> | 20K a 30K: <span className="text-[#00ff66]">+2.000</span> | 30K+: <span className="text-[#00ff66]">+2.500</span>
          </p>
        </div>

        {/* VISTA POTE DE LA CASA VISIBLE PARA TODOS CON NÚMEROS GIGANTES Y BRILLANTES */}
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
                POTE ACTUAL SUMADO A TABLAS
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
                {carreras.map((c) => (
                  <option key={c.id} value={c.id} className="bg-zinc-950 text-[#00ff66]">
                    {c.race_number}ª Carrera {c.status === "closed" ? "(CERRADA)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {isAdmin && carreraSeleccionada && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <label htmlFor="remate-tablas" className="text-sm font-bold text-foreground">Cantidad de tablas</label>
              <select
                id="remate-tablas"
                value={cantidadTablas}
                disabled={remateCerrado || configurarTablasMutation.isPending}
                onChange={(e) => configurarTablasMutation.mutate({ idprog: raceId, tablas: Number(e.target.value) })}
                className="h-11 rounded-md border border-border bg-background px-3 text-base font-bold text-foreground disabled:opacity-50"
              >
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} {n === 1 ? "tabla" : "tablas"}</option>)}
              </select>
            </div>
          )}
          {carreraCerrada && (
            <div className="rounded-xl bg-rose-950/70 border-2 border-rose-500 p-3 text-center text-sm font-extrabold text-rose-200 flex items-center justify-center gap-2">
              <Lock className="h-5 w-5" /> {remateCerrado ? "Remate cerrado." : "Carrera cerrada por el admin."} Solo lectura.
            </div>
          )}
          {bloqueadoSinSaldo && (
            <div className="rounded-xl bg-rose-950/70 border-2 border-rose-500 p-3 text-center text-sm font-extrabold text-rose-200">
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

        {/* RESUMEN GENERAL EN TAMAÑO XL CON INCLUSIÓN DEL POTE DE LA CASA */}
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

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="rounded-xl bg-black border-2 border-amber-400 p-2.5 shadow-[0_0_12px_rgba(251,191,36,0.3)]">
              <span className="text-xs uppercase font-mono text-amber-400 font-black block">CASA / POTE</span>
              <span className="font-display text-lg sm:text-2xl font-black text-amber-300 truncate block drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]">
                {poteCasaConfirmado.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
              </span>
            </div>

            {[totalTabla1, totalTabla2, totalTabla3, totalTabla4].slice(0, cantidadTablas).map((total, index) => (
              <div key={index} className="rounded-xl bg-black border-2 border-emerald-500/50 p-2.5 shadow-inner">
                <span className="text-xs uppercase font-mono text-slate-400 font-bold block">TABLA {index + 1}</span>
                <span className="font-display text-lg sm:text-2xl font-black text-[#00ff66] truncate block">
                  {total.toLocaleString("es-VE", { minimumFractionDigits: 2 })}
                </span>
              </div>
            ))}
          </div>
          <div className="text-center text-xs font-mono text-slate-300">
            Totales netos · Retención {porcRetRem.toLocaleString("es-VE")}% · Bruto Bs. {brutoTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })} · Retenido Bs. {(Math.round(brutoTotal * porcRetRem) / 100).toLocaleString("es-VE", { minimumFractionDigits: 2 })}
          </div>
        </div>

        {/* EJEMPLARES */}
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
              const loc = inputsLocales[r.id] || { p1: "0", p2: "0", p3: "0", p4: "0" };
              const isSavingThis = savingId === r.id;

              return (
                <div key={r.id} className="rounded-2xl border-2 border-emerald-500/40 bg-black p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg font-mono text-lg font-black bg-emerald-500 text-black border border-emerald-400">
                        {r.numero}
                      </span>
                      <p className="font-black text-base sm:text-lg uppercase truncate text-white">{r.nombre}</p>

                      {isAdmin && !r.retirado && (
                        <button
                          type="button"
                          title="Retirar Ejemplar (Pone tablas a 0 y reembolsa si la carrera está cerrada)"
                          disabled={retirarEjemplarMutation.isPending}
                          onClick={() => retirarEjemplarMutation.mutate(r)}
                          className="shrink-0 rounded-lg border border-rose-500/80 p-2 text-rose-400 hover:bg-rose-950/60 transition-colors ml-1"
                        >
                          <Ban className="h-5 w-5" />
                        </button>
                      )}

                      {remateGanador === r.id && (
                        <Award className="h-6 w-6 shrink-0 text-yellow-400" aria-label="Ganador" />
                      )}
                      {isAdmin && remateCerrado && !remateGanador && !r.retirado && (
                        <button
                          type="button"
                          title="Declarar ganador y acreditar"
                          disabled={ganadorMutation.isPending}
                          onClick={() => ganadorMutation.mutate(r)}
                          className="shrink-0 rounded border border-yellow-500/50 p-1 text-yellow-400 hover:bg-yellow-950/60"
                        >
                          <Award className="h-5 w-5" />
                        </button>
                      )}
                      {r.retirado && (
                        <span className="text-xs font-black text-rose-400 bg-rose-950 px-2 py-1 rounded border border-rose-500 shrink-0">
                          RETIRADO
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      { campoPrecio: "precio1", campoApostador: "apostador1", val: loc.p1, key: "p1", label: "TABLA 1", precioNum: Number(r.precio1) || 0 },
                      { campoPrecio: "precio2", campoApostador: "apostador2", val: loc.p2, key: "p2", label: "TABLA 2", precioNum: Number(r.precio2) || 0 },
                      { campoPrecio: "precio3", campoApostador: "apostador3", val: loc.p3, key: "p3", label: "TABLA 3", precioNum: Number(r.precio3) || 0 },
                      { campoPrecio: "precio4", campoApostador: "apostador4", val: loc.p4, key: "p4", label: "TABLA 4", precioNum: Number(r.precio4) || 0 },
                    ].slice(0, cantidadTablas).map((tabla, idx) => {
                      const apostadorActual = (r as any)[tabla.campoApostador] || "CASA";
                      const proximoValor = calcularProximoPrecio(tabla.precioNum);

                      return (
                        <div key={idx} className="rounded-xl bg-zinc-950 border-2 border-amber-500/60 p-3 flex flex-col items-center justify-between gap-2.5 shadow-[0_0_10px_rgba(245,158,11,0.15)]">
                          <span className="text-xs uppercase text-amber-300 font-mono font-black tracking-wider">{tabla.label}</span>
                          
                          <div className="w-full text-center bg-black py-3 rounded-xl border-2 border-amber-400 shadow-[inset_0_0_15px_rgba(251,191,36,0.25)]">
                            <span className="font-mono font-black text-3xl sm:text-4xl text-amber-300 tracking-tight drop-shadow-[0_0_10px_rgba(251,191,36,0.5)]">
                              {Number(tabla.val || 0).toLocaleString("es-VE")}
                            </span>
                          </div>

                          {(!carreraCerrada || isAdmin) && !r.retirado && (
                            <button
                              type="button"
                              disabled={incrementarProximoPrecioMutation.isPending}
                              onClick={() => {
                                incrementarProximoPrecioMutation.mutate({
                                  r,
                                  tablaKey: tabla.key,
                                  nuevoPrecio: proximoValor,
                                });
                              }}
                              className="w-full py-3.5 px-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-mono font-black text-base flex items-center justify-center gap-2 transition-all shadow-[0_0_20px_rgba(251,191,36,0.5)] active:scale-95"
                              title={`Subir a Bs. ${proximoValor.toLocaleString("es-VE")}`}
                            >
                              <TrendingUp className="h-6 w-6 shrink-0 stroke-[3]" />
                              <span>+ Bs. {proximoValor.toLocaleString("es-VE")}</span>
                            </button>
                          )}

                          <span className={`text-xs font-black font-mono truncate max-w-full mt-0.5 ${apostadorActual === "CASA" ? "text-slate-400" : "text-amber-400"}`}>
                            {r.retirado ? "RETIRO" : apostadorActual}
                          </span>
                        </div>
                      );
                    })}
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
