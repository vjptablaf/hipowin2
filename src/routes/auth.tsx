/* eslint-disable */
// @ts-nocheck
import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/lib/neonClient";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Tabla Fija" },
      {
        name: "description",
        content: "Entra con tu cuenta para ver la Tabla Fija de tu banquero o manejar tu banca.",
      },
      { property: "og:title", content: "Entrar — Tabla Fija" },
      {
        property: "og:description",
        content: "Entra con tu cuenta para ver la Tabla Fija de tu banquero o manejar tu banca.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [displayName, setDisplayName] = useState("");
  const [seudonimo, setSeudonimo] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Leer y guardar win, tabla, remate, dupleta de profiles para el usuario logueado
  async function sincronizarModalidadesPerfil(userId: string) {
    try {
      const { data: modProfile } = await supabase
        .from("profiles")
        .select("win, tabla, remate, dupleta")
        .eq("id", userId)
        .maybeSingle();

      const modalidades = {
        userId,
        win: Number(modProfile?.win ?? 0),
        tabla: Number(modProfile?.tabla ?? 0),
        remate: Number(modProfile?.remate ?? 0),
        dupleta: Number(modProfile?.dupleta ?? 0),
      };

      sessionStorage.setItem("hipico_active_modalidades", JSON.stringify(modalidades));
      localStorage.setItem("hipico_active_modalidades", JSON.stringify(modalidades));
    } catch (e) {
      console.warn("Aviso al sincronizar modalidades del perfil:", e);
    }
  }

  // Vincular automáticamente si el perfil recién creado no tiene banquero asignado
  async function asegurarBanqueroAsignado(userId: string) {
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("banquero_id")
        .eq("id", userId)
        .maybeSingle();

      if (profile && !profile.banquero_id) {
        const { data: banqueros } = await supabase
          .from("user_roles")
          .select("user_id")
          .eq("role", "banquero")
          .limit(1);

        if (banqueros && banqueros.length > 0) {
          await supabase
            .from("profiles")
            .update({ banquero_id: banqueros[0].user_id })
            .eq("id", userId);
        }
      }
    } catch (e) {
      console.warn("Aviso al verificar asignación automática de banquero:", e);
    }
  }

  // Redirección basada en la tabla user_roles
  async function handleRoleRedirect(userId: string) {
    try {
      await sincronizarModalidadesPerfil(userId);
      await asegurarBanqueroAsignado(userId);

      const { data: userRoles, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId);

      if (error) throw error;

      const roles = (userRoles ?? []).map((r) => r.role);

      if (roles.includes("superadmin") || roles.includes("admin")) {
        navigate({ to: "/admin-reclamos" as any });
      } else if (roles.includes("banquero")) {
        navigate({ to: "/banquero" as any });
      } else {
        navigate({ to: "/apuestas-hipicas" as any });
      }
    } catch (err) {
      console.error("Error al determinar rol:", err);
      navigate({ to: "/apuestas-hipicas" as any });
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (data.user) {
          await handleRoleRedirect(data.user.id);
        } else {
          navigate({ to: "/apuestas-hipicas" as any });
        }
      } else if (mode === "signup") {
        if (password !== confirmPassword) {
          throw new Error("Las claves no coinciden.");
        }

        const res = await fetch("/api/db", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "register",
            table: "users",
            email: email.trim().toLowerCase(),
            password,
            display_name: displayName.trim() || email.trim().split("@")[0],
            seudonimo: seudonimo.trim() || displayName.trim() || email.trim().split("@")[0],
          }),
        });

        const json = await res.json();
        if (!res.ok || json.error) {
          throw new Error(json?.error?.message || "No se pudo crear la cuenta.");
        }

        toast.success("Cuenta creada correctamente.");
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (data.user) {
          await handleRoleRedirect(data.user.id);
        } else {
          navigate({ to: "/apuestas-hipicas" as any });
        }
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth`,
        });
        if (error) throw error;
        toast.success("Se ha enviado un enlace de recuperación a tu correo.");
        setMode("signin");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo completar la operación");
    } finally {
      setLoading(false);
    }
  }

  async function onGoogle() {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) {
      toast.error("No se pudo entrar con Google");
      return;
    }
    if (result.redirected) return;

    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await handleRoleRedirect(user.id);
    } else {
      navigate({ to: "/apuestas-hipicas" as any });
    }
  }

  return (
    <div className="min-h-screen bg-black text-white flex flex-col justify-center px-4 sm:px-5 py-10 font-mono">
      <main className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="inline-block mb-6 text-xs uppercase tracking-widest text-zinc-400 hover:text-[#00ff66] transition-colors"
        >
          ← Volver al inicio
        </Link>

        <h1 className="text-3xl sm:text-4xl font-black text-white">
          {mode === "forgot"
            ? "Recuperar clave"
            : mode === "signup"
            ? "Crear cuenta"
            : "Entrar"}
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-zinc-400">
          {mode === "forgot"
            ? "Ingresa tu correo para enviarte las instrucciones."
            : mode === "signup"
            ? "Registra tu cuenta para acceder a la pizarra y jugar."
            : ""}
        </p>

        <form
          onSubmit={onSubmit}
          className="mt-6 space-y-4 rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 sm:p-6 shadow-[0_0_25px_rgba(0,255,102,0.08)]"
        >
          {mode === "signup" && (
            <>
              <div className="space-y-1.5">
                <Label
                  htmlFor="displayName"
                  className="text-xs font-bold text-[#00ff66] uppercase tracking-wider block"
                >
                  Nombre
                </Label>
                <Input
                  id="displayName"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Tu nombre"
                  className="h-12 bg-black border-[#00ff66]/40 text-white placeholder:text-zinc-600 focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="seudonimo"
                  className="text-xs font-bold text-[#00ff66] uppercase tracking-wider block"
                >
                  Seudónimo
                </Label>
                <Input
                  id="seudonimo"
                  type="text"
                  value={seudonimo}
                  onChange={(e) => setSeudonimo(e.target.value)}
                  placeholder="Ej: ElRelampago"
                  className="h-12 bg-black border-[#00ff66]/40 text-white placeholder:text-zinc-600 focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl text-sm"
                />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-xs font-bold text-[#00ff66] uppercase tracking-wider block">
              Correo
            </Label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="banquero@correo.com"
              className="h-12 bg-black border-[#00ff66]/40 text-white placeholder:text-zinc-600 focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl text-sm"
            />
          </div>

          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-bold text-[#00ff66] uppercase tracking-wider block">
                  Clave
                </Label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={() => setMode("forgot")}
                    className="text-xs text-zinc-400 underline hover:text-[#00ff66] transition-colors"
                  >
                    ¿Olvidaste tu clave?
                  </button>
                )}
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="h-12 bg-black border-[#00ff66]/40 text-white placeholder:text-zinc-600 focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl pr-10 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white focus:outline-none"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label
                htmlFor="confirmPassword"
                className="text-xs font-bold text-[#00ff66] uppercase tracking-wider block"
              >
                Confirmar clave
              </Label>
              <Input
                id="confirmPassword"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••"
                className="h-12 bg-black border-[#00ff66]/40 text-white placeholder:text-zinc-600 focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] rounded-xl text-sm"
              />
            </div>
          )}

          <Button
            type="submit"
            className="w-full h-12 mt-2 bg-[#00ff66] text-black font-black text-sm uppercase tracking-wider hover:bg-[#00e65c] active:scale-[0.98] transition-all rounded-xl shadow-[0_0_20px_rgba(0,255,102,0.35)]"
            disabled={loading}
          >
            {mode === "signin"
              ? "Entrar"
              : mode === "signup"
              ? "Crear cuenta"
              : "Enviar correo de recuperación"}
          </Button>

          {mode === "signin" && (
            <Button
              type="button"
              variant="outline"
              className="w-full h-12 border-[#00ff66]/40 bg-black/40 text-zinc-200 hover:bg-[#00ff66]/10 hover:text-[#00ff66] hover:border-[#00ff66] active:scale-[0.98] transition-all rounded-xl font-bold uppercase text-xs tracking-wider"
              onClick={onGoogle}
            >
              Continuar con Google
            </Button>
          )}

          {mode === "signin" && (
            <div className="text-center pt-2">
              <button
                type="button"
                className="text-xs text-zinc-400 underline hover:text-[#00ff66] transition-colors"
                onClick={() => setMode("signup")}
              >
                ¿No tienes cuenta? Crear cuenta
              </button>
            </div>
          )}

          {mode === "signup" && (
            <div className="text-center pt-2">
              <button
                type="button"
                className="text-xs text-zinc-400 underline hover:text-[#00ff66] transition-colors"
                onClick={() => setMode("signin")}
              >
                ¿Ya tienes cuenta? Entrar
              </button>
            </div>
          )}

          {mode === "forgot" && (
            <div className="text-center pt-2">
              <button
                type="button"
                className="text-xs text-zinc-400 underline hover:text-[#00ff66] transition-colors"
                onClick={() => setMode("signin")}
              >
                Volver al inicio de sesión
              </button>
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
