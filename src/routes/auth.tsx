import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Tabla Fija" },
      {
        name: "description",
        content: "Entra con tu cuenta para ver la pizarra de tu banquero o manejar tu banca.",
      },
      { property: "og:title", content: "Entrar — Tabla Fija" },
      {
        property: "og:description",
        content: "Entra con tu cuenta para ver la pizarra de tu banquero o manejar tu banca.",
      },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Obtener la URL del backend en Go configurada en Vercel (o fallback en blanco)
  const API_URL = import.meta.env.VITE_API_URL || "";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signin") {
        const response = await fetch(`${API_URL}/api/v1/auth/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || data.error || "Credenciales inválidas");
        }

        // Si tu backend devuelve un token JWT o datos de sesión, guárdalo localmente:
        if (data.token) {
          localStorage.setItem("token", data.token);
        }
        if (data.user) {
          localStorage.setItem("user", JSON.stringify(data.user));
        }

        toast.success("¡Bienvenido!");
        navigate({ to: "/inicio" });
      } else {
        const response = await fetch(`${API_URL}/api/v1/auth/register`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || data.error || "No se pudo registrar la cuenta");
        }

        toast.success("Registro completado con éxito. Ya puedes iniciar sesión.");
        setMode("signin");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo completar el acceso");
    } finally {
      setLoading(false);
    }
  }

  async function onGoogle() {
    toast.info("Autenticación con Google a través de la API en desarrollo");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <Link to="/" className="mb-6 text-xs uppercase tracking-widest text-muted-foreground">
        ← Volver al inicio
      </Link>
      <h1 className="text-4xl text-primary">Entrar</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Jugadores y banqueros entran por aquí. Al registrarte entras como jugador.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4 rounded-xl border bg-card p-5">
        <div className="space-y-1.5">
          <Label htmlFor="email">Correo</Label>
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="banquero@correo.com"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">Clave</Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus:outline-none"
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
        <Button type="submit" className="w-full" disabled={loading}>
          {mode === "signin" ? "Entrar" : "Crear cuenta"}
        </Button>
        <Button type="button" variant="outline" className="w-full" onClick={onGoogle}>
          Continuar con Google
        </Button>
        <button
          type="button"
          className="w-full text-center text-xs text-muted-foreground underline"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? "No tengo cuenta, quiero registrarme" : "Ya tengo cuenta"}
        </button>
      </form>
    </main>
  );
}
