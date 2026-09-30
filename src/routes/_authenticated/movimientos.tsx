import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { useSession } from "@/hooks/useSession";
import { bs, type Ticket } from "@/lib/tabla";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

type MovimientoItem = {
  id: string;
  tipo: "ticket" | "deposito" | "retiro";
  created_at: string;
  monto: number;
  descripcion: string;
  estado: string;
};

export const Route = createFileRoute("/_authenticated/movimientos")({
  head: () => ({
    meta: [
      { title: "Movimientos — Tabla Fija" },
      { name: "description", content: "Historial de jugadas, depósitos y retiros." },
    ],
  }),
  component: MovimientosPage,
});

function MovimientosPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();

  // Estados para los filtros de fecha
  const [filtroDesde, setFiltroDesde] = useState("");
  const [filtroHasta, setFiltroHasta] = useState("");

  const ticketsQ = useQuery({
    queryKey: ["movimientos-tickets", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tickets")
        .select(`
          *,
          horses:horse_id (
            id,
            number,
            name,
            retired,
            blocked
          )
        `)
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as (Ticket & { horses?: { number: number; name: string } | null })[];
    },
  });

  // Consulta opcional de depósitos (manejando por si la tabla no existe o usa otro nombre)
  const depositosQ = useQuery({
    queryKey: ["movimientos-depositos", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("deposits")
        .select("*")
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) return []; // Si da error 404 o no existe la tabla, devolvemos vacío para no romper la app
      return data ?? [];
    },
  });

  // Consulta opcional de retiros
  const retirosQ = useQuery({
    queryKey: ["movimientos-retiros", session?.userId],
    enabled: !!session?.userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("withdrawals")
        .select("*")
        .eq("player_id", session!.userId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return data ?? [];
    },
  });

  const isLoading = ticketsQ.isFetching || depositosQ.isFetching || retirosQ.isFetching;

  async function handleRefresh() {
    await Promise.all([ticketsQ.refetch(), depositosQ.refetch(), retirosQ.refetch()]);
    toast.success("Movimientos actualizados");
  }

  // Combinar y unificar todos los movimientos en una sola lista cronológica
  const movimientos = useMemo<MovimientoItem[]>(() => {
    const lista: MovimientoItem[] = [];

    ticketsQ.data?.forEach((t) => {
      const h = t.horses;
      const estadoDesc =
        t.status === "won"
          ? `GANÓ (Bs ${bs(Number(t.payout))})`
          : t.status === "lost"
          ? "NO PEGÓ"
          : t.status === "cancelled"
          ? "ANULADO"
          : "EN JUEGO";

      lista.push({
        id: `ticket-${t.id}`,
        tipo: "ticket",
        created_at: t.created_at || "",
        monto: Number(t.amount),
        descripcion: `Ticket ${t.code} | ${h ? `#${h.number}${h.name}` : "Caballo"} | ${Number(t.multiplier)} tab.`,
        estado: estadoDesc,
      });
    });

    depositosQ.data?.forEach((d: any) => {
      lista.push({
        id: `deposit-${d.id}`,
        tipo: "deposito",
        created_at: d.created_at || "",
        monto: Number(d.amount),
        descripcion: `Depósito (${d.reference || "Sin ref"})`,
        estado: d.status === "approved" ? "APROBADO" : d.status === "rejected" ? "RECHAZADO" : "PENDIENTE",
      });
    });

    retirosQ.data?.forEach((r: any) => {
      lista.push({
        id: `withdrawal-${r.id}`,
        tipo: "retiro",
        created_at: r.created_at || "",
        monto: Number(r.amount),
        descripcion: `Retiro a ${r.bank || "Banco"} (${r.account_number || ""})`,
        estado: r.status === "approved" ? "PAGADO" : r.status === "rejected" ? "RECHAZADO" : "PENDIENTE",
      });
    });

    return lista.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [ticketsQ.data, depositosQ.data, retirosQ.data]);

  // Filtrar movimientos según las fechas seleccionadas
  const movimientosFiltrados = useMemo(() => {
    return movimientos.filter((m) => {
      if (!m.created_at) return true;
      const fechaMov = m.created_at.split("T")[0];
      if (filtroDesde && fechaMov < filtroDesde) return false;
      if (filtroHasta && fechaMov > filtroHasta) return false;
      return true;
    });
  }, [movimientos, filtroDesde, filtroHasta]);

  // Función para enviar los movimientos filtrados por WhatsApp
  function enviarMovimientosWhatsApp() {
    if (movimientosFiltrados.length === 0) {
      toast.error("No hay movimientos en el rango de fechas seleccionado para enviar.");
      return;
    }

    let mensaje = `*HISTORIAL DE MOVIMIENTOS*%0A`;
    if (filtroDesde) mensaje += `Desde: ${filtroDesde}%0A`;
    if (filtroHasta) mensaje += `Hasta: ${filtroHasta}%0A`;
    mensaje += `----------------------------------%0A`;

    movimientosFiltrados.forEach((m, index) => {
      const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
      const tipoIcono = m.tipo === "ticket" ? "🎟️" : m.tipo === "deposito" ? "📥" : "📤";
      mensaje += `${index + 1}. ${tipoIcono} *${m.tipo.toUpperCase()}* | ${fechaCorta}%0A`;
      mensaje += `   ${m.descripcion}%0A`;
      mensaje += `   Monto: Bs ${bs(m.monto)} | _${m.estado}_%0A`;
      mensaje += `----------------------------------%0A`;
    });

    mensaje += `Total registros: ${movimientosFiltrados.length}`;

    const urlWhatsApp = `https://api.whatsapp.com/send?text=${mensaje}`;
    window.open(urlWhatsApp, "_blank");
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Movimientos" />

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-bold">Historial general</h2>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-2 border-green-500/50 text-green-600 hover:bg-green-500/10 dark:text-green-400"
            onClick={enviarMovimientosWhatsApp}
          >
            <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
            </svg>
            <span>WhatsApp</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={isLoading}
            onClick={handleRefresh}
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            Actualizar
          </Button>
        </div>
      </div>

      {/* Controles de Filtros de Fecha */}
      <section className="mb-4 rounded-2xl border bg-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="desde" className="text-xs">Desde la fecha</Label>
            <Input
              id="desde"
              type="date"
              value={filtroDesde}
              onChange={(e) => setFiltroDesde(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="hasta" className="text-xs">Hasta la fecha</Label>
            <Input
              id="hasta"
              type="date"
              value={filtroHasta}
              onChange={(e) => setFiltroHasta(e.target.value)}
              className="h-9 text-xs"
            />
          </div>
        </div>

        {(filtroDesde || filtroHasta) && (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => {
                setFiltroDesde("");
                setFiltroHasta("");
              }}
            >
              Limpiar filtros de fecha
            </Button>
          </div>
        )}
      </section>

      {/* Lista de Movimientos */}
      <section className="rounded-2xl border bg-card p-4">
        <ul className="divide-y divide-border overflow-hidden rounded-xl border">
          {movimientosFiltrados.map((m) => {
            const fechaCorta = m.created_at ? m.created_at.split("T")[0] : "";
            return (
              <li key={m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-secondary">
                      {m.tipo === "ticket" ? "🎟️" : m.tipo === "deposito" ? "📥" : "📤"}
                    </span>
                    <p className="truncate font-semibold text-sm">{m.descripcion}</p>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 ml-9">
                    Fecha: {fechaCorta} · <span className="font-medium uppercase">{m.estado}</span>
                  </p>
                </div>
                <div className="text-right shrink-0 ml-9 sm:ml-0">
                  <span
                    className={`font-display text-base font-bold ${
                      m.tipo === "deposito"
                        ? "text-primary"
                        : m.tipo === "retiro"
                        ? "text-destructive"
                        : "text-foreground"
                    }`}
                  >
                    {m.tipo === "deposito" ? "+" : m.tipo === "retiro" ? "-" : ""} Bs {bs(m.monto)}
                  </span>
                </div>
              </li>
            );
          })}
          {movimientosFiltrados.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              No se encontraron movimientos registrados en el rango de fechas seleccionado.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
