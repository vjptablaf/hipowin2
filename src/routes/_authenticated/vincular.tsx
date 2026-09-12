import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AppNav } from "@/components/AppNav";
import { RoleGate } from "@/components/RoleGate";
import { useSession } from "@/hooks/useSession";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/vincular")({
  head: () => ({
    meta: [
      { title: "Vincular con tu banquero — Tabla Fija" },
      {
        name: "description",
        content: "Escribe el código de invitación de tu banquero para ver su pizarra y tus tickets.",
      },
      { property: "og:title", content: "Vincular con tu banquero — Tabla Fija" },
      {
        property: "og:description",
        content: "Escribe el código de tu banquero para ver su pizarra.",
      },
    ],
  }),
  component: () => (
    <RoleGate allow={["jugador", "admin"]}>
      <VincularPage />
    </RoleGate>
  ),
});

function VincularPage() {
  const { data: session } = useSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase.rpc("link_to_banquero", { _code: code.trim() });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Listo, ya estás con tu banquero");
    await qc.invalidateQueries();
    navigate({ to: "/pizarra" });
  }

  return (
    <main className="mx-auto w-full max-w-xl px-4 pb-20">
      <AppNav title="Mi banquero" />

      <section className="rounded-2xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">
          {session?.profile?.banquero_id
            ? "Ya estás vinculado a un banquero. Si te mudas con otro, escribe su código aquí."
            : "Pídele a tu banquero su código de invitación para ver su pizarra."}
        </p>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="code">Código del banquero</Label>
            <Input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="TF-K7M2"
              className="uppercase"
              required
            />
          </div>
          <Button type="submit" className="w-full" disabled={saving}>
            Vincularme
          </Button>
        </form>
      </section>
    </main>
  );
}
