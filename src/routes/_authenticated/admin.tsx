import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Usuarios y roles — Tabla Fija" },
      {
        name: "description",
        content: "Panel del administrador: aprueba banqueros y revisa las cuentas registradas.",
      },
      { property: "og:title", content: "Usuarios y roles — Tabla Fija" },
      { property: "og:description", content: "Aprueba banqueros y revisa las cuentas registradas." },
    ],
  }),
  component: () => (
    <RoleGate allow={["admin"]}>
      <AdminPage />
    </RoleGate>
  ),
});

type Row = {
  id: string;
  email: string | null;
  display_name: string | null;
  invite_code: string | null;
  banquero_id: string | null;
};

function AdminPage() {
  const qc = useQueryClient();

  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const [{ data: profiles, error }, { data: roles, error: rErr }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, display_name, invite_code, banquero_id")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (error) throw error;
      if (rErr) throw rErr;
      const byUser = new Map<string, string[]>();
      for (const r of roles ?? []) {
        byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.role as string]);
      }
      return (profiles as Row[]).map((p) => ({ ...p, roles: byUser.get(p.id) ?? [] }));
    },
  });

  async function toggleBanquero(userId: string, enable: boolean) {
    const { error } = await supabase.rpc("admin_set_banquero", {
      _user_id: userId,
      _enable: enable,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(enable ? "Ahora es banquero" : "Rol de banquero retirado");
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  }

  const users = usersQ.data ?? [];

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Administración" subtitle="Administrador" />

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-2xl">Usuarios registrados ({users.length})</h2>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
          {users.map((u) => {
            const isBanquero = u.roles.includes("banquero");
            const isAdmin = u.roles.includes("admin");
            return (
              <li key={u.id} className="px-3 py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{u.display_name ?? "Sin nombre"}</p>
                    <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    <p className="mt-1 text-[11px] uppercase tracking-wide text-primary">
                      {isAdmin ? "Admin · " : ""}
                      {isBanquero ? "Banquero" : "Jugador"}
                      {u.invite_code ? ` · ${u.invite_code}` : ""}
                    </p>
                  </div>
                  {!isAdmin && (
                    <Button
                      size="sm"
                      variant={isBanquero ? "outline" : "default"}
                      className="shrink-0"
                      onClick={() => toggleBanquero(u.id, !isBanquero)}
                    >
                      {isBanquero ? "Quitar" : "Aprobar"}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
          {users.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              Todavía no hay usuarios registrados.
            </li>
          )}
        </ul>
      </section>
    </main>
  );
}
