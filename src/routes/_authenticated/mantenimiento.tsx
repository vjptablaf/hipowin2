/* eslint-disable */
// @ts-nocheck
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { 
  ShieldAlert, KeyRound, UserX, Database, RefreshCw, 
  Search, Lock, CheckCircle2, AlertTriangle, ShieldCheck 
} from "lucide-react";
import { toast } from "sonner";

export function SuperadminMaintenanceView() {
  const qc = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [targetEmail, setTargetEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [updatingPass, setUpdatingPass] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  // Consulta de usuarios registrados con sus roles y perfiles
  const { data: usuarios = [], isLoading, refetch } = useQuery({
    queryKey: ["superadmin-users-list"],
    queryFn: async () => {
      const [{ data: profs, error: pErr }, { data: roles, error: rErr }] = await Promise.all([
        supabase.from("profiles").select("id, email, display_name, balance, created_at").order("created_at", { ascending: false }),
        supabase.from("user_roles").select("user_id, role"),
      ]);

      if (pErr) throw pErr;
      if (rErr) throw rErr;

      const rolesMap = new Map();
      (roles ?? []).forEach((r) => {
        const arr = rolesMap.get(r.user_id) || [];
        arr.push(r.role);
        rolesMap.set(r.user_id, arr);
      });

      return (profs ?? []).map((u) => ({
        ...u,
        roles: rolesMap.get(u.id) || ["jugador"],
      }));
    },
  });

  // Cambiar clave de cualquier usuario
  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!targetEmail.trim() || !newPassword.trim()) {
      toast.error("Ingresa el correo y la nueva contraseña.");
      return;
    }
    if (newPassword.length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres.");
      return;
    }

    setUpdatingPass(true);
    try {
      const { error } = await supabase.rpc("superadmin_change_password", {
        target_email: targetEmail.trim().toLowerCase(),
        new_password: newPassword.trim(),
      });

      if (error) throw error;

      toast.success(`Contraseña actualizada con éxito para ${targetEmail}`);
      setTargetEmail("");
      setNewPassword("");
    } catch (err: any) {
      toast.error(err.message || "Error al actualizar contraseña.");
    } finally {
      setUpdatingPass(false);
    }
  }

  // Eliminar usuario completamente de la BD
  async function handleDeleteUser(userId: string, email: string) {
    if (!confirm(`⚠️ ¿Estás seguro de ELIMINAR PERMANENTEMENTE al usuario ${email}? Esta acción borra su perfil y acceso.`)) {
      return;
    }

    setDeletingUserId(userId);
    try {
      const { error } = await supabase.rpc("superadmin_delete_user", {
        target_user_id: userId,
      });

      if (error) throw error;

      toast.success(`Usuario ${email} eliminado correctamente.`);
      refetch();
    } catch (err: any) {
      toast.error(err.message || "Error al eliminar usuario.");
    } finally {
      setDeletingUserId(null);
    }
  }

  const usuariosFiltrados = usuarios.filter(
    (u) =>
      u.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.display_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-black text-[#00ff66] font-mono p-3 sm:p-5">
      <div className="container mx-auto max-w-5xl space-y-6">
        
        {/* ENCABEZADO Y TÍTULO */}
        <div className="border-b border-[#00ff66]/30 pb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2 tracking-tight">
              <ShieldAlert className="h-7 w-7 text-[#00ff66] drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]" />
              Mantenimiento Superadmin
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Control total de la base de datos: cambio de contraseñas, purga de usuarios y revisión de seguridad.
            </p>
          </div>

          <Button
            size="sm"
            className="h-10 px-4 font-bold uppercase tracking-wider bg-black border border-[#00ff66]/60 text-[#00ff66] hover:bg-[#00ff66]/20 transition-all shadow-[0_0_12px_rgba(0,255,102,0.15)]"
            onClick={() => refetch()}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${isLoading ? "animate-spin" : ""}`} /> Actualizar
          </Button>
        </div>

        {/* TARJETA 1: CAMBIO DIRECTO DE CLAVES */}
        <Card className="bg-[#060a08] border border-[#00ff66]/40 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
          <CardHeader className="border-b border-[#00ff66]/20 pb-3">
            <CardTitle className="text-base font-bold text-[#00ff66] flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#00ff66]" /> Cambiar Clave de Acceso (Admin / Superadmin / Jugador)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="target-email" className="text-xs uppercase font-bold text-slate-300">
                  Correo del Usuario / Admin
                </Label>
                <Input
                  id="target-email"
                  type="email"
                  placeholder="admin@solutorres.com"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  className="h-11 bg-black border-[#00ff66]/40 text-white font-mono text-sm focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="new-pass" className="text-xs uppercase font-bold text-slate-300">
                  Nueva Contraseña
                </Label>
                <Input
                  id="new-pass"
                  type="text"
                  placeholder="Ej. 87186233 o ClaveSegura#1"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-11 bg-black border-[#00ff66]/40 text-white font-mono text-sm focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66]"
                  required
                />
              </div>

              <Button
                type="submit"
                className="h-11 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-all"
                disabled={updatingPass}
              >
                {updatingPass ? "Actualizando..." : "Cambiar Contraseña"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* TARJETA 2: GESTIÓN Y ELIMINACIÓN DE USUARIOS */}
        <Card className="bg-[#060a08] border border-[#00ff66]/40 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
          <CardHeader className="border-b border-[#00ff66]/20 pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold text-[#00ff66] flex items-center gap-2">
              <Database className="h-5 w-5 text-[#00ff66]" /> Lista de Usuarios Registrados ({usuarios.length})
            </CardTitle>

            <div className="relative w-48 sm:w-64">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar correo o nombre..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 pl-9 bg-black border-[#00ff66]/30 text-xs text-white focus:border-[#00ff66]"
              />
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoading ? (
              <p className="py-8 text-center text-sm text-[#00ff66] animate-pulse">Cargando usuarios de la base de datos...</p>
            ) : usuariosFiltrados.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">No se encontraron usuarios.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#00ff66]/30 text-left text-xs uppercase tracking-wider text-[#00ff66]/80">
                      <th className="py-2.5 px-3">Usuario / Correo</th>
                      <th className="py-2.5 px-3">Rol</th>
                      <th className="py-2.5 px-3 text-right">Saldo (Bs.)</th>
                      <th className="py-2.5 px-3 text-center">Acciones Superadmin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#00ff66]/15">
                    {usuariosFiltrados.map((u) => {
                      const isSuper = u.roles.includes("superadmin");
                      const isAdmin = u.roles.includes("admin");
                      const isBanquero = u.roles.includes("banquero");

                      return (
                        <tr key={u.id} className="hover:bg-[#00ff66]/5 transition-colors font-mono">
                          <td className="py-3 px-3">
                            <div className="font-bold text-white">{u.display_name || "Sin Nombre"}</div>
                            <div className="text-xs text-slate-400">{u.email}</div>
                          </td>
                          <td className="py-3 px-3">
                            {isSuper ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 border border-amber-500/40 bg-amber-950/40 px-2 py-0.5 rounded">
                                <ShieldCheck className="h-3.5 w-3.5" /> SUPERADMIN
                              </span>
                            ) : isAdmin ? (
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#00ff66] border border-[#00ff66]/40 bg-[#00ff66]/10 px-2 py-0.5 rounded">
                                <ShieldAlert className="h-3.5 w-3.5" /> ADMIN
                              </span>
                            ) : isBanquero ? (
                              <span className="text-xs font-bold text-sky-400 border border-sky-500/40 bg-sky-950/40 px-2 py-0.5 rounded">
                                BANQUERO
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-slate-300 border border-slate-700 bg-slate-900 px-2 py-0.5 rounded">
                                JUGADOR
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-[#00ff66]">
                            {Number(u.balance ?? 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-2">
                              {/* Botón rápido para autocompletar cambio de clave */}
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2 text-xs border-[#00ff66]/40 text-[#00ff66] hover:bg-[#00ff66]/20"
                                onClick={() => {
                                  setTargetEmail(u.email || "");
                                  window.scrollTo({ top: 0, behavior: "smooth" });
                                }}
                              >
                                <Lock className="h-3.5 w-3.5 mr-1" /> Clave
                              </Button>

                              {/* Eliminar usuario (Deshabilitado para el propio superadmin) */}
                              {!isSuper && (
                                <Button
                                  size="sm"
                                  className="h-8 px-2 text-xs bg-red-950/60 border border-red-500/50 text-red-400 hover:bg-red-600 hover:text-white"
                                  disabled={deletingUserId === u.id}
                                  onClick={() => handleDeleteUser(u.id, u.email || u.display_name)}
                                >
                                  <UserX className="h-3.5 w-3.5 mr-1" /> Eliminar
                                </Button>
                              )}
                            </div>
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
    </div>
  );
}
