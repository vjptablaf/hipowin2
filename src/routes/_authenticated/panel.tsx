import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Calendar, Settings, DollarSign, ShieldAlert, Award, LogOut } from "lucide-react";

export const Route = createFileRoute("/_authenticated/panel")({
  head: () => ({
    meta: [
      { title: "Panel Superadmin — Tabla Fija" },
      { name: "description", content: "Panel de control del superadministrador hípico." },
      { property: "og:title", content: "Panel Superadmin — Tabla Fija" },
      { property: "og:description", content: "Panel de control del superadministrador hípico." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PanelPage,
});

const BOTONES = [
  {
    to: "/cargar-programa",
    icon: Calendar,
    label: "Cargar Carreras",
    color: "emerald",
  },
  {
    to: "/dividendos",
    icon: DollarSign,
    label: "Configurar Dividendos",
    color: "emerald",
  },
  {
    to: "/apuestas-hipicas",
    icon: Award,
    label: "Apostar",
    color: "emerald",
  },
  {
    to: "/retirados",
    icon: ShieldAlert,
    label: "Retirados",
    color: "red",
  },
  {
    to: "/resultados",
    icon: Award,
    label: "Resultados",
    color: "emerald",
  },
] as const;

function PanelPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();

  // Solo superadmin: se valida contra user_roles en cada carga.
  const superQ = useQuery({
    queryKey: ["me-superadmin"],
    queryFn: async () => {
      const { data: auth, error: uErr } = await supabase.auth.getUser();
      const user = auth.user;
      if (uErr || !user) return false;
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .eq("role", "superadmin")
        .maybeSingle();
      if (error) throw error;
      return !!data;
    },
  });

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/", replace: true });
  }

  if (superQ.isPending) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4">
        <p className="text-sm text-emerald-400/70">Cargando…</p>
      </main>
    );
  }

  if (!superQ.data) {
    return (
      <main className="grid min-h-screen place-items-center bg-black px-4">
        <div className="max-w-sm rounded-xl border border-emerald-500/30 bg-zinc-950 p-6 text-center shadow-[0_0_25px_rgba(16,185,129,0.15)]">
          <ShieldAlert className="mx-auto h-10 w-10 text-emerald-400" />
          <h1 className="mt-3 font-display text-2xl text-emerald-400">Acceso denegado</h1>
          <p className="mt-2 text-sm text-zinc-400">
            Esta sección es solo para superadministradores.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center justify-center rounded-md border border-emerald-500/50 px-4 py-2 text-sm font-semibold text-emerald-400"
          >
            Volver
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-black px-4 pb-16">
      <div className="my-6 text-center">
        <h1 className="font-display text-3xl font-extrabold tracking-wider text-emerald-400 drop-shadow-[0_0_10px_rgba(16,185,129,0.4)]">
          SUPERADMIN PANEL
        </h1>
        <p className="mt-1 text-xs uppercase tracking-[0.25em] text-emerald-500/70">
          Control general de operaciones hípicas y taquilla
        </p>
      </div>

      <div className="mx-auto grid max-w-md grid-cols-1 gap-3.5">
        {BOTONES.map((b) => {
          const Icon = b.icon;
          const rojo = b.color === "red";
          return (
            <Link
              key={b.to}
              to={b.to}
              className={`flex h-14 items-center gap-4 rounded-xl border bg-zinc-950 px-5 font-bold text-base shadow-[0_0_15px_rgba(0,0,0,0.8)] transition-colors active:scale-[0.98] ${
                rojo
                  ? "border-red-500/40 text-red-400 hover:bg-red-500/20"
                  : "border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/20"
              }`}
            >
              <Icon className={`h-6 w-6 ${rojo ? "text-red-400" : "text-emerald-400"}`} />
              <span>{b.label}</span>
            </Link>
          );
        })}

        <div className="mt-2 border-t border-zinc-800 pt-4">
          <button
            onClick={signOut}
            className="flex h-14 w-full items-center justify-center gap-2 rounded-xl border border-red-500/60 bg-red-950/40 font-bold text-base text-red-400 shadow-lg transition-colors hover:bg-red-500/20 active:scale-[0.98]"
          >
            <LogOut className="h-5 w-5" />
            <span>Salir</span>
          </button>
        </div>
      </div>
    </main>
  );
}
