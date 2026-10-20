// @ts-nocheck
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
import { Link2 } from "lucide-react";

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
    <main className="min-h-screen bg-black text-[#00ff66] font-mono px-3 sm:px-5 pb-20">
      <div className="mx-auto w-full max-w-xl space-y-5 pt-4">
        <AppNav title="Mi banquero" />

        <section className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
          <h2 className="text-lg font-bold text-white flex items-center gap-2 mb-2">
            <Link2 className="h-5 w-5 text-[#00ff66]" /> Vincular cuenta
          </h2>
          <p className="text-xs text-slate-400">
            {session?.profile?.banquero_id
              ? "Ya estás vinculado a un banquero. Si te mudas con otro, escribe su código aquí."
              : "Pídele a tu banquero su código de invitación para ver su pizarra."}
          </p>

          <form onSubmit={submit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="code" className="text-xs uppercase font-bold tracking-wider text-[#00ff66]">
                Código del banquero
              </Label>
              <Input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="TF-K7M2"
                className="h-11 uppercase bg-black border-[#00ff66]/50 text-white font-mono text-center tracking-widest text-lg focus:border-[#00ff66] focus:ring-1 focus:ring-[#00ff66] shadow-[0_0_10px_rgba(0,255,102,0.05)]"
                required
              />
            </div>
            
            <Button
              type="submit"
              className="w-full h-12 bg-[#00ff66] hover:bg-[#00e65c] text-black font-black uppercase tracking-wider shadow-[0_0_20px_rgba(0,255,102,0.35)] transition-all disabled:opacity-40"
              disabled={saving}
            >
              {saving ? "Vinculando..." : "Vincularme"}
            </Button>
          </form>
        </section>
      </div>
    </main>
  );
}
