/* eslint-disable */
// @ts-nocheck
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useSession";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, X, ArrowLeft, Send, Wallet, RefreshCw, Shield, User, Landmark, Eye, CheckCircle2, DollarSign, Award, MessageCircle, Zap } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/apuestas-hipicas")({
  head: () => ({ meta: [
    { title: "Apuestas Hípicas Win — Tabla Fija Solutorres" },
    { name: "description", content: "Selección de ejemplares y preparación de tickets ganador del programa hípico del día." },
  ] }),
  component: ApuestasHipicasPage,
});

const fmt = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function mensajeSaldo(error: unknown): string {
  const detalle = error && typeof error === "object" ? error : {};
  const codigo = "code" in detalle ? String(detalle.code) : "";
  const mensaje = "message" in detalle ? String(detalle.message) : String(error);
  if (codigo === "42501" || /permission denied|permiso denegado/i.test(mensaje)) {
    return "No tienes permiso para consultar tu saldo. El administrador debe revisar el acceso a perfiles en esta aplicación.";
  }
  return "No se pudo consultar tu saldo. Intenta actualizarlo antes de confirmar el ticket.";
}

function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function nowTimeVET() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Caracas", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date());
  const hour = parts.find((p) => p.type === "hour")?.value ?? "00";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${hour}:${minute}`;
}

type Ejemplar = { nroejem: string | null; nombreeje: string | null; ret_ok: boolean | null; bloquea_ok: boolean | null; div_fijo: number | null };
type Linea = { id: string; idprog: number; idhip: string; hip: string; carrera: number; nro: string; nombre: string; monto: number };

function ApuestasHipicasPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session, isLoading: sessionLoading } = useSession();

  const [fecha] = useState(todayISO);
  const [hip, setHip] = useState("");
  const [idprog, setIdprog] = useState<number | null>(null);
  const [caballo, setCaballo] = useState<Ejemplar | null>(null);
  const [monto, setMonto] = useState("");
  const [ticket, setTicket] = useState<Linea[]>([]);
  const [ticketModalData, setTicketModalData] = useState<{ nroTicket: string; fecha: string; hora: string; lineas: Linea[]; total: number } | null>(null);

  const rawRole = 
    session?.role || 
    session?.profile?.role || 
    (Array.isArray(session?.roles) ? session.roles[0] : null) || 
    "jugador";

  const role = String(rawRole).toLowerCase();
  const userId = session?.userId || session?.profile?.id;
  const isBanquero = role === "banquero";

  const returnTarget = (() => {
    if (role === "admin" || role === "superadmin") {
      return { to: "/carreras", label: "CARRERAS", icon: Shield, badge: "ADMIN" };
    }
    if (isBanquero) {
      return { to: "/banquero", label: "BANQUERO", icon: Landmark, badge: "BANQUERO" };
    }
    return { to: "/pizarra", label: "PIZARRA", icon: User, badge: "JUGADOR" };
  })();

  const { data: perfil, error: saldoError, isLoading: saldoLoading, isFetching: saldoFetching, refetch: refetchSaldo } = useQuery({
    enabled: !!userId,
    queryKey: ["user-profile-saldo-win", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("balance, banquero_id")
        .eq("id", userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new Error("Perfil no encontrado");
      return { balance: Number(data.balance ?? 0), banquero_id: data.banquero_id };
    },
  });

  const saldoDisponible = perfil?.balance ?? 0;
  const banqueroIdUsuario = perfil?.banquero_id ?? null;
  const saldoVerificado = !!userId && perfil !== undefined && !saldoError;

  const { data: misTickets = [], refetch: refetchMisTickets } = useQuery({
    enabled: !!userId,
    queryKey: ["mis-apuestas-win-user-or-banquero", userId, isBanquero],
    queryFn: async () => {
      let targetUserIds = [userId];

      if (isBanquero) {
        const { data: jugadores, error: errJug } = await supabase
          .from("profiles")
          .select("id")
          .eq("banquero_id", userId);

        if (!errJug && jugadores && jugadores.length > 0) {
          targetUserIds = [...targetUserIds, ...jugadores.map((j) => j.id)];
        }
      }

      const { data, error } = await supabase
        .from("apuestas_win")
        .select("nroticket, fecha, carrera, nroejem, monto, status, monto_pagar, created_at, idhip, user_id")
        .in("user_id", targetUserIds)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const { data: hipsData } = await supabase.from("hipodromos").select("idhip, nomhip");
      const hipsMap = new Map((hipsData ?? []).map((h) => [String(h.idhip).trim(), h.nomhip.trim()]));

      const { data: detData } = await supabase.from("detprog").select("idhip, fecha, carrera, nroejem, nombreeje");
      const detMap = new Map((detData ?? []).map((d) => [`${String(d.idhip).trim()}_${d.fecha}_${d.carrera}_${d.nroejem}`, d.nombreeje]));

      const agrupadosMap = new Map();
      (data ?? []).forEach((row) => {
        const key = row.nroticket;
        const hipNombre = hipsMap.get(String(row.idhip).trim()) || "HÍPICO";
        const ejKey = `${String(row.idhip).trim()}_${row.fecha}_${row.carrera}_${row.nroejem}`;
        const caballoNombre = detMap.get(ejKey) || `Ejemplar #${row.nroejem}`;

        if (!agrupadosMap.has(key)) {
          agrupadosMap.set(key, {
            nroticket: row.nroticket,
            fecha: row.fecha,
            hora: row.created_at ? new Date(row.created_at).toLocaleTimeString() : "--:--:--",
            total: 0,
            pagadoTotal: 0,
            status: row.status ?? "pendiente",
            lineas: [],
          });
        }
        const t = agrupadosMap.get(key);
        const montoLinea = Number(row.monto ?? 0);
        const pagoLinea = row.status === "ganador" ? Number(row.monto_pagar ?? 0) : 0;
        
        t.total += montoLinea;
        t.pagadoTotal += pagoLinea;
        t.lineas.push({
          hip: hipNombre,
          carrera: row.carrera,
          nro: row.nroejem,
          nombre: caballoNombre,
          monto: montoLinea,
        });
      });

      return Array.from(agrupadosMap.values());
    },
  });

  const resumenBanquero = misTickets.reduce(
    (acc, t) => {
      acc.ventas += t.total;
      acc.pagado += t.pagadoTotal;
      return acc;
    },
    { ventas: 0, pagado: 0 }
  );
  const saldoNetoBanquero = resumenBanquero.ventas - resumenBanquero.pagado;

  const resumenPorCarreraMap = new Map();
  misTickets.forEach((t) => {
    t.lineas.forEach((l) => {
      const carreraKey = l.carrera;
      if (!resumenPorCarreraMap.has(carreraKey)) {
        resumenPorCarreraMap.set(carreraKey, { carrera: carreraKey, ventas: 0, pagado: 0 });
      }
      const cObj = resumenPorCarreraMap.get(carreraKey);
      cObj.ventas += l.monto;
      if (t.status === "ganador") {
        cObj.pagado += t.pagadoTotal / t.lineas.length;
      }
    });
  });
  const resumenPorCarrera = Array.from(resumenPorCarreraMap.values()).sort((a, b) => Number(a.carrera) - Number(b.carrera));

  function enviarResumenWhatsApp() {
    let texto = `📊 *RESUMEN DE VENTAS HÍPICAS* 📊\n`;
    texto += `Fecha: ${todayISO()}\n\n`;
    resumenPorCarrera.forEach((rc) => {
      const neto = rc.ventas - rc.pagado;
      texto += `🏇 *${rc.carrera}ª Carrera*:\n`;
      texto += `• Ventas: Bs. ${fmt.format(rc.ventas)}\n`;
      texto += `• Pagados: Bs. ${fmt.format(rc.pagado)}\n`;
      texto += `• Neto: Bs. ${fmt.format(neto)}\n\n`;
    });
    texto += `💰 *TOTAL GENERAL*:\n`;
    texto += `• Ventas: Bs. ${fmt.format(resumenBanquero.ventas)}\n`;
    texto += `• Pagado: Bs. ${fmt.format(resumenBanquero.pagado)}\n`;
    texto += `• Saldo Neto: Bs. ${fmt.format(saldoNetoBanquero)}`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`, "_blank");
  }

  function enviarTicketWhatsApp(tData: typeof ticketModalData) {
    if (!tData) return;
    let texto = `🎟️ *TICKET DE APUESTA HÍPICA #${tData.nroTicket}* 🎟️\n`;
    texto += `📅 Fecha: ${tData.fecha} | Hora: ${tData.hora}\n\n`;
    tData.lineas.forEach((l) => {
      texto += `🏇 *${l.hip}* — ${l.carrera}ª Carrera\n`;
      texto += `• Ejemplar #${l.nro} (${l.nombre}): Bs. ${fmt.format(l.monto)}\n\n`;
    });
    texto += `💵 *TOTAL BS.: ${fmt.format(tData.total)}*`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(texto)}`, "_blank");
  }

  const hipQuery = useQuery({
    queryKey: ["apuestas-hips-win", fecha],
    queryFn: async () => {
      const { data: progs, error: progError } = await supabase.from("programa").select("idhip").eq("fecha", fecha);
      if (progError) throw progError;
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (!ids.length) return [];
      const { data, error } = await supabase.from("hipodromos").select("idhip, nomhip, cos_bol, tipo").in("idhip", ids).eq("activo", true).order("nomhip");
      if (error) throw error;
      return data ?? [];
    },
  });

  const carrerasQuery = useQuery({
    enabled: !!hip,
    queryKey: ["apuestas-carreras-win", hip, fecha],
    queryFn: async () => {
      if (!hip) return [];
      const { data, error } = await supabase
        .from("programa")
        .select("idprog, carrera, hora")
        .eq("idhip", hip)
        .eq("fecha", fecha)
        .order("carrera");

      if (error) throw error;

      const horaActual = nowTimeVET();

      return (data ?? []).filter((c) => {
        if (!c.hora) return true;
        if (fecha === todayISO()) {
          return c.hora > horaActual;
        }
        return fecha > todayISO();
      });
    },
  });

  const ejemplaresQuery = useQuery({
    enabled: idprog !== null,
    queryKey: ["apuestas-ejem-win", idprog],
    queryFn: async () => {
      if (idprog === null) return [];
      const { data, error } = await supabase.from("detprog").select("nroejem, nombreeje, ret_ok, bloquea_ok, div_fijo").eq("idprog", idprog);
      if (error) throw error;
      return (data ?? []).sort((a, b) => Number(a.nroejem) - Number(b.nroejem));
    },
  });

  const hipodromos = hipQuery.data ?? [];
  const carreras = carrerasQuery.data ?? [];
  const ejemplares = ejemplaresQuery.data ?? [];
  const carreraSel = carreras.find((c) => c.idprog === idprog);
  const hipSel = hipodromos.find((h) => h.idhip === hip);
  const montoNum = Number(monto);
  const total = ticket.reduce((sum, linea) => sum + linea.monto, 0);

  const cosBol = Number(hipSel?.cos_bol) > 0 ? Number(hipSel?.cos_bol) : 20;

  const esTipo1 = hipSel?.tipo === 1 || !hipSel?.tipo;
  const montosFijos = esTipo1 ? [100, 500, 1000, 2000] : [cosBol, cosBol * 2, cosBol * 5, cosBol * 10];
  const montosSumar = esTipo1 ? [100, 500, 1000] : [cosBol, cosBol * 2, cosBol * 5];

  function agregar() {
    if (!caballo?.nroejem || !carreraSel || !hipSel || caballo.ret_ok || caballo.bloquea_ok) { 
      toast.error("Selecciona un caballo disponible"); 
      return; 
    }
    if (!Number.isFinite(montoNum) || montoNum <= 0) { 
      toast.error("Ingresa un monto válido"); 
      return; 
    }

    const resto = Number((montoNum % cosBol).toFixed(2));
    if (resto !== 0 && Math.abs(resto - cosBol) > 0.01) {
      toast.error(`El monto de la jugada debe ser múltiplo de ${fmt.format(cosBol)} (Costo de boleto)`);
      return;
    }

    setTicket((previous) => [...previous, { 
      id: crypto.randomUUID(), 
      idprog: carreraSel.idprog, 
      idhip: hipSel.idhip,
      hip: hipSel.nomhip.trim(), 
      carrera: carreraSel.carrera, 
      nro: caballo.nroejem ?? "", 
      nombre: caballo.nombreeje ?? "", 
      monto: montoNum 
    }]);
    setCaballo(null);
    setMonto("");
  }

  const procesarTicketMutation = useMutation({
    mutationFn: async () => {
      if (!userId) throw new Error("Usuario no autenticado.");
      if (!saldoVerificado) throw new Error(saldoError ? mensajeSaldo(saldoError) : "Actualiza el saldo antes de confirmar.");
      if (ticket.length === 0) throw new Error("El ticket está vacío.");

      const { data: profData, error: profErr } = await supabase
        .from("profiles")
        .select("balance, banquero_id")
        .eq("id", userId)
        .single();

      if (profErr) throw new Error(mensajeSaldo(profErr));
      if (!profData || profData.balance == null || !Number.isFinite(Number(profData.balance))) {
        throw new Error("No se pudo verificar el saldo actual.");
      }
      const saldoActual = Number(profData.balance);

      if (saldoActual < total) {
        throw new Error(`Saldo insuficiente. Tu saldo actual es Bs. ${fmt.format(saldoActual)} y el ticket es de Bs. ${fmt.format(total)}.`);
      }

      const nuevoSaldo = saldoActual - total;
      const nroTicket = Date.now().toString().slice(-8);
      const horaActual = new Date().toLocaleTimeString();

      const { error: updateProfErr } = await supabase
        .from("profiles")
        .update({ balance: nuevoSaldo })
        .eq("id", userId);

      if (updateProfErr) throw new Error(`Error al actualizar saldo: ${updateProfErr.message}`);

      const movimientoPayload = {
        player_id: userId,
        banquero_id: profData.banquero_id || banqueroIdUsuario || null,
        tipo: "jugada",
        monto: total,
        descripcion: `Apuesta Hípica Win - Ticket #${nroTicket}`,
        estado: "completado",
        created_at: new Date().toISOString(),
      };

      const { error: movErr } = await supabase.from("movimientos").insert(movimientoPayload);

      if (movErr) {
        console.warn("Aviso al registrar movimiento financiero:", movErr.message);
      }

      const jugadasToInsert = ticket.map((l) => ({
        nroticket: nroTicket,
        idprog: l.idprog,
        idhip: l.idhip,
        fecha: fecha,
        carrera: l.carrera,
        nroejem: l.nro,
        monto: l.monto,
        user_id: userId,
      }));

      const { error: insertErr } = await supabase.from("apuestas_win").insert(jugadasToInsert);
      if (insertErr) throw insertErr;

      return { nroTicket, fecha, hora: horaActual, lineas: [...ticket], total, nuevoSaldo };
    },
    onSuccess: (data) => {
      toast.success(`¡Ticket #${data.nroTicket} procesado con éxito!`);
      setTicketModalData({
        nroTicket: data.nroTicket,
        fecha: data.fecha,
        hora: data.hora,
        lineas: data.lineas,
        total: data.total,
      });
      setTicket([]);
      qc.invalidateQueries({ queryKey: ["user-profile-saldo-win"] });
      qc.invalidateQueries({ queryKey: ["apuestas-carreras-win"] });
      qc.invalidateQueries({ queryKey: ["movimientos-tabla"] });
      refetchMisTickets();
    },
    onError: (e: Error) => {
      toast.error(e.message || "Error al procesar el ticket");
    },
  });

  const handleManualRefresh = async () => {
    const resultado = await refetchSaldo();
    void qc.invalidateQueries({ queryKey: ["apuestas-hips-win"] });
    void qc.invalidateQueries({ queryKey: ["apuestas-carreras-win"] });
    if (resultado.error) {
      toast.error(mensajeSaldo(resultado.error));
      return;
    }
    toast.success("Saldo y carreras actualizadas");
  };

  if (sessionLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black p-4 text-[#00ff66]">
        <div className="flex items-center gap-2 font-mono text-sm">
          <RefreshCw className="h-4 w-4 animate-spin text-[#00ff66]" /> Cargando sesión y apuestas...
        </div>
      </div>
    );
  }

  const ReturnIcon = returnTarget.icon;

  return (
    <div className="min-h-screen bg-black text-slate-100 p-2 sm:p-5 pb-20 select-none">
      <div className="container mx-auto max-w-6xl space-y-3 sm:space-y-5">
        
        {/* BARRA SUPERIOR MÓVIL Y SALDO */}
        <div className="flex items-center justify-between border-b border-[#00ff66]/30 pb-2.5 pt-1 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 sm:h-9 px-2.5 sm:px-3 text-[11px] sm:text-xs font-bold uppercase tracking-wider bg-black/80 text-[#00ff66] border border-[#00ff66]/60 hover:bg-[#00ff66]/15 hover:border-[#00ff66] shadow-[0_0_12px_rgba(0,255,102,0.15)] transition-all"
            onClick={() => navigate({ to: returnTarget.to as any })}
          >
            <ArrowLeft className="h-3.5 w-3.5 mr-1 text-[#00ff66]" />
            <span className="truncate">{returnTarget.label}</span>
          </Button>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#060a08] border border-[#00ff66]/50 shadow-[0_0_12px_rgba(0,255,102,0.15)] text-[#00ff66] font-mono text-[11px] sm:text-xs font-bold">
              <Wallet className="h-3.5 w-3.5 text-[#00ff66]" />
              <span>Bs. {saldoLoading ? "..." : saldoError || !perfil ? "0.00" : fmt.format(saldoDisponible)}</span>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-full border border-[#00ff66]/30 bg-black/60 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
              title="Actualizar saldo y carreras"
              onClick={handleManualRefresh}
              disabled={saldoFetching}
            >
              <RefreshCw className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${saldoFetching ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>

        {saldoError && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/60 p-2.5 text-xs sm:text-sm text-red-400">
            {mensajeSaldo(saldoError)}
          </p>
        )}

        <div>
          <h1 className="font-display text-xl sm:text-3xl font-black text-white tracking-tight flex items-center gap-2">
            <span className="text-[#00ff66] drop-shadow-[0_0_8px_rgba(0,255,102,0.6)]">●</span>
            Apuestas Hípicas (Win)
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
            Selección directa de ejemplares ganadores y confirmación de tickets.
          </p>
        </div>

        {/* RESUMEN BANQUERO */}
        {isBanquero && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              <div className="rounded-xl border border-[#00ff66]/40 bg-[#060a08] p-2.5 sm:p-4 shadow-[0_0_15px_rgba(0,255,102,0.06)] flex flex-col justify-center">
                <p className="text-[9px] sm:text-xs uppercase font-bold text-slate-400">Ventas</p>
                <p className="text-xs sm:text-2xl font-mono font-black text-[#00ff66] mt-0.5">Bs. {fmt.format(resumenBanquero.ventas)}</p>
              </div>

              <div className="rounded-xl border border-red-500/40 bg-[#060a08] p-2.5 sm:p-4 shadow-[0_0_15px_rgba(239,68,68,0.06)] flex flex-col justify-center">
                <p className="text-[9px] sm:text-xs uppercase font-bold text-slate-400">Pagado</p>
                <p className="text-xs sm:text-2xl font-mono font-black text-red-400 mt-0.5">Bs. {fmt.format(resumenBanquero.pagado)}</p>
              </div>

              <div className="rounded-xl border border-amber-500/40 bg-[#060a08] p-2.5 sm:p-4 shadow-[0_0_15px_rgba(245,158,11,0.06)] flex flex-col justify-center">
                <p className="text-[9px] sm:text-xs uppercase font-bold text-slate-400">Neto</p>
                <p className={`text-xs sm:text-2xl font-mono font-black mt-0.5 ${saldoNetoBanquero >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                  Bs. {fmt.format(saldoNetoBanquero)}
                </p>
              </div>
            </div>

            <Card className="bg-[#060a08] border border-[#00ff66]/30 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
              <CardHeader className="border-b border-[#00ff66]/20 p-3 flex flex-row items-center justify-between">
                <CardTitle className="text-xs sm:text-base font-bold text-[#00ff66]">
                  Ventas y Pagados por Carrera
                </CardTitle>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] h-7 px-2.5"
                  onClick={enviarResumenWhatsApp}
                >
                  <MessageCircle className="w-3.5 h-3.5 mr-1" /> WhatsApp
                </Button>
              </CardHeader>
              <CardContent className="p-2 sm:p-4">
                {resumenPorCarrera.length === 0 ? (
                  <p className="py-3 text-center text-xs text-slate-400">No hay ventas registradas aún.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#00ff66]/30 text-left uppercase text-[#00ff66]/80 text-[10px]">
                          <th className="py-1.5 px-2">Carrera</th>
                          <th className="py-1.5 px-2 text-right">Ventas</th>
                          <th className="py-1.5 px-2 text-right">Pagado</th>
                          <th className="py-1.5 px-2 text-right">Neto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#00ff66]/15">
                        {resumenPorCarrera.map((rc) => {
                          const netoCarrera = rc.ventas - rc.pagado;
                          return (
                            <tr key={rc.carrera} className="font-mono">
                              <td className="py-2 px-2 font-bold text-[#00ff66]">{rc.carrera}ª C.</td>
                              <td className="py-2 px-2 text-right text-slate-200">{fmt.format(rc.ventas)}</td>
                              <td className="py-2 px-2 text-right text-red-400">{fmt.format(rc.pagado)}</td>
                              <td className={`py-2 px-2 text-right font-bold ${netoCarrera >= 0 ? "text-[#00ff66]" : "text-amber-400"}`}>
                                {fmt.format(netoCarrera)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* SELECTORES DE HIPÓDROMO Y CARRERA */}
        <div className="grid gap-2 sm:gap-3 grid-cols-1 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="win-hip" className="text-[11px] uppercase font-bold tracking-wider text-[#00ff66]">
              Hipódromo
            </Label>
            <select
              id="win-hip"
              value={hip}
              onChange={(e) => { setHip(e.target.value); setIdprog(null); setCaballo(null); }}
              className="h-10 sm:h-11 w-full rounded-lg border border-[#00ff66]/40 bg-[#060a08] px-3 text-xs sm:text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.05)] font-semibold"
            >
              <option value="" className="bg-[#060a08] text-slate-300">
                {hipQuery.isLoading ? "Cargando hipódromos..." : hipodromos.length ? "-- SELECCIONA HIPÓDROMO --" : "Sin carreras hoy"}
              </option>
              {hipodromos.map((h) => (
                <option key={h.idhip} value={h.idhip} className="bg-[#060a08] text-white">
                  {h.nomhip.trim()} {h.cos_bol ? `(Bs. ${fmt.format(Number(h.cos_bol))})` : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="win-carrera" className="text-[11px] uppercase font-bold tracking-wider text-[#00ff66]">
              Carrera
            </Label>
            <select
              id="win-carrera"
              value={idprog ?? ""}
              disabled={!hip}
              onChange={(e) => { setIdprog(e.target.value ? Number(e.target.value) : null); setCaballo(null); }}
              className="h-10 sm:h-11 w-full rounded-lg border border-[#00ff66]/40 bg-[#060a08] px-3 text-xs sm:text-sm text-white focus:border-[#00ff66] focus:outline-none focus:ring-1 focus:ring-[#00ff66] disabled:opacity-40 shadow-[0_0_10px_rgba(0,255,102,0.05)] font-semibold"
            >
              <option value="" className="bg-[#060a08] text-slate-300">
                {carrerasQuery.isLoading ? "Cargando carreras..." : hip && !carreras.length ? "Sin carreras abiertas" : "-- SELECCIONA CARRERA --"}
              </option>
              {carreras.map((c) => (
                <option key={c.idprog} value={c.idprog} className="bg-[#060a08] text-white">
                  {c.carrera}ª Carrera {c.hora ? `· ${c.hora}` : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* LAYOUT TÁCTIL MÓVIL Y ESCRITORIO */}
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          
          {/* PANEL DE EJEMPLARES INTERACTIVO */}
          <Card className="min-w-0 bg-[#060a08] border border-[#00ff66]/30 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
            <CardHeader className="border-b border-[#00ff66]/20 p-3 sm:pb-3">
              <CardTitle className="text-xs sm:text-base font-bold text-[#00ff66] flex items-center justify-between">
                <span>Ejemplares Inscriptos</span>
                {carreraSel && (
                  <span className="text-[11px] font-mono font-normal text-slate-300">
                    Carrera #{carreraSel.carrera}
                  </span>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-2 sm:pt-4">
              {idprog === null ? (
                <p className="py-8 text-center text-xs sm:text-sm text-slate-400">
                  Selecciona hipódromo y carrera para ver los ejemplares disponibles.
                </p>
              ) : ejemplaresQuery.isLoading ? (
                <p className="py-8 text-center text-xs sm:text-sm text-[#00ff66] animate-pulse">
                  Cargando ejemplares...
                </p>
              ) : !ejemplares.length ? (
                <p className="py-8 text-center text-xs sm:text-sm text-slate-400">
                  Sin ejemplares registrados en esta carrera.
                </p>
              ) : (
                /* CHIPS TÁCTILES MÓVILES + TABLA EN ESCRITORIO */
                <div className="space-y-1.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ejemplares.map((e, index) => {
                      const isSelected = caballo?.nroejem === e.nroejem;
                      const isRet = !!e.ret_ok || !!e.bloquea_ok;
                      const divFijoNum = Number(e.div_fijo ?? 0);

                      return (
                        <button
                          key={`${e.nroejem}-${index}`}
                          type="button"
                          disabled={isRet}
                          onClick={() => setCaballo(e)}
                          className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between transition-all ${
                            isRet
                              ? "bg-zinc-900/60 border-zinc-800 text-zinc-500 cursor-not-allowed opacity-60"
                              : isSelected
                              ? "bg-[#00ff66] text-black border-[#00ff66] font-black shadow-[0_0_15px_rgba(0,255,102,0.6)]"
                              : "bg-black/80 text-slate-100 border-[#00ff66]/30 hover:border-[#00ff66] hover:bg-[#00ff66]/10"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <span
                              className={`w-7 h-7 shrink-0 rounded-md flex items-center justify-center font-mono font-bold text-sm ${
                                isSelected
                                  ? "bg-black text-[#00ff66]"
                                  : isRet
                                  ? "bg-zinc-800 text-zinc-600"
                                  : "bg-[#00ff66]/20 text-[#00ff66] border border-[#00ff66]/40"
                              }`}
                            >
                              {e.nroejem}
                            </span>
                            <div className="truncate text-xs font-semibold">
                              <div className={`truncate ${e.ret_ok ? "line-through text-red-400" : ""}`}>
                                {e.nombreeje || "Sin nombre"}
                              </div>
                              {divFijoNum > 0 && (
                                <span className={`block text-[10px] font-mono ${isSelected ? "text-black" : "text-[#00ff66]"}`}>
                                  Div Fijo: {fmt.format(divFijoNum)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="shrink-0">
                            {isRet ? (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-red-400 bg-red-950/80 px-2 py-0.5 rounded border border-red-500/40">
                                {e.ret_ok ? "RET" : "BLOQ"}
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-md border ${
                                  isSelected
                                    ? "bg-black text-[#00ff66] border-black"
                                    : "bg-[#00ff66]/20 text-[#00ff66] border-[#00ff66]/50"
                                }`}
                              >
                                {isSelected ? "ELEGIDO" : "JUGAR"}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* TICKET DE APUESTAS FLOTANTE / ADAPTADO */}
          <Card className="min-w-0 bg-[#060a08] border border-[#00ff66]/30 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl lg:sticky lg:top-4">
            <CardHeader className="border-b border-[#00ff66]/20 p-3">
              <CardTitle className="text-xs sm:text-base font-bold text-[#00ff66] flex items-center justify-between">
                <span>Ticket de Apuestas</span>
                <span className="text-[10px] font-mono text-slate-400">WIN</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-3">
              
              <div className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-[#00ff66]/40 bg-black/80 p-2.5 text-xs">
                {caballo ? (
                  <>
                    <span className="min-w-0 break-words text-slate-100">
                      <b className="font-mono text-sm text-[#00ff66]">#{caballo.nroejem}</b>{" "}
                      <span className="font-semibold">{caballo.nombreeje}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0 h-7 w-7 text-slate-400 hover:text-red-400 hover:bg-red-950/40"
                      onClick={() => setCaballo(null)}
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Toque un ejemplar para jugarlo.
                  </span>
                )}
              </div>

              {/* MONTOS RÁPIDOS TECLADO TÁCTIL */}
              <div className="space-y-1">
                <div className="text-[10px] uppercase font-bold text-slate-400">
                  Montos rápidos (Bs.)
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {montosFijos.map((v) => (
                    <Button
                      key={v}
                      type="button"
                      variant="outline"
                      className="h-9 px-1 font-mono text-[11px] font-bold bg-black/60 border border-[#00ff66]/30 text-slate-200 hover:bg-[#00ff66]/15 hover:border-[#00ff66] hover:text-[#00ff66]"
                      onClick={() => setMonto(String(v))}
                    >
                      {v}
                    </Button>
                  ))}
                  {montosSumar.map((v) => (
                    <Button
                      key={`+${v}`}
                      type="button"
                      variant="outline"
                      className="h-9 px-1 font-mono text-[11px] font-bold bg-black/60 border border-[#00ff66]/30 text-[#00ff66] hover:bg-[#00ff66]/20 hover:border-[#00ff66]"
                      onClick={() => setMonto(String((Number.isFinite(montoNum) ? montoNum : 0) + v))}
                    >
                      +{v}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-9 font-mono text-xs font-bold bg-red-950/60 border border-red-500/50 text-red-400 hover:bg-red-600 hover:text-white"
                    onClick={() => setMonto("")}
                  >
                    C
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="win-monto" className="text-[11px] uppercase font-bold tracking-wider text-slate-300">
                  Monto (Bs.) {hipSel && <span className="text-[10px] text-[#00ff66] font-normal">(Base {fmt.format(cosBol)})</span>}
                </Label>
                <Input
                  id="win-monto"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={monto}
                  placeholder={`Múltiplo de ${cosBol}`}
                  onChange={(e) => setMonto(e.target.value)}
                  className="h-10 bg-black border border-[#00ff66]/50 text-white font-mono text-base focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
                />
              </div>

              <Button
                size="lg"
                className="w-full h-10 bg-[#00ff66]/20 hover:bg-[#00ff66]/30 text-[#00ff66] border border-[#00ff66]/60 text-xs font-bold tracking-wider transition-all disabled:opacity-40"
                onClick={agregar}
                disabled={!caballo || !Number.isFinite(montoNum) || montoNum <= 0}
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> AGREGAR AL TICKET
              </Button>

              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {ticket.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/80 border border-[#00ff66]/20 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0 break-words">
                      <div className="font-bold text-[#00ff66]">{l.hip} · {l.carrera}ªC</div>
                      <div className="text-slate-300">#{l.nro} {l.nombre}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="font-mono font-bold text-white">Bs. {fmt.format(l.monto)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-slate-400 hover:text-red-400"
                        onClick={() => setTicket((t) => t.filter((x) => x.id !== l.id))}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#00ff66]/60 bg-[#00ff66]/10 p-2.5 shadow-[0_0_15px_rgba(0,255,102,0.12)]">
                <span className="text-[11px] uppercase font-bold tracking-wider text-slate-200">Total Ticket</span>
                <span className="font-display font-mono text-lg sm:text-xl font-black text-[#00ff66]">
                  Bs. {fmt.format(total)}
                </span>
              </div>

              <Button
                size="lg"
                className="w-full h-11 bg-[#00ff66] hover:bg-[#00e65c] text-black text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(0,255,102,0.35)] transition-all disabled:opacity-40"
                disabled={ticket.length === 0 || procesarTicketMutation.isPending || !saldoVerificado || total > saldoDisponible}
                onClick={() => procesarTicketMutation.mutate()}
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {procesarTicketMutation.isPending
                  ? "PROCESANDO..."
                  : !saldoVerificado
                  ? "VERIFICANDO..."
                  : total > saldoDisponible
                  ? "SALDO INSUFICIENTE"
                  : "CONFIRMAR TICKET"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* LISTADO DE TICKETS JUGADOS */}
        <Card className="bg-[#060a08] border border-[#00ff66]/30 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl mt-6">
          <CardHeader className="border-b border-[#00ff66]/20 p-3">
            <CardTitle className="text-xs sm:text-base font-bold text-[#00ff66]">
              {isBanquero ? "Tickets de Jugadores Asignados" : "Mis Tickets Jugados"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-2 sm:pt-4">
            {misTickets.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No hay tickets registrados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#00ff66]/30 text-left uppercase text-[#00ff66]/80 text-[10px]">
                      <th className="py-2 px-2">Ticket #</th>
                      <th className="py-2 px-2">Hora</th>
                      <th className="py-2 px-2">Jugadas</th>
                      <th className="py-2 px-2 text-right">Total</th>
                      <th className="py-2 px-2 text-center">Ver</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#00ff66]/15 font-mono">
                    {misTickets.map((t) => (
                      <tr key={t.nroticket} className="hover:bg-[#00ff66]/5 transition-colors">
                        <td className="py-2 px-2 font-bold text-[#00ff66]">{t.nroticket}</td>
                        <td className="py-2 px-2 text-slate-300">{t.hora}</td>
                        <td className="py-2 px-2 text-slate-200">{t.lineas.length} jug.</td>
                        <td className="py-2 px-2 text-right font-bold text-white">{fmt.format(t.total)}</td>
                        <td className="py-2 px-2 text-center">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-[#00ff66] hover:bg-[#00ff66]/20"
                            onClick={() => setTicketModalData({
                              nroTicket: t.nroticket,
                              fecha: t.fecha,
                              hora: t.hora,
                              lineas: t.lineas.map(l => ({ id: crypto.randomUUID(), idprog: 0, idhip: "", hip: l.hip || "HÍPICO", carrera: l.carrera, nro: l.nro, nombre: l.nombre || `Ejemplar #${l.nro}`, monto: l.monto })),
                              total: t.total,
                            })}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

      </div>

      {/* MODAL COMPROBANTE TÉRMICO MÓVIL */}
      {ticketModalData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3">
          <div className="w-full max-w-sm rounded-2xl bg-white text-black p-4 shadow-2xl space-y-3 font-mono">
            
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-1.5 text-emerald-600 font-bold text-xs">
                <CheckCircle2 className="h-5 w-5" />
                <span>Comprobante de Ticket</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-black hover:bg-slate-200 rounded-full"
                onClick={() => setTicketModalData(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="rounded-xl border border-dashed border-slate-400 bg-slate-50 p-3 space-y-2 text-xs">
              <div className="flex justify-between font-bold text-xs">
                <span>TICKET:</span>
                <span>{ticketModalData.nroTicket}</span>
              </div>
              <div className="flex justify-between text-[10px] text-slate-600 border-b pb-1.5">
                <span>FECHA: {ticketModalData.fecha}</span>
                <span>HORA: {ticketModalData.hora}</span>
              </div>

              <div className="text-center font-bold text-slate-800 tracking-wider py-0.5 text-[11px]">
                TABLA FIJA SOLUTORRES<br />
                APUESTAS HÍPICAS (WIN)
              </div>

              <div className="border-t border-b border-dashed border-slate-300 py-1.5 space-y-1.5">
                {ticketModalData.lineas.map((l, idx) => (
                  <div key={idx} className="space-y-0.5 border-b border-slate-200 pb-1 last:border-b-0 last:pb-0">
                    <div className="font-bold text-emerald-800 uppercase text-[10px]">
                      📌 {l.hip} — {l.carrera}ª CARRERA
                    </div>
                    <div className="flex justify-between items-center text-slate-800 text-[11px]">
                      <span>• #{l.nro} {l.nombre}</span>
                      <span className="font-bold text-black">{fmt.format(l.monto)}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-0.5 pt-1">
                <div className="flex justify-between font-bold text-xs border-t border-slate-300 pt-1">
                  <span>TOTAL BS.</span>
                  <span>{fmt.format(ticketModalData.total)}</span>
                </div>
              </div>

              <div className="text-center text-[9px] text-slate-400 pt-1 font-mono">
                CONTROL: {Math.random().toString(36).substring(2, 12).toUpperCase()}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold uppercase text-xs py-2.5 rounded-xl shadow-lg"
                onClick={() => enviarTicketWhatsApp(ticketModalData)}
              >
                <MessageCircle className="w-3.5 h-3.5 mr-1.5" /> WhatsApp
              </Button>
              <Button
                className="flex-1 bg-slate-800 hover:bg-slate-900 text-white font-bold uppercase text-xs py-2.5 rounded-xl shadow-lg"
                onClick={() => setTicketModalData(null)}
              >
                Cerrar
              </Button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
