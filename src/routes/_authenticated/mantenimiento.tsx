/* eslint-disable */
// @ts-nocheck
import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { RoleGate } from "@/components/RoleGate";
import { AppNav } from "@/components/AppNav";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  ShieldAlert,
  KeyRound,
  UserX,
  Database,
  RefreshCw,
  Search,
  Lock,
  ShieldCheck,
  Wrench,
  Trash2,
  Download,
  CheckSquare,
  Square,
  DollarSign,
  Sliders,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/mantenimiento")({
  head: () => ({
    meta: [
      { title: "Mantenimiento Superadmin — Tabla Fija" },
      {
        name: "description",
        content: "Mantenimiento global de la base de datos, cambio de claves y gestión de usuarios.",
      },
      { property: "og:title", content: "Mantenimiento Superadmin — Tabla Fija" },
      { property: "og:description", content: "Gestión avanzada de base de datos y usuarios." },
    ],
  }),
  component: () => (
    <RoleGate allow={["superadmin", "admin"]}>
      <MantenimientoPage />
    </RoleGate>
  ),
});

function MantenimientoPage() {
  const qc = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [targetEmail, setTargetEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [updatingPass, setUpdatingPass] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);

  // Estados para selección de usuarios y reseteo de saldo
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [resettingBalance, setResettingBalance] = useState(false);

  // Estados para mantenimiento de tablas seleccionadas
  const [selectedTable, setSelectedTable] = useState("apuestas_win");
  const [loadingTableAction, setLoadingTableAction] = useState(false);
  const [exportingDBF, setExportingDBF] = useState(false);

  // Estados para permisos y accesos por Admin (cascada Admin -> Banqueros -> Jugadores)
  const [selectedAdminId, setSelectedAdminId] = useState("");
  const [loadingAdminConfig, setLoadingAdminConfig] = useState(false);
  const [modWin, setModWin] = useState(false);
  const [modTabla, setModTabla] = useState(false);
  const [modRemate, setModRemate] = useState(false);
  const [modDupleta, setModDupleta] = useState(false);
  const [modApostar, setModApostar] = useState(false);
  const [modDividendos, setModDividendos] = useState(false);
  const [modResultados, setModResultados] = useState(false);
  const [modRetrospectos, setModRetrospectos] = useState(false);
  const [modCargar, setModCargar] = useState(false);
  const [updatingModalidades, setUpdatingModalidades] = useState(false);

  const tablasDisponibles = [
    { id: "remates", label: "Pizarra de Remates (remates)" },
    { id: "det_remate", label: "Detalles de Remates (det_remate)" },
    { id: "dupletas_config", label: "Configuración Dupletas (dupletas_config)" },
    { id: "dupletas_apuestas", label: "Apuestas Dupletas (dupletas_apuestas)" },
    { id: "apuestas_win", label: "Apuestas Hípicas (apuestas_win)" },
    { id: "tickets", label: "Tickets Emitidos (tickets)" },
    { id: "movimientos", label: "Historial de Movimientos (movimientos)" },
    { id: "depositos", label: "Depósitos Solicitados (depositos)" },
    { id: "retiros", label: "Retiros Solicitados (retiros)" },
    { id: "retrospectos", label: "Archivos Retrospectos (retrospectos)" },
    { id: "detprog", label: "Detalles del Programa Hípico (detprog)" },
    { id: "horses", label: "Ejemplares / Caballos (horses)" },
    { id: "programa", label: "Programa de Carreras (programa)" },
    { id: "races", label: "Carreras (races)" },
  ];

  // Consulta de TODOS los usuarios usando la función RPC segura (omite restricciones RLS)
  const { data: usuarios = [], isLoading, refetch } = useQuery({
    queryKey: ["superadmin-users-mantenimiento"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("superadmin_get_all_users");
      if (error) throw error;
      return (data || []) as Array<{
        id: string;
        email: string;
        display_name: string;
        balance: number;
        created_at: string;
        roles: string[];
      }>;
    },
  });

  // Filtrar solo usuarios con rol 'admin'
  const adminsDisponibles = usuarios.filter((u) => u.roles?.includes("admin"));

  function resetCheckboxes() {
    setModWin(false);
    setModTabla(false);
    setModRemate(false);
    setModDupleta(false);
    setModApostar(false);
    setModDividendos(false);
    setModResultados(false);
    setModRetrospectos(false);
    setModCargar(false);
  }

  // Leer valores actuales del Admin seleccionado
  async function cargarConfigAdmin(adminId: string) {
    if (!adminId) return;
    setLoadingAdminConfig(true);
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta, apostar, dividendos, resultados, retrospectos, cargar")
        .eq("id", adminId)
        .maybeSingle();

      if (error) throw error;

      const winVal = Number(data?.win ?? 0) === 1;
      const tablaVal = Number(data?.tabla ?? 0) === 1;
      const remateVal = Number(data?.remate ?? 0) === 1;
      const dupletaVal = Number(data?.dupleta ?? 0) === 1;

      setModWin(winVal);
      setModTabla(tablaVal);
      setModRemate(remateVal);
      setModDupleta(dupletaVal);
      setModApostar(data?.apostar === undefined || data?.apostar === null ? (winVal || tablaVal) : Number(data.apostar) === 1);
      setModDividendos(data?.dividendos === undefined || data?.dividendos === null ? (winVal || tablaVal) : Number(data.dividendos) === 1);
      setModResultados(data?.resultados === undefined || data?.resultados === null ? (winVal || tablaVal || remateVal || dupletaVal) : Number(data.resultados) === 1);
      setModRetrospectos(data?.retrospectos === undefined || data?.retrospectos === null ? (winVal || tablaVal || remateVal || dupletaVal) : Number(data.retrospectos) === 1);
      setModCargar(data?.cargar === undefined || data?.cargar === null ? (winVal || tablaVal || remateVal || dupletaVal) : Number(data.cargar) === 1);
    } catch (err: any) {
      toast.error(err?.message || "No se pudo leer la configuración del Admin.");
      resetCheckboxes();
    } finally {
      setLoadingAdminConfig(false);
    }
  }

  useEffect(() => {
    if (!selectedAdminId) {
      resetCheckboxes();
      return;
    }
    cargarConfigAdmin(selectedAdminId);
  }, [selectedAdminId]);

  // Actualizar modalidades y accesos en cascada: Admin -> Banqueros -> Jugadores
  async function handleUpdateModalidadesAdmin(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAdminId) {
      toast.error("Selecciona un Admin primero.");
      return;
    }

    setUpdatingModalidades(true);
    try {
      const payload = {
        p_admin_id: selectedAdminId,
        p_win: modWin ? 1 : 0,
        p_tabla: modTabla ? 1 : 0,
        p_remate: modRemate ? 1 : 0,
        p_dupleta: modDupleta ? 1 : 0,
        p_apostar: modApostar ? 1 : 0,
        p_dividendos: modDividendos ? 1 : 0,
        p_resultados: modResultados ? 1 : 0,
        p_retrospectos: modRetrospectos ? 1 : 0,
        p_cargar: modCargar ? 1 : 0,
      };

      const { data: resCascade, error: errCascade } = await supabase.rpc(
        "superadmin_set_modalidades_cascade",
        payload
      );

      if (errCascade) throw errCascade;

      await cargarConfigAdmin(selectedAdminId);
      await qc.invalidateQueries({ queryKey: ["superadmin-users-mantenimiento"] });
      refetch();

      const totalActualizados = Number(resCascade?.total_updated ?? 0);
      toast.success(
        `Actualizado (${totalActualizados} perfiles): WIN=${payload.p_win}, TABLA=${payload.p_tabla}, REMATE=${payload.p_remate}, DUPLETA=${payload.p_dupleta}, APOSTAR=${payload.p_apostar}, DIVIDENDOS=${payload.p_dividendos}, RESULTADOS=${payload.p_resultados}, RETROSPECTOS=${payload.p_retrospectos}, CARGAR=${payload.p_cargar}.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Error al actualizar modalidades en cascada.");
    } finally {
      setUpdatingModalidades(false);
    }
  }

  const usuariosFiltrados = usuarios.filter(
    (u) =>
      u.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.display_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const toggleSelectUser = (id: string) => {
    if (selectedUserIds.includes(id)) {
      setSelectedUserIds(selectedUserIds.filter((item) => item !== id));
    } else {
      setSelectedUserIds([...selectedUserIds, id]);
    }
  };

  const toggleSelectAll = () => {
    if (selectedUserIds.length === usuariosFiltrados.length) {
      setSelectedUserIds([]);
    } else {
      setSelectedUserIds(usuariosFiltrados.map((u) => u.id));
    }
  };

  async function handleResetBalanceSelected() {
    if (selectedUserIds.length === 0) {
      toast.error("Selecciona al menos un usuario.");
      return;
    }
    if (
      !confirm(
        `⚠️ ¿Estás seguro de llevar a 0.00 el saldo de los ${selectedUserIds.length} usuarios seleccionados?`
      )
    ) {
      return;
    }

    setResettingBalance(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ balance: 0 })
        .in("id", selectedUserIds);

      if (error) throw error;
      toast.success(`¡Saldos actualizados a 0 para ${selectedUserIds.length} usuarios!`);
      setSelectedUserIds([]);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Error al actualizar saldos.");
    } finally {
      setResettingBalance(false);
    }
  }

  async function handleResetBalanceAll() {
    if (
      !confirm(
        "⚠️ ¡ADVERTENCIA EXTREMA! ¿Estás seguro de colocar el SALDO A 0.00 A TODOS LOS USUARIOS de la plataforma?"
      )
    ) {
      return;
    }

    setResettingBalance(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ balance: 0 })
        .neq("id", "00000000-0000-0000-0000-000000000000");

      if (error) throw error;
      toast.success("¡Todos los saldos de los usuarios fueron reiniciados a 0.00 con éxito!");
      setSelectedUserIds([]);
      refetch();
    } catch (err: any) {
      toast.error(err?.message || "Error al reiniciar todos los saldos.");
    } finally {
      setResettingBalance(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!targetEmail.trim() || !newPassword.trim()) {
      toast.error("Selecciona un usuario e ingresa la nueva contraseña.");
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
      toast.error(err?.message || "Error al actualizar contraseña.");
    } finally {
      setUpdatingPass(false);
    }
  }

  async function handleDeleteUser(userId: string, email: string) {
    if (
      !confirm(
        `⚠️ ¿Estás seguro de ELIMINAR PERMANENTEMENTE al usuario ${email}? Esta acción borra su perfil y acceso.`
      )
    ) {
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
      toast.error(err?.message || "Error al eliminar usuario.");
    } finally {
      setDeletingUserId(null);
    }
  }

  async function handleMaintainTable(actionType: "TRUNCATE" | "VACUUM") {
    const actionLabel = actionType === "TRUNCATE" ? "VACIAR DATOS DE" : "OPTIMIZAR";
    if (
      !confirm(
        `⚠️ ¿Estás seguro de ejecutar '${actionLabel}' en la tabla [${selectedTable}]?`
      )
    ) {
      return;
    }

    setLoadingTableAction(true);
    try {
      const { error } = await supabase.rpc("superadmin_maintain_table", {
        target_table: selectedTable,
        action_type: actionType,
      });

      if (error) throw error;
      toast.success(
        `Acción '${actionType}' ejecutada correctamente en la tabla ${selectedTable}.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Error al realizar mantenimiento en la tabla.");
    } finally {
      setLoadingTableAction(false);
    }
  }

  async function handleExportDBF() {
    setExportingDBF(true);
    try {
      const { data, error } = await supabase.from(selectedTable).select("*");

      if (error) throw error;
      if (!data || data.length === 0) {
        toast.error(`La tabla [${selectedTable}] no contiene registros para exportar.`);
        setExportingDBF(false);
        return;
      }

      const headers = Object.keys(data[0]);
      let csvContent = headers.join(",") + "\r\n";

      data.forEach((row) => {
        const line = headers
          .map((header) => {
            let val = row[header];
            if (val === null || val === undefined) {
              return '""';
            }
            if (typeof val === "object") {
              val = JSON.stringify(val);
            }
            const str = String(val).replace(/"/g, '""');
            return `"${str}"`;
          })
          .join(",");
        csvContent += line + "\r\n";
      });

      const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `${selectedTable}_export.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success(`¡Tabla ${selectedTable} exportada a CSV para FoxPro!`);
    } catch (err: any) {
      toast.error(err?.message || "Error al exportar la tabla.");
    } finally {
      setExportingDBF(false);
    }
  }

  return (
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto w-full max-w-5xl space-y-6 pt-4">
        <AppNav title="Mantenimiento" subtitle="Superadmin" />

        {/* ENCABEZADO */}
        <div className="border-b border-[#00ff66]/30 pb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2 tracking-tight">
              <Wrench className="h-7 w-7 text-[#00ff66] drop-shadow-[0_0_10px_rgba(0,255,102,0.6)]" />
              Mantenimiento de Base de Datos
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Control total del sistema: restablecimiento de claves, exportación a Visual FoxPro, tablas (remates, dupletas) y saldos.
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
              <KeyRound className="h-5 w-5 text-[#00ff66]" /> Cambiar Clave de Acceso (Selecciona el usuario)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="target-email" className="text-xs uppercase font-bold text-slate-300">
                  Seleccionar Usuario
                </Label>
                <select
                  id="target-email"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  className="w-full h-11 bg-black border border-[#00ff66]/40 text-[#00ff66] font-mono text-sm rounded-lg px-3 focus:border-[#00ff66] focus:outline-none"
                  required
                >
                  <option value="" className="bg-zinc-950 text-slate-400">
                    -- Selecciona un usuario --
                  </option>
                  {usuarios.map((u) => (
                    <option key={u.id} value={u.email} className="bg-zinc-950 text-[#00ff66]">
                      {u.display_name ? `${u.display_name} (${u.email})` : u.email}
                    </option>
                  ))}
                </select>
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

        {/* TARJETA: MODALIDADES Y ACCESOS POR ADMIN */}
        <Card className="bg-[#060a08] border border-[#00ff66]/40 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
          <CardHeader className="border-b border-[#00ff66]/20 pb-3">
            <CardTitle className="text-base font-bold text-[#00ff66] flex items-center gap-2">
              <Sliders className="h-5 w-5 text-[#00ff66]" /> Modalidades y Botones por Admin (Cascada a Banqueros y Jugadores)
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <form onSubmit={handleUpdateModalidadesAdmin} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-4 space-y-1.5">
                  <Label htmlFor="select-admin-mod" className="text-xs uppercase font-bold text-slate-300">
                    Seleccionar Admin {loadingAdminConfig ? "(Cargando...)" : ""}
                  </Label>
                  <select
                    id="select-admin-mod"
                    value={selectedAdminId}
                    onChange={(e) => setSelectedAdminId(e.target.value)}
                    className="w-full h-11 bg-black border border-[#00ff66]/40 text-[#00ff66] font-mono text-sm rounded-lg px-3 focus:border-[#00ff66] focus:outline-none"
                    required
                  >
                    <option value="" className="bg-zinc-950 text-slate-400">
                      -- Selecciona un Admin ({adminsDisponibles.length}) --
                    </option>
                    {adminsDisponibles.map((a) => (
                      <option key={a.id} value={a.id} className="bg-zinc-950 text-[#00ff66]">
                        {a.display_name ? `${a.display_name} (${a.email})` : a.email}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-black/70 border border-[#00ff66]/30 rounded-lg p-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modWin}
                      onChange={(e) => setModWin(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>WIN / CARRERAS ({modWin ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modTabla}
                      onChange={(e) => setModTabla(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>TABLA ({modTabla ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modRemate}
                      onChange={(e) => setModRemate(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>REMATE ({modRemate ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modDupleta}
                      onChange={(e) => setModDupleta(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>DUPLETA ({modDupleta ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modApostar}
                      onChange={(e) => setModApostar(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>APOSTAS ({modApostar ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modDividendos}
                      onChange={(e) => setModDividendos(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>DIVIDENDOS ({modDividendos ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modResultados}
                      onChange={(e) => setModResultados(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>RESULTADOS ({modResultados ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modRetrospectos}
                      onChange={(e) => setModRetrospectos(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>RETROSPECTOS ({modRetrospectos ? "1" : "0"})</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-white select-none">
                    <input
                      type="checkbox"
                      disabled={!selectedAdminId || loadingAdminConfig}
                      checked={modCargar}
                      onChange={(e) => setModCargar(e.target.checked)}
                      className="h-4 w-4 accent-[#00ff66] rounded cursor-pointer"
                    />
                    <span>CARGAR ({modCargar ? "1" : "0"})</span>
                  </label>
                </div>

                <div className="md:col-span-3">
                  <Button
                    type="submit"
                    className="w-full h-11 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase text-xs tracking-wider shadow-[0_0_15px_rgba(0,255,102,0.3)] transition-all"
                    disabled={updatingModalidades || loadingAdminConfig || !selectedAdminId}
                  >
                    {updatingModalidades ? "Aplicando..." : "Aplicar en Cascada"}
                  </Button>
                </div>
              </div>

              <p className="text-[11px] text-slate-400">
                * Al aplicar, se actualizan <code className="text-[#00ff66]">win</code> (Carreras), <code className="text-[#00ff66]">tabla</code>, <code className="text-[#00ff66]">remate</code>, <code className="text-[#00ff66]">dupleta</code>, <code className="text-[#00ff66]">apostar</code>, <code className="text-[#00ff66]">dividendos</code>, <code className="text-[#00ff66]">resultados</code>, <code className="text-[#00ff66]">retrospectos</code> y <code className="text-[#00ff66]">cargar</code> en <code className="text-[#00ff66]">profiles</code> para el Admin, sus banqueros (<code className="text-[#00ff66]">admin_id</code>) y sus jugadores (<code className="text-[#00ff66]">banquero_id</code>).
              </p>
            </form>
          </CardContent>
        </Card>

        {/* TARJETA 2: SELECCIÓN, MANTENIMIENTO Y EXPORTACIÓN */}
        <Card className="bg-[#060a08] border border-[#00ff66]/40 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
          <CardHeader className="border-b border-[#00ff66]/20 pb-3">
            <CardTitle className="text-base font-bold text-[#00ff66] flex items-center gap-2">
              <Database className="h-5 w-5 text-[#00ff66]" /> Seleccionar Tabla de BD para Mantenimiento / Exportación VFP
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-4 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs uppercase font-bold text-slate-300">
                Selecciona la Tabla a intervenir o exportar:
              </Label>
              <select
                value={selectedTable}
                onChange={(e) => setSelectedTable(e.target.value)}
                className="w-full h-11 bg-black border border-[#00ff66]/40 text-[#00ff66] font-mono text-sm rounded-lg px-3 focus:border-[#00ff66] focus:outline-none"
              >
                {tablasDisponibles.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <Button
                type="button"
                className="h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-black uppercase text-xs tracking-wider shadow-[0_0_12px_rgba(16,185,129,0.3)]"
                disabled={exportingDBF}
                onClick={handleExportDBF}
              >
                <Download className="h-4 w-4 mr-2" /> {exportingDBF ? "Exportando..." : "Exportar a CSV / VFP"}
              </Button>

              <Button
                type="button"
                className="h-11 bg-red-950 border border-red-500 text-red-400 hover:bg-red-600 hover:text-white font-bold uppercase text-xs tracking-wider"
                disabled={loadingTableAction}
                onClick={() => handleMaintainTable("TRUNCATE")}
              >
                <Trash2 className="h-4 w-4 mr-2" /> Vaciar Tabla
              </Button>

              <Button
                type="button"
                className="h-11 bg-black border border-[#00ff66] text-[#00ff66] hover:bg-[#00ff66]/20 font-bold uppercase text-xs tracking-wider"
                disabled={loadingTableAction}
                onClick={() => handleMaintainTable("VACUUM")}
              >
                <RefreshCw className="h-4 w-4 mr-2" /> Optimizar (Vacuum)
              </Button>
            </div>

            <div className="rounded-lg border border-[#00ff66]/30 bg-black/60 p-3 text-xs text-slate-300 space-y-1">
              <span className="text-[#00ff66] font-bold block">💡 ¿Cómo abrir el archivo descargado en Visual FoxPro?</span>
              <p className="font-mono text-[11px] text-slate-400">
                1. Abre la ventana de comandos en Visual FoxPro y abre la tabla destino vacía:
              </p>
              <code className="block bg-black p-1.5 rounded border border-[#00ff66]/20 text-[#00ff66] font-mono text-[11px]">
                USE tu_tabla.dbf EXCLUSIVE
              </code>
              <p className="font-mono text-[11px] text-slate-400">
                2. Importa la data desde el archivo CSV descargado:
              </p>
              <code className="block bg-black p-1.5 rounded border border-[#00ff66]/20 text-[#00ff66] font-mono text-[11px]">
                APPEND FROM "{selectedTable}_export.csv" TYPE CSV
              </code>
            </div>
          </CardContent>
        </Card>

        {/* TARJETA 3: GESTIÓN DE SALDOS Y USUARIOS */}
        <Card className="bg-[#060a08] border border-[#00ff66]/40 shadow-[0_0_20px_rgba(0,255,102,0.08)] rounded-xl">
          <CardHeader className="border-b border-[#00ff66]/20 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="text-base font-bold text-[#00ff66] flex items-center gap-2">
              <Database className="h-5 w-5 text-[#00ff66]" /> Usuarios y Saldos ({usuarios.length})
            </CardTitle>

            <div className="flex items-center gap-2 flex-wrap">
              <Button
                size="sm"
                className="h-9 bg-amber-600 hover:bg-amber-500 text-black font-black uppercase text-xs"
                disabled={resettingBalance || selectedUserIds.length === 0}
                onClick={handleResetBalanceSelected}
              >
                <DollarSign className="h-3.5 w-3.5 mr-1" /> Saldo 0 ({selectedUserIds.length} Sel.)
              </Button>

              <Button
                size="sm"
                className="h-9 bg-red-700 hover:bg-red-600 text-white font-black uppercase text-xs"
                disabled={resettingBalance}
                onClick={handleResetBalanceAll}
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Saldo 0 (TODOS)
              </Button>

              <div className="relative w-44 sm:w-56">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Buscar usuario..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-9 bg-black border-[#00ff66]/30 text-xs text-white focus:border-[#00ff66]"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoading ? (
              <p className="py-8 text-center text-sm text-[#00ff66] animate-pulse">
                Cargando usuarios de la base de datos...
              </p>
            ) : usuariosFiltrados.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">No se encontraron usuarios.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#00ff66]/30 text-left text-xs uppercase tracking-wider text-[#00ff66]/80">
                      <th className="py-2.5 px-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={toggleSelectAll}
                          className="text-[#00ff66] hover:text-white"
                        >
                          {selectedUserIds.length === usuariosFiltrados.length &&
                          usuariosFiltrados.length > 0 ? (
                            <CheckSquare className="h-4 w-4" />
                          ) : (
                            <Square className="h-4 w-4" />
                          )}
                        </button>
                      </th>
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
                      const isSelected = selectedUserIds.includes(u.id);

                      return (
                        <tr key={u.id} className="hover:bg-[#00ff66]/5 transition-colors font-mono">
                          <td className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => toggleSelectUser(u.id)}
                              className="text-[#00ff66] hover:text-white"
                            >
                              {isSelected ? (
                                <CheckSquare className="h-4 w-4 text-[#00ff66]" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-500" />
                              )}
                            </button>
                          </td>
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
    </main>
  );
}
