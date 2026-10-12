import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, X, ArrowLeft, Send, Wallet, RefreshCw } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/apuestas-hipicas")({
  head: () => ({ meta: [
    { title: "Apuestas Hípicas Win — Tabla Fija Solutorres" },
    { name: "description", content: "Selección de ejemplares y preparación de tickets ganador del programa hípico del día." },
  ] }),
  component: ApuestasHipicasPage,
});

const fmt = new Intl.NumberFormat("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function todayISO() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

type Ejemplar = { nroejem: string | null; nombreeje: string | null; ret_ok: boolean | null; bloquea_ok: boolean | null };
type Linea = { id: string; idprog: number; idhip: string; hip: string; carrera: number; nro: string; nombre: string; monto: number };

function ApuestasHipicasPage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [fecha] = useState(todayISO);
  const [hip, setHip] = useState("");
  const [idprog, setIdprog] = useState<number | null>(null);
  const [caballo, setCaballo] = useState<Ejemplar | null>(null);
  const [monto, setMonto] = useState("");
  const [ticket, setTicket] = useState<Linea[]>([]);

  // 1. Consultar saldo del usuario logueado directamente desde la columna 'balance'
  const { data: perfil, isLoading: saldoLoading, isFetching: saldoFetching, refetch: refetchSaldo } = useQuery({
    enabled: !!user?.id,
    queryKey: ["user-profile-saldo", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("balance")
        .eq("id", user?.id)
        .maybeSingle();

      if (error) {
        console.error("Error obteniendo saldo:", error);
        throw error;
      }
      return { saldo: Number(data?.balance ?? 0) };
    },
  });

  const saldoDisponible = perfil?.saldo ?? 0;

  const hipQuery = useQuery({
    enabled: !authLoading,
    queryKey: ["apuestas-hips-win", fecha],
    queryFn: async () => {
      const { data: progs, error: progError } = await supabase.from("programa").select("idhip").eq("fecha", fecha);
      if (progError) throw progError;
      const ids = Array.from(new Set((progs ?? []).map((p) => p.idhip)));
      if (!ids.length) return [];
      const { data, error } = await supabase.from("hipodromos").select("idhip, nomhip, cos_bol").in("idhip", ids).eq("activo", true).order("nomhip");
      if (error) throw error;
      return data ?? [];
    },
  });

  const carrerasQuery = useQuery({
    enabled: !!hip,
    queryKey: ["apuestas-carreras-win", hip, fecha],
    queryFn: async () => {
      if (!hip) return [];
      const { data, error } = await supabase.from("programa").select("idprog, carrera, hora").eq("idhip", hip).eq("fecha", fecha).eq("bloquea_ok", false).eq("conf_ok", false).order("carrera");
      if (error) throw error;
      return data ?? [];
    },
  });

  const ejemplaresQuery = useQuery({
    enabled: idprog !== null,
    queryKey: ["apuestas-ejem-win", idprog],
    queryFn: async () => {
      if (idprog === null) return [];
      const { data, error } = await supabase.from("detprog").select("nroejem, nombreeje, ret_ok, bloquea_ok").eq("idprog", idprog);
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

  // 2. Mutación: Validar saldo en 'balance', descontar de 'profiles' y guardar en 'apuestas_win'
  const procesarTicketMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Usuario no autenticado.");
      if (ticket.length === 0) throw new Error("El ticket está vacío.");

      // Re-verificar saldo disponible actual de la columna 'balance'
      const { data: profData, error: profErr } = await supabase
        .from("profiles")
        .select("balance")
        .eq("id", user.id)
        .single();

      if (profErr) throw new Error("No se pudo verificar el saldo actual.");
      const saldoActual = Number(profData?.balance ?? 0);

      if (saldoActual < total) {
        throw new Error(`Saldo insuficiente. Tu saldo actual es Bs. ${fmt.format(saldoActual)} y el ticket es de Bs. ${fmt.format(total)}.`);
      }

      const nuevoSaldo = saldoActual - total;
      const nroTicket = Date.now().toString().slice(-8);

      // A. Descontar saldo en la columna 'balance' de la tabla 'profiles'
      const { error: updateProfErr } = await supabase
        .from("profiles")
        .update({ balance: nuevoSaldo })
        .eq("id", user.id);

      if (updateProfErr) throw new Error(`Error al actualizar saldo: ${updateProfErr.message}`);

      // B. Registrar movimiento financiero
      await supabase.from("movimientos").insert({
        user_id: user.id,
        tipo: "apuesta",
        monto: total,
        concepto: `Apuesta Hípica Win - Ticket #${nroTicket}`,
        fecha: fecha,
      });

      // C. Registrar jugadas en la tabla 'apuestas_win'
      const jugadasToInsert = ticket.map((l) => ({
        nroticket: nroTicket,
        idprog: l.idprog,
        idhip: l.idhip,
        fecha: fecha,
        carrera: l.carrera,
        nroejem: l.nro,
        monto: l.monto,
        user_id: user.id,
      }));

      const { error: insertErr } = await supabase.from("apuestas_win").insert(jugadasToInsert);
      if (insertErr) throw insertErr;

      return { nroTicket, count: ticket.length, total, nuevoSaldo };
    },
    onSuccess: (data) => {
      toast.success(`¡Ticket #${data.nroTicket} procesado con éxito! Saldo restante: Bs. ${fmt.format(data.nuevoSaldo)}`);
      setTicket([]);
      qc.invalidateQueries({ queryKey: ["user-profile-saldo"] });
      qc.invalidateQueries({ queryKey: ["apuestas-carreras-win"] });
    },
    onError: (e: Error) => {
      toast.error(e.message || "Error al procesar el ticket");
    },
  });

  const handleManualRefresh = () => {
    refetchSaldo();
    qc.invalidateQueries({ queryKey: ["apuestas-hips-win"] });
    toast.info("Saldo e información actualizados");
  };

  if (authLoading) return <div className="p-4 text-muted-foreground">Cargando…</div>;

  return (
    <div className="container mx-auto max-w-6xl space-y-5 p-3 sm:p-4">
      <div className="flex flex-wrap gap-2 items-center justify-between border-b pb-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 px-3 text-xs"
          onClick={() => navigate({ to: "/panel" })}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> VOLVER AL PANEL
        </Button>

        {/* Indicador de Saldo en Vivo con Botón de Actualizar */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-mono text-xs font-bold">
            <Wallet className="h-4 w-4" />
            <span>SALDO: Bs. {saldoLoading ? "..." : fmt.format(saldoDisponible)}</span>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 rounded-full text-emerald-400 hover:bg-emerald-500/20"
            title="Actualizar saldo"
            onClick={handleManualRefresh}
            disabled={saldoFetching}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${saldoFetching ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      <h1 className="font-display text-2xl font-bold">Apuestas Hípicas (Win)</h1>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="win-hip">Hipódromo</Label>
          <select id="win-hip" value={hip} onChange={(e) => { setHip(e.target.value); setIdprog(null); setCaballo(null); }} className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm">
            <option value="">{hipQuery.isLoading ? "Cargando…" : hipodromos.length ? "Selecciona hipódromo" : "Sin carreras hoy"}</option>
            {hipodromos.map((h) => <option key={h.idhip} value={h.idhip}>{h.nomhip.trim()} {h.cos_bol ? `(Boleto: ${fmt.format(Number(h.cos_bol))})` : ""}</option>)}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="win-carrera">Carrera</Label>
          <select id="win-carrera" value={idprog ?? ""} disabled={!hip} onChange={(e) => { setIdprog(e.target.value ? Number(e.target.value) : null); setCaballo(null); }} className="h-11 w-full rounded-md border border-border bg-card px-3 text-sm disabled:opacity-50">
            <option value="">{carrerasQuery.isLoading ? "Cargando…" : hip && !carreras.length ? "Sin carreras abiertas" : "Selecciona carrera"}</option>
            {carreras.map((c) => <option key={c.idprog} value={c.idprog}>{c.carrera}ª Carrera{c.hora ? ` · ${c.hora}` : ""}</option>)}
          </select>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="min-w-0">
          <CardHeader><CardTitle className="text-base">Ejemplares</CardTitle></CardHeader>
          <CardContent>
            {idprog === null ? <p className="py-6 text-center text-muted-foreground">Selecciona hipódromo y carrera.</p> : ejemplaresQuery.isLoading ? <p className="py-6 text-center text-muted-foreground">Cargando ejemplares…</p> : !ejemplares.length ? <p className="py-6 text-center text-muted-foreground">Sin ejemplares disponibles.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full table-fixed text-sm">
                  <thead><tr className="border-b border-border text-left text-xs uppercase text-muted-foreground"><th className="w-10 py-2">#</th><th className="py-2">Ejemplar / Caballo</th><th className="w-24 py-2 text-right">Acción</th></tr></thead>
                  <tbody>{ejemplares.map((e, index) => (
                    <tr key={`${e.nroejem}-${index}`} className={`border-b border-border/50 ${caballo?.nroejem === e.nroejem ? "bg-primary/10" : ""}`}>
                      <td className="py-2 font-mono font-bold">{e.nroejem}</td>
                      <td className={`break-words py-2 pr-2 ${e.ret_ok ? "text-muted-foreground line-through" : ""}`}>{e.nombreeje || "Sin nombre"}</td>
                      <td className="py-2 text-right">{e.ret_ok || e.bloquea_ok ? <span className="text-xs text-destructive">{e.ret_ok ? "RETIRADO" : "BLOQUEADO"}</span> : <Button size="sm" className="min-h-11" onClick={() => setCaballo(e)}>JUGAR</Button>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:sticky lg:top-4">
          <CardHeader><CardTitle className="text-base">Ticket de apuestas</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex min-h-14 items-center justify-between gap-2 rounded-md border border-border p-3 text-sm">
              {caballo ? <><span className="min-w-0 break-words"><b>#{caballo.nroejem}</b> {caballo.nombreeje} · <span className="text-primary">GANADOR (WIN)</span></span><Button variant="ghost" size="icon" className="shrink-0" aria-label="Quitar caballo seleccionado" title="Quitar selección" onClick={() => setCaballo(null)}><X className="h-4 w-4" /></Button></> : <span className="text-muted-foreground">Sin caballo seleccionado</span>}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[cosBol, cosBol * 2, cosBol * 5, cosBol * 10].map((v) => <Button key={v} variant="outline" className="h-11 px-2 text-xs" onClick={() => setMonto(String(v))}>{v}</Button>)}
              {[cosBol, cosBol * 2, cosBol * 5].map((v) => <Button key={`+${v}`} variant="outline" className="h-11 px-2 text-xs" onClick={() => setMonto(String((Number.isFinite(montoNum) ? montoNum : 0) + v))}>+{v}</Button>)}
              <Button variant="destructive" className="h-11" aria-label="Limpiar monto" title="Limpiar monto" onClick={() => setMonto("")}>C</Button>
            </div>
            <div className="space-y-1">
              <Label htmlFor="win-monto">Monto (Bs.) {hipSel && <span className="text-xs text-muted-foreground">(Múltiplo de {fmt.format(cosBol)})</span>}</Label>
              <Input id="win-monto" type="number" min="0" step="0.01" inputMode="decimal" value={monto} placeholder={`Múltiplo de ${cosBol}`} onChange={(e) => setMonto(e.target.value)} className="h-11 font-mono text-lg" />
            </div>
            <Button size="lg" className="w-full px-2" onClick={agregar} disabled={!caballo || !Number.isFinite(montoNum) || montoNum <= 0}><Plus className="mr-1 h-4 w-4" /> AGREGAR AL TICKET</Button>
            <div className="space-y-2" aria-live="polite">
              {ticket.map((l) => <div key={l.id} className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-xs"><div className="min-w-0 break-words"><div className="font-semibold">{l.hip} · {l.carrera}ª · WIN</div><div className="text-muted-foreground">#{l.nro} {l.nombre}</div></div><div className="flex shrink-0 items-center gap-1"><span className="font-mono">Bs. {fmt.format(l.monto)}</span><Button variant="ghost" size="icon" aria-label={`Eliminar apuesta ${l.nro}`} title="Eliminar apuesta" onClick={() => setTicket((t) => t.filter((x) => x.id !== l.id))}><Trash2 className="h-4 w-4 text-destructive" /></Button></div></div>)}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 p-3">
              <span className="text-xs uppercase">Total ticket</span>
              <span className="font-display text-xl font-bold">Bs. {fmt.format(total)}</span>
            </div>

            <Button 
              size="lg" 
              className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold" 
              disabled={ticket.length === 0 || procesarTicketMutation.isPending || total > saldoDisponible} 
              onClick={() => procesarTicketMutation.mutate()}
            >
              <Send className="w-4 h-4 mr-2" />
              {procesarTicketMutation.isPending ? "PROCESANDO..." : total > saldoDisponible ? "SALDO INSUFICIENTE" : "CONFIRMAR Y DESCONTAR TICKET"}
            </Button>

            <p role="status" className="text-xs text-muted-foreground text-center">
              {ticket.length === 0 
                ? "Agrega al menos una apuesta para registrar el ticket." 
                : total > saldoDisponible 
                ? `Te faltan Bs. ${fmt.format(total - saldoDisponible)} para confirmar este ticket.` 
                : "Haz clic para registrar el ticket y descontar de tu saldo."}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
