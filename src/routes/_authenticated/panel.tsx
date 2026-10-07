// @ts-nocheck
import { createFileRoute, Link } from "@tanstack/react-router";
import { AppNav } from "@/components/AppNav";
import { Button } from "@/components/ui/button";
import { Calendar, Settings, DollarSign, ShieldAlert, Award, LogOut } from "lucide-react";

export const Route = createFileRoute("/_authenticated/panel")({
  head: () => ({
    meta: [
      { title: "Panel Superadmin — Hípico Pro" },
      { name: "description", content: "Panel de control administrativo." },
    ],
  }),
  component: PanelPage,
});

function PanelPage() {
  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20 bg-black text-white min-h-screen">
      <AppNav title="Panel de Control" />

      <div className="my-6 text-center">
        <h1 className="font-display text-3xl font-extrabold text-primary tracking-wider drop-shadow-[0_0_10px_rgba(34,197,94,0.4)]">
          SUPERADMIN PANEL
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Control general de operaciones hípicas y taquilla
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3.5 mt-6">
        <Button
          variant="outline"
          size="lg"
          className="h-14 justify-start gap-4 bg-zinc-950 border-primary/40 text-primary hover:bg-primary/20 hover:text-primary font-bold text-base shadow-[0_0_15px_rgba(0,0,0,0.8)]"
          asChild
        >
          <Link to="/cargar-programa">
            <Calendar className="h-6 w-6 text-primary animate-pulse" />
            <span>Cargar Carreras</span>
          </Link>
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="h-14 justify-start gap-4 bg-zinc-950 border-primary/40 text-primary hover:bg-primary/20 hover:text-primary font-bold text-base"
          asChild
        >
          <Link to="/dividendos">
            <DollarSign className="h-6 w-6 text-primary" />
            <span>Configurar Dividendos</span>
          </Link>
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="h-14 justify-start gap-4 bg-zinc-950 border-primary/40 text-primary hover:bg-primary/20 hover:text-primary font-bold text-base"
          asChild
        >
          <Link to="/apuestas-hipicas">
            <Award className="h-6 w-6 text-primary" />
            <span>Apostar</span>
          </Link>
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="h-14 justify-start gap-4 bg-zinc-950 border-destructive/40 text-destructive hover:bg-destructive/20 hover:text-destructive font-bold text-base"
          asChild
        >
          <Link to="/retirados">
            <ShieldAlert className="h-6 w-6 text-destructive" />
            <span>Retirados</span>
          </Link>
        </Button>

        <Button
          variant="outline"
          size="lg"
          className="h-14 justify-start gap-4 bg-zinc-950 border-primary/40 text-primary hover:bg-primary/20 hover:text-primary font-bold text-base"
          asChild
        >
          <Link to="/resultados">
            <Award className="h-6 w-6 text-primary" />
            <span>Resultados</span>
          </Link>
        </Button>

        <div className="pt-4 border-t border-zinc-800 mt-2">
          <Button
            variant="destructive"
            size="lg"
            className="h-14 w-full justify-center gap-2 font-bold text-base shadow-lg"
            asChild
          >
            <Link to="/">
              <LogOut className="h-5 w-5" />
              <span>Salir</span>
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
