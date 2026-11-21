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
import { Trophy, ArrowLeft, Printer, MessageCircle, Award, CheckCircle, Lock, Edit3, DollarSign, Star, Download } from "lucide-react";

const DUPLETA_DESHABILITADA = false;

export const Route = createFileRoute("/_authenticated/dupleta")({
  head: () => ({ meta: [
    { title: "Dupleta | Softhípico" },
    { name: "description", content: "Selección de carreras y combinaciones de Dupleta en Softhípico." },
    { property: "og:title", content: "Dupleta | Softhípico" },
    { property: "og:description", content: "Carreras y jugadas de Dupleta en Softhípico." },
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

const FACTORES_FAVORITOS: Record<number, number> = {
  1: 2.2,
  2: 1.9,
  3: 1.6,
  4: 1.4,
  5: 1.2,
  6: 1.1,
};

export function calcularPrecioDupleta(
  posicionFav1: number,
  posicionFav2: number,
  precioBase: number = 500
): number {
  const factor1 = FACTORES_FAVORITOS[posicionFav1] ?? 1.0;
  const factor2 = FACTORES_FAVORITOS[posicionFav2] ?? 1.0;

  const precioBruto = precioBase * factor1 * factor2;

  // Redondeo al múltiplo de 50 más cercano
  return Math.round(precioBruto / 50) * 50;
}

function DupletaView() {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const userId = session?.userId || session?.profile?.id;
  const banqueroIdUsuario = session?.profile?.banquero_id || null;

  const [fecha, setFecha] = useState(todayISO);
  const [hip, setHip] = useState("");
  const [c1, setC1] = useState<number>(0);
  const [c2, setC2] = useState<number>(0);
  const [seleccion, setSeleccion] = useState({ fecha: todayISO(), hip: "", c1: 0, c2: 0 });
  const [cargada, setCargada] = useState(false);
  const [precioFijo, setPrecioFijo] = useState<number>(500);
  const [ticketModal, setTicketModal] = useState<any | null>(null);
  const [showPremiacionModal, setShowPremiacionModal] = useState(false);
  const [showFavoritosModal, setShowFavoritosModal] = useState(false);
  const [premiosAcreditadosIds, setPremiosAcreditadosIds] = useState<Record<string, boolean>>({});

  // Estados locales para los 6 favoritos que ingresa el admin
  const [favsC1Input, setFavsC1Input] = useState<string>("");
  const [favsC2Input, setFavsC2Input] = useState<string>("");

  // Estados para edición manual de precios por combinación (Admin)
  const [modoEditarPrecios, setModoEditarPrecios] = useState(false);
  const [celdaEditando, setCeldaEditando] = useState<{ num1: number; num2: number; nom1: string; nom2: string; precioActual: number } | null>(null);
  const [nuevoPrecioCelda, setNuevoPrecioCelda] = useState<string>("");

  // Solo cargar opciones; nunca elegir carreras automáticamente para el administrador.
  const hipQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA,
    queryKey: ["dupleta-hips", seleccion.fecha],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return [];
      const { data, error } = await supabase.from("programa").select("idhip, carrera").eq("fecha", seleccion.fecha);
      if (error) throw error;
      const rows = data ?? [];
      return [...new Set(rows.map(p => p.idhip))].map(id => ({
        idhip: id, nomhip: id,
        carreras: [...new Set(rows.filter(p => p.idhip === id).map(p => Number(p.carrera)))].sort((a,b) => a-b),
      }));
    },
  });
  const hipodromos = hipQuery.data ?? [];
  const carrerasDisponibles = hipodromos.find(h => h.idhip === seleccion.hip)?.carreras ?? [];
  const seleccionValida = !DUPLETA_DESHABILITADA && !!seleccion.fecha && !!seleccion.hip && seleccion.c1 > 0 && seleccion.c2 > 0 && seleccion.c1 !== seleccion.c2 && carrerasDisponibles.includes(seleccion.c1) && carrerasDisponibles.includes(seleccion.c2);
  const seleccionPendiente = !cargada || seleccion.fecha !== fecha || seleccion.hip !== hip || seleccion.c1 !== c1 || seleccion.c2 !== c2;
  const hipActual = hip;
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

  // El jugador solo carga una configuración ya publicada por el administrador.
  const publicadaQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && !!userId && rolQuery.isSuccess && !isAdmin,
    queryKey: ["dupleta-publicada", todayISO()],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return null;
      const { data, error } = await supabase.from("dupletas_config").select("*").eq("fecha", todayISO()).eq("estado", "abierta").order("created_at", { ascending: false });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
  useEffect(() => {
    if (DUPLETA_DESHABILITADA || isAdmin || !publicadaQuery.data) return;
    const cfg = publicadaQuery.data;
    setFecha(cfg.fecha); setHip(cfg.idhip); setC1(Number(cfg.carrera_1)); setC2(Number(cfg.carrera_2)); setCargada(true);
  }, [isAdmin, publicadaQuery.data]);

  function cargarSeleccion() {
    if (DUPLETA_DESHABILITADA) {
      toast.info("La modalidad Dupleta se encuentra deshabilitada.");
      return;
    }
    if (!isAdmin || !seleccionValida) return;
    setFecha(seleccion.fecha); setHip(seleccion.hip); setC1(seleccion.c1); setC2(seleccion.c2); setCargada(true);
    setModoEditarPrecios(false); setTicketModal(null); setCeldaEditando(null); setShowFavoritosModal(false); setShowPremiacionModal(false);
    setFavsC1Input(""); setFavsC2Input("");
  }

  // Configuración de dupleta
  const configQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && cargada && !!hipActual && !!fecha && !!c1 && !!c2,
    queryKey: ["dupleta-config-exact", hipActual, fecha, c1, c2],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return null;
      const { data, error } = await supabase
        .from("dupletas_config")
        .select("*")
        .eq("idhip", hipActual.trim())
        .eq("fecha", fecha)
        .eq("carrera_1", c1)
        .eq("carrera_2", c2)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const dupletaConfig = DUPLETA_DESHABILITADA ? null : configQuery.data;
  const precioDupletaBase = Number(dupletaConfig?.precio_dupleta) || precioFijo;

  // Sincronizar inputs de favoritos cuando carga la config
  useEffect(() => {
    if (DUPLETA_DESHABILITADA || !dupletaConfig) return;
    if (Array.isArray(dupletaConfig.favoritos_c1)) {
      setFavsC1Input(dupletaConfig.favoritos_c1.join(", "));
    }
    if (Array.isArray(dupletaConfig.favoritos_c2)) {
      setFavsC2Input(dupletaConfig.favoritos_c2.join(", "));
    }
  }, [dupletaConfig]);

  // Consultar precios especiales por combinación
  const preciosEspecialesQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && !!dupletaConfig?.id,
    queryKey: ["dupleta-precios-especiales", dupletaConfig?.id],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return [];
      const { data, error } = await supabase
        .from("dupletas_precios")
        .select("*")
        .eq("dupleta_id", dupletaConfig.id);
      if (error) {
        console.error("Error cargando precios especiales:", error);
        return [];
      }
      return data ?? [];
    },
  });
  const preciosEspeciales = DUPLETA_DESHABILITADA ? [] : (preciosEspecialesQuery.data || []);

  // FÓRMULA OFICIAL DE PRECIOS CON FACTORES DE FAVORITOS
  const getPrecioCelda = (num1: number, num2: number) => {
    // 1. Si hay un precio manual o especial guardado, tiene prioridad
    const especial = preciosEspeciales.find(
      (p) => Number(p.caballo_c1) === Number(num1) && Number(p.caballo_c2) === Number(num2)
    );
    if (especial) {
      return { monto: Number(especial.precio), esEspecial: true, tipo: 'manual' };
    }

    // 2. Cálculo automático usando la función oficial
    const favs1 = Array.isArray(dupletaConfig?.favoritos_c1) ? dupletaConfig.favoritos_c1.map(Number) : [];
    const favs2 = Array.isArray(dupletaConfig?.favoritos_c2) ? dupletaConfig.favoritos_c2.map(Number) : [];

    const idx1 = favs1.indexOf(Number(num1));
    const idx2 = favs2.indexOf(Number(num2));

    const pos1 = idx1 !== -1 ? idx1 + 1 : 99; // Si no está en el top 6, toma factor 1.0 (precio base)
    const pos2 = idx2 !== -1 ? idx2 + 1 : 99;

    const montoFinal = calcularPrecioDupleta(pos1, pos2, precioDupletaBase);
    const esFav = pos1 <= 6 || pos2 <= 6;

    return { monto: montoFinal, esEspecial: esFav, tipo: 'auto' };
  };

  const ganadorC1 = !DUPLETA_DESHABILITADA && dupletaConfig?.caballo_ganador_1 !== null && dupletaConfig?.caballo_ganador_1 !== undefined ? Number(dupletaConfig.caballo_ganador_1) : null;
  const ganadorC2 = !DUPLETA_DESHABILITADA && dupletaConfig?.caballo_ganador_2 !== null && dupletaConfig?.caballo_ganador_2 !== undefined ? Number(dupletaConfig.caballo_ganador_2) : null;

  // Buscar IDs de programa y estado de bloqueo
  const progIdsQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && !!hipActual && !!fecha && !!c1 && !!c2,
    queryKey: ["dupleta-prog-ids-direct", hipActual, fecha, c1, c2],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return { idProg1: null, idProg2: null, carreraCerrada: true };
      const { data: rows, error } = await supabase.from("programa")
        .select("idprog, carrera, hora, bloquea_ok, idhip")
        .eq("fecha", fecha).eq("idhip", hipActual).in("carrera", [c1, c2]);
      if (error) throw error;
      const primera = rows?.find(p => Number(p.carrera) === c1);
      const segunda = rows?.find(p => Number(p.carrera) === c2);
      if (!primera || !segunda) throw new Error("No se encontraron ambas carreras en la fecha y el hipódromo seleccionados.");
      return { idProg1: Number(primera.idprog), idProg2: Number(segunda.idprog), carreraCerrada: !!primera.bloquea_ok || !!segunda.bloquea_ok };
    },
  });

  const { idProg1, idProg2, carreraCerrada } = DUPLETA_DESHABILITADA
    ? { idProg1: null, idProg2: null, carreraCerrada: true }
    : (progIdsQuery.data || { idProg1: null, idProg2: null, carreraCerrada: false });

  // Consultar caballos de detprog
  const horsesQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && !!idProg1 && !!idProg2,
    queryKey: ["dupleta-horses-unificada-v2", idProg1, idProg2],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return { caballosC1: [], caballosC2: [] };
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

  const { caballosC1, caballosC2 } = DUPLETA_DESHABILITADA
    ? { caballosC1: [], caballosC2: [] }
    : (horsesQuery.data || { caballosC1: [], caballosC2: [] });

  // Apuestas realizadas
  const apuestasQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && !!dupletaConfig?.id,
    queryKey: ["dupleta-apuestas-lista-limpia", dupletaConfig?.id],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA) return [];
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
  const apuestas = DUPLETA_DESHABILITADA ? [] : (apuestasQuery.data || []);

  // Nombres de jugadores para mostrar en combinaciones
  const jugadoresIdsUnicos = [...new Set((apuestas || []).map((a: any) => a.user_id).filter(Boolean))];
  const jugadoresQuery = useQuery({
    enabled: !DUPLETA_DESHABILITADA && isAdmin && jugadoresIdsUnicos.length > 0,
    queryKey: ["dupleta-jugadores-nombres", jugadoresIdsUnicos.join(",")],
    queryFn: async () => {
      if (DUPLETA_DESHABILITADA || jugadoresIdsUnicos.length === 0) return {};
      const { data } = await supabase
        .from("profiles")
        .select("id, display_name, email")
        .in("id", jugadoresIdsUnicos);
      const map: Record<string, string> = {};
      (data ?? []).forEach((p: any) => {
        map[p.id] = p.display_name || p.email || `Jugador ${String(p.id).slice(0, 8)}`;
      });
      return map;
    },
  });
  const jugadoresNombres = jugadoresQuery.data || {};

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
    if (DUPLETA_DESHABILITADA) return;

    const channel = supabase
      .channel("dupleta-realtime-changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "dupletas_apuestas" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dupletas_config" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
        queryClient.invalidateQueries({ queryKey: ["dupleta-publicada"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "dupletas_precios" }, () => {
        queryClient.invalidateQueries({ queryKey: ["dupleta-precios-especiales"] });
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

  // REEMBOLSO AUTOMÁTICO RETIRADOS (DESHABILITADO)
  useEffect(() => {
    if (DUPLETA_DESHABILITADA) return;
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

          const { data: profData } = await supabase
            .from("profiles")
            .select("balance, banquero_id")
            .eq("id", ap.user_id)
            .single();
          const saldoAnterior = Number(profData?.balance) || 0;
          const montoReembolso = Number(ap.monto);
          const banqueroJugador = profData?.banquero_id || ap.banquero_id || banqueroIdUsuario || null;

          await supabase.from("profiles").update({ balance: saldoAnterior + montoReembolso }).eq("id", ap.user_id);

          await supabase.from("movimientos").insert({
            player_id: ap.user_id,
            banquero_id: banqueroJugador,
            tipo: "reembolso",
            sub_tipo: "dupleta",
            estado: "approved",
            monto: montoReembolso,
            descripcion: `Reembolso Dupleta por Retirado C${c1}(#${ap.caballo_c1}) x C${c2}(#${ap.caballo_c2}) [${hipActual} - ${fecha}]`,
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

  // Guardar los 6 favoritos en la configuración
  const guardarFavoritosMutation = useMutation({
    mutationFn: async () => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
      if (!dupletaConfig?.id) throw new Error("Primero debes hacer clic en 'Abrir / Guardar' la dupleta.");

      const parseFavs = (str: string) =>
        str.split(/[\s,]+/).map((s) => Number(s.trim())).filter((n) => !isNaN(n) && n > 0);

      const favs1 = parseFavs(favsC1Input);
      const favs2 = parseFavs(favsC2Input);

      const { error } = await supabase
        .from("dupletas_config")
        .update({
          favoritos_c1: favs1,
          favoritos_c2: favs2,
        })
        .eq("id", dupletaConfig.id);

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("⭐ ¡Favoritos y precios oficiales actualizados con éxito!");
      setShowFavoritosModal(false);
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
    },
    onError: (e: any) => toast.error("Error al guardar favoritos: " + e.message),
  });

  // Guardar / Eliminar precio especial de combinación
  const guardarPrecioEspecialMutation = useMutation({
    mutationFn: async ({ num1, num2, monto }: { num1: number; num2: number; monto: number | null }) => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
      if (!dupletaConfig?.id) throw new Error("Primero debes hacer clic en 'Abrir / Guardar' la dupleta.");

      if (!monto || monto <= 0) {
        const { error } = await supabase
          .from("dupletas_precios")
          .delete()
          .eq("dupleta_id", dupletaConfig.id)
          .eq("caballo_c1", num1)
          .eq("caballo_c2", num2);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("dupletas_precios")
          .upsert(
            {
              dupleta_id: dupletaConfig.id,
              caballo_c1: num1,
              caballo_c2: num2,
              precio: monto,
            },
            { onConflict: "dupleta_id,caballo_c1,caballo_c2" }
          );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("✅ Precio de combinación actualizado.");
      setCeldaEditando(null);
      queryClient.invalidateQueries({ queryKey: ["dupleta-precios-especiales"] });
    },
    onError: (e: any) => toast.error("Error al guardar precio: " + e.message),
  });

  const actualizarGanadoresMutation = useMutation({
    mutationFn: async ({ g1, g2 }: { g1: number | null; g2: number | null }) => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
      if (!dupletaConfig?.id) throw new Error("No hay configuración de dupleta guardada.");
      const { error } = await supabase
        .from("dupletas_config")
        .update({
          caballo_ganador_1: g1,
          caballo_ganador_2: g2,
        })
        .eq("id", dupletaConfig.id);
      if (error) throw error;
      return { g1, g2 };
    },
    onSuccess: (res) => {
      if (res?.g1 !== null && res?.g2 !== null) {
        toast.success(`🏆 Combinación #${res.g1} x #${res.g2} marcada como GANADORA.`);
      } else {
        toast.info("Ganadores actualizados.");
      }
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
    },
    onError: (e: any) => toast.error("Error al guardar ganador: " + e.message),
  });

  const guardarConfigMutation = useMutation({
    mutationFn: async () => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
      if (!isAdmin || !cargada || seleccionPendiente || !idProg1 || !idProg2) throw new Error("Carga primero las carreras seleccionadas.");
      const resolvedProg1 = idProg1;
      const resolvedProg2 = idProg2;

      const { data: existing } = await supabase
        .from("dupletas_config")
        .select("id")
        .eq("idhip", hipActual.trim())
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
            idprog_1: resolvedProg1,
            idprog_2: resolvedProg2,
          })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("dupletas_config").insert({
          fecha,
          idhip: hipActual.trim(),
          carrera_1: c1,
          carrera_2: c2,
          precio_dupleta: precioFijo,
          porc_retencion: porcRet,
          idprog_1: resolvedProg1,
          idprog_2: resolvedProg2,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("¡Dupleta abierta y guardada con éxito!");
      queryClient.invalidateQueries({ queryKey: ["dupleta-config-exact"] });
      queryClient.invalidateQueries({ queryKey: ["dupleta-publicada"] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const cerrarDupletaMutation = useMutation({
    mutationFn: async () => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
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
    mutationFn: async ({ num1, num2, retirado, nom1, nom2, montoCelda }: { num1: number; num2: number; retirado: boolean; nom1: string; nom2: string; montoCelda: number }) => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta está deshabilitada.");
      if (!userId || !dupletaConfig?.id) throw new Error("El administrador debe abrir/guardar esta dupleta primero.");
      if (isAdmin && seleccionPendiente) throw new Error("Carga primero las carreras seleccionadas.");
      if (carreraCerrada) throw new Error("Esta dupleta ya se encuentra cerrada.");
      if (retirado) throw new Error("Este ejemplar o combinación está retirada.");
      if (saldoActual < montoCelda) throw new Error("Saldo insuficiente para jugar.");
      const { data, error } = await supabase.rpc("comprar_dupleta", { _dupleta_id: dupletaConfig.id, _caballo_c1: num1, _caballo_c2: num2 });
      if (error) throw error;
      return { num1, num2, nom1, nom2, monto: Number(data.monto) };
    },
    onSuccess: (data) => {
      setTicketModal(data);
      toast.success(`¡Dupleta comprada! Bs. ${data.monto.toFixed(2)} debitados.`);
      queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
      queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
    },
    onError: (e: any) => {
      toast.error(e.message);
    },
  });

  const acreditarPremioMutation = useMutation({
    mutationFn: async ({ apuestaId, ganadorUserId, montoPremio, combLabel }: { apuestaId?: string; ganadorUserId: string; montoPremio: number; combLabel?: string }) => {
      if (DUPLETA_DESHABILITADA) throw new Error("La modalidad Dupleta se encuentra deshabilitada.");
      if (!ganadorUserId || montoPremio <= 0) throw new Error("Datos inválidos para acreditar el premio.");
      if (apuestaId && premiosAcreditadosIds[apuestaId]) {
        throw new Error("Este premio ya fue acreditado.");
      }

      const descPremio = `Premio Acertado Dupleta ${combLabel || `C${c1}xC${c2}`} [${hipActual} - ${fecha}]`;
      const { data: movExistente } = await supabase
        .from("movimientos")
        .select("id")
        .eq("player_id", ganadorUserId)
        .eq("tipo", "apuesta_win")
        .eq("sub_tipo", "dupleta")
        .eq("descripcion", descPremio)
        .limit(1);

      if (movExistente && movExistente.length > 0) {
        throw new Error("Este premio ya fue registrado anteriormente en movimientos.");
      }

      const { data: profileData, error: errProf } = await supabase
        .from("profiles")
        .select("balance, banquero_id")
        .eq("id", ganadorUserId)
        .single();
      if (errProf) throw errProf;

      const saldoGanador = Number(profileData?.balance) || 0;
      const banqueroGanador = profileData?.banquero_id || banqueroIdUsuario || null;

      const { error: errBal } = await supabase
        .from("profiles")
        .update({ balance: saldoGanador + montoPremio })
        .eq("id", ganadorUserId);
      if (errBal) throw errBal;

      const { error: errMov } = await supabase.from("movimientos").insert({
        player_id: ganadorUserId,
        banquero_id: banqueroGanador,
        tipo: "apuesta_win",
        sub_tipo: "dupleta",
        estado: "approved",
        monto: montoPremio,
        descripcion: descPremio,
        created_at: new Date().toISOString(),
      });
      if (errMov) throw errMov;

      return { apuestaId };
    },
    onSuccess: (res) => {
      if (res?.apuestaId) {
        setPremiosAcreditadosIds((prev) => ({ ...prev, [res.apuestaId!]: true }));
      }
      toast.success("¡Premio acreditado exitosamente y registrado en movimientos!");
      setShowPremiacionModal(false);
      queryClient.invalidateQueries({ queryKey: ["user-saldo-dupleta"] });
      queryClient.invalidateQueries({ queryKey: ["dupleta-apuestas-lista-limpia"] });
    },
    onError: (e: any) => {
      toast.error("Error al acreditar premio: " + e.message);
    },
  });

  const montoTotalJugado = DUPLETA_DESHABILITADA ? 0 : apuestas.reduce((acc, a) => acc + Number(a.monto), 0);
  const montoRetenido = (montoTotalJugado * porcRet) / 100;
  const premioTotal = montoTotalJugado - montoRetenido;

  const apuestasGanadoras = (!DUPLETA_DESHABILITADA && ganadorC1 !== null && ganadorC2 !== null)
    ? apuestas.filter((a) => Number(a.caballo_c1) === Number(ganadorC1) && Number(a.caballo_c2) === Number(ganadorC2))
    : [];

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-2 sm:px-4 pb-24">
      <div className="mx-auto w-full max-w-6xl space-y-4 pt-4">
        
        {/* NOTA INFORMATIVA */}
        <div className="bg-amber-950/40 border-2 border-amber-500/60 p-3 rounded-2xl text-amber-300 text-xs font-bold text-center shadow-md">
          ⭐ <strong className="text-amber-400">FÓRMULA OFICIAL APLICADA:</strong> Factores de favoritos (1º: 2.2, 2º: 1.9, 3º: 1.6, 4º: 1.4, 5º: 1.2, 6º: 1.1) con redondeo a 50.
        </div>

        <div className="bg-rose-950/60 border-2 border-rose-500/70 p-3 rounded-2xl text-rose-200 text-xs font-black text-center uppercase shadow-md">
          🔒 MODALIDAD DUPLETA DESHABILITADA TEMPORALMENTE
        </div>

        {/* BARRA SUPERIOR */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <Link
              to="/carreras"
              className="h-12 px-5 rounded-xl border border-zinc-700 bg-black/90 text-zinc-200 hover:text-white hover:border-emerald-500 font-extrabold text-sm flex items-center gap-2 shadow-md transition-all"
            >
              <ArrowLeft className="h-5 w-5" />
              <span className="uppercase tracking-wide">VOLVER A CARRERAS</span>
            </Link>

            {!DUPLETA_DESHABILITADA && ganadorC1 !== null && ganadorC2 !== null && (
              <Button
                onClick={() => setShowPremiacionModal(true)}
                className="bg-amber-500 hover:bg-amber-400 text-black font-black text-xs h-12 px-4 shadow-[0_0_15px_rgba(245,158,11,0.5)] animate-pulse"
              >
                <Award className="h-5 w-5 mr-1" /> {isAdmin ? "Ver Ganadores / Acreditar" : "🏆 Ver Ganadores"}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isAdmin && (
              <>
                <Button
                  disabled={DUPLETA_DESHABILITADA}
                  onClick={() => {
                    if (DUPLETA_DESHABILITADA) return;
                    if (!dupletaConfig?.id) {
                      toast.error("Primero haz clic en 'Abrir / Guardar' para habilitar los favoritos.");
                      return;
                    }
                    setShowFavoritosModal(true);
                  }}
                  className="bg-amber-600 hover:bg-amber-500 text-black font-black text-xs h-12 px-4 shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Star className="h-4 w-4 mr-1 text-black fill-black" /> CONFIGURAR 6 FAVORITOS
                </Button>

                <Button
                  disabled={DUPLETA_DESHABILITADA}
                  onClick={() => {
                    if (DUPLETA_DESHABILITADA) return;
                    if (!dupletaConfig?.id) {
                      toast.error("Primero haz clic en 'Abrir / Guardar' para habilitar la edición de precios.");
                      return;
                    }
                    setModoEditarPrecios(!modoEditarPrecios);
                  }}
                  className={`font-black text-xs h-12 px-4 shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                    modoEditarPrecios
                      ? "bg-purple-600 hover:bg-purple-500 text-white border-2 border-purple-300 animate-pulse"
                      : "bg-zinc-900 hover:bg-zinc-800 text-purple-300 border border-purple-500/60"
                  }`}
                >
                  <Edit3 className="h-4 w-4 mr-1" /> {modoEditarPrecios ? "TERMINAR EDICIÓN" : "EDITAR PRECIOS MANUALES"}
                </Button>

                <Button
                  onClick={() => cerrarDupletaMutation.mutate()}
                  disabled={DUPLETA_DESHABILITADA || !cargada || seleccionPendiente || !idProg1 || !idProg2 || carreraCerrada || cerrarDupletaMutation.isPending}
                  className={`font-black text-xs h-12 px-4 shadow-md disabled:opacity-50 disabled:cursor-not-allowed ${carreraCerrada ? 'bg-red-950 text-red-300 border border-red-500' : 'bg-rose-600 hover:bg-rose-500 text-white'}`}
                >
                  <Lock className="h-4 w-4 mr-1" /> {carreraCerrada ? "DUPLETA CERRADA" : "CERRAR REMATE"}
                </Button>
              </>
            )}
            <div className="bg-emerald-950/60 border border-emerald-500/50 px-4 py-2 rounded-xl text-right">
              <span className="text-[10px] uppercase text-emerald-400 block font-bold">SALDO DISPONIBLE</span>
              <span className="text-lg font-black text-[#00ff66]">Bs. {saldoActual.toLocaleString("es-VE")}</span>
            </div>
          </div>
        </div>

        {/* AVISOS DE MODOS ACTIVOS */}
        {!DUPLETA_DESHABILITADA && modoEditarPrecios && (
          <div className="bg-purple-950/70 border-2 border-purple-400 p-3 rounded-2xl text-purple-200 text-xs font-bold text-center shadow-[0_0_15px_rgba(168,85,247,0.4)]">
            ✏️ <strong>MODO EDICIÓN MANUAL ACTIVO:</strong> Haz clic sobre cualquier celda para asignarle un precio fijo personalizado.
          </div>
        )}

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
              aria-label="Fecha"
              value={isAdmin ? seleccion.fecha : fecha} 
              disabled={DUPLETA_DESHABILITADA || !isAdmin} 
              onChange={(e) => setSeleccion({ fecha: e.target.value, hip: "", c1: 0, c2: 0 })} 
              className="bg-black border-emerald-500/60 text-[#00ff66] h-12 text-sm font-black disabled:opacity-90 disabled:cursor-not-allowed" 
            />
          </div>
          <div>
            <label className="text-xs uppercase text-emerald-400 font-black block mb-1">Hipódromo</label>
            <select 
              aria-label="Hipódromo"
              value={isAdmin ? seleccion.hip : hipActual} 
              disabled={DUPLETA_DESHABILITADA || !isAdmin} 
              onChange={(e) => setSeleccion(s => ({ ...s, hip: e.target.value, c1: 0, c2: 0 }))} 
              className="w-full bg-black border border-emerald-500/60 text-[#00ff66] h-12 rounded-md px-3 text-sm font-black disabled:opacity-90 disabled:cursor-not-allowed"
            >
              <option value="">Seleccionar hipódromo</option>
              {!isAdmin && hipActual && <option value={hipActual}>{hipActual}</option>}
              {isAdmin && hipodromos.map((h) => (
                <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs uppercase text-emerald-400 font-black block mb-1">Carrera A</label>
              <select aria-label="Carrera A" value={isAdmin ? seleccion.c1 : c1} disabled={DUPLETA_DESHABILITADA || !isAdmin || !seleccion.hip}
                onChange={(e) => setSeleccion(s => ({ ...s, c1: Number(e.target.value) }))}
                className="w-full bg-black border border-emerald-500/60 text-[#00ff66] h-12 rounded-md px-3 text-sm font-black">
                <option value={0}>Seleccionar</option>
                {(isAdmin ? carrerasDisponibles : [c1]).map(n => <option key={n} value={n}>Carrera {n}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs uppercase text-emerald-400 font-black block mb-1">Carrera B</label>
              <select aria-label="Carrera B" value={isAdmin ? seleccion.c2 : c2} disabled={DUPLETA_DESHABILITADA || !isAdmin || !seleccion.hip}
                onChange={(e) => setSeleccion(s => ({ ...s, c2: Number(e.target.value) }))}
                className="w-full bg-black border border-emerald-500/60 text-[#00ff66] h-12 rounded-md px-3 text-sm font-black">
                <option value={0}>Seleccionar</option>
                {(isAdmin ? carrerasDisponibles : [c2]).map(n => <option key={n} value={n}>Carrera {n}</option>)}
              </select>
            </div>
          </div>
          {isAdmin ? (
            <div className="space-y-1">
              <label className="text-xs uppercase text-amber-400 font-black block mb-1">Precio Base (Bs.)</label>
              <div className="flex gap-2">
                <Input type="number" disabled={DUPLETA_DESHABILITADA} value={precioFijo} onChange={(e) => setPrecioFijo(Number(e.target.value))} className="bg-black border-amber-400 text-amber-300 h-12 text-sm font-black disabled:opacity-50 disabled:cursor-not-allowed" />
                <Button disabled={DUPLETA_DESHABILITADA || !cargada || seleccionPendiente || !idProg1 || !idProg2 || guardarConfigMutation.isPending} onClick={() => guardarConfigMutation.mutate()} className="bg-amber-500 text-black font-black text-xs h-12 px-4 disabled:opacity-50 disabled:cursor-not-allowed">Abrir / Guardar</Button>
              </div>
            </div>
          ) : (
            <div className="text-center bg-black/80 p-3 rounded-xl border border-amber-400/50">
              <span className="text-[10px] uppercase text-amber-400 font-bold block">PRECIO BASE DUPLETA</span>
              <span className="text-xl font-black text-amber-300">Bs. {precioDupletaBase.toLocaleString("es-VE")}</span>
            </div>
          )}
        </div>

        {isAdmin && <Button onClick={cargarSeleccion} disabled={DUPLETA_DESHABILITADA || !seleccionValida || hipQuery.isFetching} className="h-12 gap-2 disabled:opacity-50 disabled:cursor-not-allowed"><Download className="h-4 w-4" />Cargar información</Button>}
        {!DUPLETA_DESHABILITADA && (hipQuery.error || configQuery.error || progIdsQuery.error || horsesQuery.error || publicadaQuery.error) && <p role="alert">{(hipQuery.error || configQuery.error || progIdsQuery.error || horsesQuery.error || publicadaQuery.error)?.message}</p>}
        {!DUPLETA_DESHABILITADA && cargada && (progIdsQuery.isFetching || horsesQuery.isFetching) && <p role="status">Cargando dupleta…</p>}
        <p role="status">{DUPLETA_DESHABILITADA ? "Dupleta deshabilitada." : (!cargada ? (isAdmin ? "Sin carreras cargadas." : "No hay dupleta habilitada para hoy.") : null)}</p>

        {/* COMBINACIONES JUGADAS (SELECCIONAR GANADORA Y ACREDITAR) */}
        {!DUPLETA_DESHABILITADA && cargada && isAdmin && apuestas.length > 0 && (
          <div className="bg-[#060a08] border-2 border-amber-500/50 p-4 rounded-2xl space-y-3 shadow-lg">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-amber-500/30 pb-2">
              <h2 className="text-sm sm:text-base font-black text-amber-400 uppercase flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" /> Combinaciones Jugadas ({apuestas.length})
              </h2>
              <span className="text-[11px] text-slate-300 font-bold">
                Haz clic en una combinación para marcarla como ganadora y acreditar el premio
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {apuestas.map((ap: any) => {
                const n1 = Number(ap.caballo_c1);
                const n2 = Number(ap.caballo_c2);
                const esCombGanadora = ganadorC1 === n1 && ganadorC2 === n2;
                const yaAcreditado = !!premiosAcreditadosIds[ap.id];
                const nombreJugador = jugadoresNombres[ap.user_id] || `Jugador ID: ${String(ap.user_id || "").slice(0, 8)}`;
                const combLabel = `C${c1}(#${n1}) x C${c2}(#${n2})`;

                return (
                  <div
                    key={ap.id}
                    onClick={() => {
                      if (!esCombGanadora) {
                        actualizarGanadoresMutation.mutate({ g1: n1, g2: n2 });
                      }
                    }}
                    className={`rounded-xl border-2 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all cursor-pointer ${
                      esCombGanadora
                        ? "bg-amber-950/50 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.35)]"
                        : "bg-black/90 border-emerald-500/30 hover:border-amber-400/70"
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-white">
                          #{n1} - #{n2}
                        </span>
                        {esCombGanadora && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500 text-black">
                            🏆 GANADORA
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold text-[#00ff66] truncate">{nombreJugador}</p>
                      <p className="text-[11px] text-slate-400">
                        Jugado: <strong className="text-white">Bs. {Number(ap.monto || 0).toLocaleString("es-VE", { minimumFractionDigits: 2 })}</strong> · Premio: <strong className="text-amber-300">Bs. {premioTotal.toLocaleString("es-VE", { minimumFractionDigits: 2 })}</strong>
                      </p>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        type="button"
                        disabled={actualizarGanadoresMutation.isPending || esCombGanadora}
                        onClick={() => actualizarGanadoresMutation.mutate({ g1: n1, g2: n2 })}
                        className={`h-10 px-3 text-xs font-black ${
                          esCombGanadora
                            ? "bg-amber-500 text-black"
                            : "bg-zinc-900 hover:bg-amber-500 hover:text-black text-amber-300 border border-amber-500/50"
                        }`}
                      >
                        {esCombGanadora ? "Ganadora" : "Marcar Ganadora"}
                      </Button>

                      <Button
                        type="button"
                        disabled={acreditarPremioMutation.isPending || yaAcreditado}
                        onClick={async () => {
                          let g1Actual = ganadorC1;
                          let g2Actual = ganadorC2;
                          if (g1Actual !== n1 || g2Actual !== n2) {
                            await actualizarGanadoresMutation.mutateAsync({ g1: n1, g2: n2 });
                            g1Actual = n1;
                            g2Actual = n2;
                          }
                          if (confirm(`¿Confirma marcar ${combLabel} como ganadora y acreditar Bs. ${premioTotal.toFixed(2)} a ${nombreJugador}?`)) {
                            acreditarPremioMutation.mutate({
                              apuestaId: ap.id,
                              ganadorUserId: ap.user_id,
                              montoPremio: premioTotal,
                              combLabel: `#${g1Actual}x#${g2Actual}`,
                            });
                          }
                        }}
                        className="h-10 px-3 text-xs font-black bg-[#00ff66] hover:bg-emerald-400 text-black disabled:opacity-50"
                      >
                        <CheckCircle className="h-4 w-4 mr-1" />
                        {yaAcreditado ? "Acreditado" : "Acreditar"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* MATRIZ / GRID DE DUPLETA */}
        {!DUPLETA_DESHABILITADA && cargada && <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300 px-1 flex-wrap gap-2">
            <span>🏁 CARRERA {c1}ª (Filas) vs CARRERA {c2}ª (Columnas) {isAdmin ? "— [Precios calculados con fórmula oficial]" : ""}</span>
            {preciosEspeciales.length > 0 && (
              <span className="text-purple-400 text-[11px]">🟣 Combinaciones con precio manual especial</span>
            )}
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
                            if (DUPLETA_DESHABILITADA) return;
                            if (isAdmin && !h2.retirado) {
                              const nuevoG2 = esGanador2 ? null : h2.numero;
                              actualizarGanadoresMutation.mutate({ g1: ganadorC1, g2: nuevoG2 });
                              toast.success(esGanador2 ? `Se quitó el trofeo de C${c2}` : `🏆 ¡Caballo #${h2.numero} marcado como GANADOR en C${c2}!`);
                            }
                          }}
                          className={`text-[10px] font-bold truncate max-w-[90px] ${!DUPLETA_DESHABILITADA && isAdmin && !h2.retirado ? 'cursor-pointer hover:underline' : ''} ${h2.retirado ? 'text-rose-200' : esGanador2 ? 'text-amber-300 font-black text-xs' : 'text-slate-100'}`}
                          title={!DUPLETA_DESHABILITADA && isAdmin ? "Haz clic para marcar/desmarcar ganador" : ""}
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
                            if (DUPLETA_DESHABILITADA) return;
                            if (isAdmin && !h1.retirado) {
                              const nuevoG1 = esGanador1 ? null : h1.numero;
                              actualizarGanadoresMutation.mutate({ g1: nuevoG1, g2: ganadorC2 });
                              toast.success(esGanador1 ? `Se quitó el trofeo de C${c1}` : `🏆 ¡Caballo #${h1.numero} marcado como GANADOR en C${c1}!`);
                            }
                          }}
                          className={`text-[10px] font-bold truncate max-w-[110px] ${!DUPLETA_DESHABILITADA && isAdmin && !h1.retirado ? 'cursor-pointer hover:underline' : ''} ${h1.retirado ? 'text-rose-200' : esGanador1 ? 'text-amber-300 font-black text-xs' : 'text-slate-100'}`}
                          title={!DUPLETA_DESHABILITADA && isAdmin ? "Haz clic para marcar/desmarcar ganador" : ""}
                        >
                          {h1.retirado ? 'RETIRADO' : `${esGanador1 ? '🏆 ' : ''}${h1.nombre}`}
                        </div>
                      </td>
                      {caballosC2.map((h2) => {
                        const isRetirado = h1.retirado || h2.retirado;
                        const miApuesta = apuestas.find((a) => Number(a.caballo_c1) === h1.numero && Number(a.caballo_c2) === h2.numero && a.user_id === userId);
                        const alguienJugo = apuestas.find((a) => Number(a.caballo_c1) === h1.numero && Number(a.caballo_c2) === h2.numero);
                        const { monto: precioCelda, esEspecial } = getPrecioCelda(h1.numero, h2.numero);

                        const esFilaGanadora = ganadorC1 === h1.numero;
                        const esColumnaGanadora = ganadorC2 === h2.numero;
                        const esCeldaGanadora = esFilaGanadora && esColumnaGanadora;

                        let cellBg = esEspecial
                          ? "bg-emerald-950/70 border-emerald-600 hover:bg-emerald-900/80 text-emerald-200"
                          : "bg-zinc-950 hover:bg-zinc-900 text-slate-300";
                        let cellText = `#${h1.numero}-${h2.numero}`;
                        let subText = `Bs. ${precioCelda.toLocaleString("es-VE")}`;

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

                        // BLOQUEO TOTAL DE APUESTAS: Nadie puede jugar (excepto admin en modo edición manual)
                        const isDisabled = DUPLETA_DESHABILITADA || !cargada || (isAdmin && seleccionPendiente) || apostarMutation.isPending || (modoEditarPrecios
                          ? !isAdmin || isRetirado || !!alguienJugo
                          : isRetirado || !!alguienJugo || carreraCerrada || !dupletaConfig?.id || dupletaConfig.estado !== "abierta" || ganadorC1 !== null || ganadorC2 !== null);

                        return (
                          <td 
                            key={h2.numero} 
                            className={`p-1 border text-center ${esFilaGanadora || esColumnaGanadora ? 'border-amber-400 bg-amber-950/30' : 'border-emerald-900/50'}`}
                          >
                            <Button
                              type="button"
                              disabled={isDisabled}
                              onClick={() => {
                                if (DUPLETA_DESHABILITADA) return;
                                if (modoEditarPrecios && isAdmin) {
                                  setCeldaEditando({
                                    num1: h1.numero,
                                    num2: h2.numero,
                                    nom1: h1.nombre,
                                    nom2: h2.nombre,
                                    precioActual: precioCelda,
                                  });
                                  setNuevoPrecioCelda(String(precioCelda));
                                } else {
                                  apostarMutation.mutate({
                                    num1: h1.numero,
                                    num2: h2.numero,
                                    retirado: isRetirado,
                                    nom1: h1.nombre,
                                    nom2: h2.nombre,
                                    montoCelda: precioCelda,
                                  });
                                }
                              }}
                              className={`w-full h-14 rounded-xl border flex flex-col items-center justify-center p-1 transition-all ${cellBg} ${
                                modoEditarPrecios && !isDisabled ? "ring-2 ring-purple-400 cursor-pointer" : isDisabled ? "cursor-not-allowed opacity-90" : "cursor-pointer"
                              }`}
                            >
                              <span className="text-[10px] font-bold uppercase truncate max-w-[85px]">{cellText}</span>
                              {subText && (
                                <span className="text-[9px] truncate max-w-[85px] font-black opacity-90">
                                  {subText}
                                </span>
                              )}
                            </Button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>}

      </div>

      {/* MODAL CONFIGURAR 6 FAVORITOS */}
      {!DUPLETA_DESHABILITADA && showFavoritosModal && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#060a08] border-2 border-amber-500 p-6 rounded-2xl max-w-md w-full space-y-4 shadow-[0_0_30px_rgba(245,158,11,0.5)]">
            <div className="flex items-center justify-between border-b border-amber-500/40 pb-3">
              <h3 className="text-base font-black text-amber-400 uppercase flex items-center gap-2">
                <Star className="h-5 w-5 text-amber-400 fill-amber-400" /> Configurar 6 Favoritos
              </h3>
              <button onClick={() => setShowFavoritosModal(false)} className="text-zinc-400 hover:text-white font-bold text-sm">✕</button>
            </div>

            <div className="space-y-3 text-xs font-mono">
              <p className="text-zinc-300">
                Ingresa los números de los 6 favoritos ordenados del 1ro al 6to (ej: <code className="text-amber-300">3, 5, 1, 8, 2, 6</code> o separados por espacios).
              </p>

              <div>
                <label className="text-xs uppercase text-amber-400 font-black block mb-1">Favoritos 1ra Válida (C{c1})</label>
                <Input
                  type="text"
                  value={favsC1Input}
                  onChange={(e) => setFavsC1Input(e.target.value)}
                  placeholder="Ej. 3, 5, 1, 8, 2, 6"
                  className="bg-black border-amber-500/60 text-white h-11 text-sm font-black"
                />
              </div>

              <div>
                <label className="text-xs uppercase text-amber-400 font-black block mb-1">Favoritos 2da Válida (C{c2})</label>
                <Input
                  type="text"
                  value={favsC2Input}
                  onChange={(e) => setFavsC2Input(e.target.value)}
                  placeholder="Ej. 4, 2, 7, 1, 5, 9"
                  className="bg-black border-amber-500/60 text-white h-11 text-sm font-black"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                onClick={() => guardarFavoritosMutation.mutate()}
                disabled={guardarFavoritosMutation.isPending}
                className="flex-1 bg-amber-500 hover:bg-amber-400 text-black font-black text-xs h-11"
              >
                Guardar y Calcular Precios
              </Button>
              <Button
                onClick={() => setShowFavoritosModal(false)}
                variant="outline"
                className="border-zinc-700 text-zinc-300 hover:text-white h-11 text-xs font-bold"
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITAR PRECIO MANUAL DE COMBINACIÓN (ADMIN) */}
      {!DUPLETA_DESHABILITADA && celdaEditando && (
        <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
          <div className="bg-[#060a08] border-2 border-purple-500 p-6 rounded-2xl max-w-sm w-full space-y-4 shadow-[0_0_30px_rgba(168,85,247,0.5)]">
            <div className="flex items-center justify-between border-b border-purple-500/40 pb-3">
              <h3 className="text-base font-black text-purple-300 uppercase flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-purple-400" /> Precio Manual Combinación
              </h3>
              <button onClick={() => setCeldaEditando(null)} className="text-zinc-400 hover:text-white font-bold text-sm">✕</button>
            </div>

            <div className="bg-black p-3 rounded-xl border border-purple-500/30 text-xs space-y-1">
              <p className="text-amber-400 font-bold">1ra Válida (C{c1}): #{celdaEditando.num1} - {celdaEditando.nom1}</p>
              <p className="text-amber-400 font-bold">2da Válida (C{c2}): #{celdaEditando.num2} - {celdaEditando.nom2}</p>
              <p className="text-zinc-400 pt-1">Precio Actual: Bs. {celdaEditando.precioActual.toLocaleString("es-VE")}</p>
            </div>

            <div>
              <label className="text-xs uppercase text-purple-300 font-black block mb-1">Nuevo Precio Fijo (Bs.)</label>
              <Input
                type="number"
                autoFocus
                value={nuevoPrecioCelda}
                onChange={(e) => setNuevoPrecioCelda(e.target.value)}
                placeholder="Ej. 300"
                className="bg-black border-purple-400 text-white h-12 text-lg font-black text-center"
              />
              <span className="text-[10px] text-zinc-400 block mt-1">
                * Si pones 0, volverá a calcularse automáticamente por la fórmula oficial.
              </span>
            </div>

            <div className="flex gap-2">
              <Button
                onClick={() =>
                  guardarPrecioEspecialMutation.mutate({
                    num1: celdaEditando.num1,
                    num2: celdaEditando.num2,
                    monto: Number(nuevoPrecioCelda),
                  })
                }
                disabled={guardarPrecioEspecialMutation.isPending}
                className="flex-1 bg-purple-600 hover:bg-purple-500 text-white font-black text-xs h-11"
              >
                Guardar Precio
              </Button>
              <Button
                onClick={() => setCeldaEditando(null)}
                variant="outline"
                className="border-zinc-700 text-zinc-300 hover:text-white h-11 text-xs font-bold"
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TICKET */}
      {!DUPLETA_DESHABILITADA && ticketModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#060a08] border-2 border-[#00ff66] p-6 rounded-2xl max-w-sm w-full space-y-4 text-center shadow-[0_0_25px_rgba(0,255,102,0.4)]">
            <h3 className="text-lg font-black text-[#00ff66] uppercase">🎟️ TICKET DE DUPLETA</h3>
            <div className="bg-black p-4 rounded-xl border border-emerald-500/40 text-xs text-left space-y-2 font-mono">
              <p className="text-zinc-300"><strong>Fecha:</strong> {fecha}</p>
              <p className="text-zinc-300"><strong>Hipódromo:</strong> {hipActual}</p>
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
                  const texto = encodeURIComponent(`🎟️ *TICKET DE DUPLETA* 🎟️\n📅 Fecha: ${fecha}\n🏟️ Hipódromo: ${hipActual}\n🐎 C${c1}: #${ticketModal.num1} (${ticketModal.nom1})\n🐎 C${c2}: #${ticketModal.num2} (${ticketModal.nom2})\n💰 Monto: Bs. ${ticketModal.monto}`);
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
      {!DUPLETA_DESHABILITADA && showPremiacionModal && (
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
                    const identificadorJugador = jugadoresNombres[ap.user_id] || ("Jugador ID: " + ap.user_id.slice(0, 8));
                    const yaAcreditado = !!premiosAcreditadosIds[ap.id];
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
                                acreditarPremioMutation.mutate({
                                  apuestaId: ap.id,
                                  ganadorUserId: ap.user_id,
                                  montoPremio: premioTotal,
                                  combLabel: `#${ganadorC1}x#${ganadorC2}`,
                                });
                              }
                            }}
                            disabled={acreditarPremioMutation.isPending || yaAcreditado}
                            className="bg-[#00ff66] hover:bg-emerald-400 text-black font-black text-xs px-4 h-10 disabled:opacity-50"
                          >
                            <CheckCircle className="h-4 w-4 mr-1" /> {yaAcreditado ? "Acreditado" : "Acreditar Premio"}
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
