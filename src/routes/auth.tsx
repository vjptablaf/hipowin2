import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Acceso Banquero — Tabla Fija" },
      {
        name: "description",
        content: "Entra a tu panel de banquero para montar carreras y registrar tickets.",
      },
      { property: "og:title", content: "Acceso Banquero — Tabla Fija" },
      {
        property: "og:description",
        content: "Entra a tu panel de banquero para montar carreras y registrar tickets.",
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
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        navigate({ to: "/banquero" });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (data.session) navigate({ to: "/banquero" });
        else toast.success("Revisa tu correo para confirmar la cuenta.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo completar el acceso");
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
    navigate({ to: "/banquero" });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10">
      <Link to="/" className="mb-6 text-xs uppercase tracking-widest text-muted-foreground">
        ← Volver a la pizarra
      </Link>
      <h1 className="text-4xl text-primary">Acceso Banquero</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Monta las carreras, fija la tabla y paga a los jugadores.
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
          <Input
            id="password"
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••"
          />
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
