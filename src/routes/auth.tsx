import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/lib/neonClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Tabla Fija" },
      { name: "description", content: "Inicia sesión o crea tu cuenta en Tabla Fija." },
      { property: "og:title", content: "Entrar — Tabla Fija" },
      { property: "og:description", content: "Accede a tu pizarra, multiplicadores y tickets." },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().email("Correo inválido").max(255),
  password: z.string().min(6, "Mínimo 6 caracteres").max(72),
  name: z.string().trim().max(100).optional(),
  seudonimo: z.string().trim().max(60).optional(),
});

function AuthPage() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = schema.safeParse({
      email: fd.get("email"),
      password: fd.get("password"),
      name: fd.get("name") ?? undefined,
      seudonimo: fd.get("seudonimo") ?? undefined,
    });

    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Datos inválidos");
      return;
    }

    setLoading(true);
    const { email, password, name, seudonimo } = parsed.data;

    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setLoading(false);
      if (error) {
        toast.error(error.message || "Credenciales inválidas");
        return;
      }
      navigate({ to: "/" });
    } else {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: name ?? "",
            seudonimo: seudonimo ?? "",
          },
        },
      });
      setLoading(false);
      if (error) {
        toast.error(error.message || "No se pudo crear la cuenta");
        return;
      }
      toast.success("Cuenta creada. Ya puedes iniciar sesión.");
      setMode("in");
    }
  }

  return (
    <div className="grid-bg flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-2xl border bg-card p-6 glow">
        <Link to="/" className="font-mono text-lg font-semibold">
          TABLA<span className="neon-text">FIJA</span>
        </Link>
        <h1 className="mt-4 text-2xl font-bold">
          {mode === "in" ? "Iniciar sesión" : "Crear cuenta"}
        </h1>

        <form onSubmit={onSubmit} className="mt-5 space-y-4">
          {mode === "up" && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="name">Nombre completo</Label>
                <Input id="name" name="name" required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="seudonimo">Seudónimo</Label>
                <Input id="seudonimo" name="seudonimo" />
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email">Correo</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              required
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Procesando…" : mode === "in" ? "Entrar" : "Registrarme"}
          </Button>
        </form>

        <button
          type="button"
          onClick={() => setMode(mode === "in" ? "up" : "in")}
          className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-primary"
        >
          {mode === "in" ? "¿No tienes cuenta? Regístrate" : "¿Ya tienes cuenta? Inicia sesión"}
        </button>
      </div>
    </div>
  );
}
