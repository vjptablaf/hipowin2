// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { HelpCircle, X, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Usuarios y roles — Tabla Fija" },
      {
        name: "description",
        content: "Panel del administrador: aprueba banqueros, fija límites y gestiona claves.",
      },
      { property: "og:title", content: "Usuarios y roles — Tabla Fija" },
      { property: "og:description", content: "Aprueba banqueros, fija límites y gestiona claves." },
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
  max_tablas: number | null;
};

function AdminPage() {
  const qc = useQueryClient();
  const [limites, setLimites] = useState<Record<string, string>>({});
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [helpOpen, setHelpOpen] = useState(false);

  const usersQ = useQuery({
    queryKey: ["admin-users"],
    queryFn: async () => {
      const [{ data: profiles, error }, { data: roles, error: rErr }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, email, display_name, invite_code, banquero_id, max_tablas")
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

  async function actualizarLimite(userId: string, currentMax: number | null) {
    const valStr = limites[userId] !== undefined ? limites[userId] : String(currentMax ?? 10);
    const parsed = Number.parseInt(valStr, 10);

    if (Number.isNaN(parsed) || parsed < 0) {
      toast.error("Por favor ingrese un número válido de tablas");
      return;
    }

    const { error } = await supabase.rpc("admin_set_max_tablas", {
      _user_id: userId,
      _max_tablas: parsed,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success("Límite de tablas actualizado exitosamente");
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  }

  async function actualizarClave(email: string | null) {
    if (!email) {
      toast.error("Este usuario no tiene correo asociado");
      return;
    }
    const nuevaClave = passwords[email] || "87186233"; // Usa 87186233 por defecto si está vacío

    if (nuevaClave.length < 6) {
      toast.error("La clave debe tener al menos 6 caracteres");
      return;
    }

    const { error } = await supabase.rpc("admin_update_user_password", {
      target_email: email.trim().toLowerCase(),
      new_password: nuevaClave,
    });

    if (error) {
      toast.error(error.message);
      return;
    }

    toast.success(`¡Clave actualizada a "${nuevaClave}" para ${email}!`);
    setPasswords((prev) => ({ ...prev, [email]: "" }));
  }

  const users = usersQ.data ?? [];

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <div className="flex items-center justify-between mb-4">
        <AppNav title="Administración" subtitle="Administrador" />
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5 mt-2"
          onClick={() => setHelpOpen(true)}
        >
          <HelpCircle className="h-4 w-4" />
          Ayuda
        </Button>
      </div>

      {/* Modal de Ayuda Explicativa */}
      {helpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-card border p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold flex items-center gap-2">
                <HelpCircle className="h-5 w-5 text-primary" />
                Ayuda: Usuarios y Roles (Admin)
              </h3>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setHelpOpen(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>
                Este panel centraliza la gestión de cuentas del sistema Tabla Fija, permitiendo controlar banqueros, límites y claves de acceso.
              </p>
              <div className="space-y-2 border-t pt-3">
                <p className="font-semibold text-foreground">Funciones principales:</p>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li><strong className="text-foreground">Aprobar Banqueros:</strong> Otorga o retira el rol de banquero a los usuarios.</li>
                  <li><strong className="text-foreground">Límite de Tablas:</strong> Configura la cantidad máxima de tablas permitidas por banquero.</li>
                  <li><strong className="text-foreground">Restablecer Clave:</strong> Permite cambiar la contraseña de cualquier usuario de forma directa (por defecto a 87186233 o una personalizada) ideal para usuarios con correos ficticios.</li>
                </ul>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <Button onClick={() => setHelpOpen(false)}>Entendido</Button>
            </div>
          </div>
        </div>
      )}

      <section className="rounded-2xl border bg-card p-4">
        <h2 className="text-2xl font-bold">Usuarios registrados ({users.length})</h2>
        <ul className="mt-3 divide-y divide-border overflow-hidden rounded-xl border">
          {users.map((u) => {
            const isBanquero = u.roles.includes("banquero");
            const isAdmin = u.roles.includes("admin");
            
            const currentVal = limites[u.id] !== undefined ? limites[u.id] : String(u.max_tablas ?? 10);
            const userPassInput = u.email ? (passwords[u.email] !== undefined ? passwords[u.email] : "") : "";

            return (
              <li key={u.id} className="px-3 py-3 space-y-3">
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

                {isBanquero && !isAdmin && (
                  <div className="flex items-end gap-2 pt-2 border-t border-border/50">
                    <div className="flex-1 space-y-1">
                      <Label htmlFor={`limite-${u.id}`} className="text-xs">
                        Límite de tablas permitidas
                      </Label>
                      <Input
                        id={`limite-${u.id}`}
                        type="number"
                        min="0"
                        className="h-8 text-sm"
                        value={currentVal}
                        onChange={(e) =>
                          setLimites((prev) => ({ ...prev, [u.id]: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-8"
                      onClick={() => actualizarLimite(u.id, u.max_tablas)}
                    >
                      Fijar límite
                    </Button>
                  </div>
                )}

                {/* Sección para restablecer la clave del usuario */}
                {/* Sección para restablecer la clave de cualquier usuario */}
                {u.email && (
                  <div className="flex items-end gap-2 pt-2 border-t border-border/50 bg-muted/20 p-2 rounded-lg">
                    <div className="flex-1 space-y-1">
                      <Label htmlFor={`pass-${u.id}`} className="text-xs flex items-center gap-1">
                        <KeyRound className="h-3 w-3 text-primary" /> Nueva clave (dejar vacío = 87186233)
                      </Label>
                      <Input
                        id={`pass-${u.id}`}
                        type="text"
                        className="h-8 text-sm"
                        placeholder="87186233"
                        value={userPassInput}
                        onChange={(e) =>
                          setPasswords((prev) => ({ ...prev, [u.email!]: e.target.value }))
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 border-primary/50 text-primary hover:bg-primary/10"
                      onClick={() => actualizarClave(u.email)}
                    >
                      Cambiar clave
                    </Button>
                  </div>
                )}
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
