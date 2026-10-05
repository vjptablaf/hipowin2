import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/RoleGate";
import { ResumenView } from "@/components/ResumenView";

export const Route = createFileRoute("/_authenticated/resumen-ban")({
  head: () => ({
    meta: [
      { title: "Resumen del banquero — Tabla Fija" },
      { name: "description", content: "Ventas, depósitos, retiros y saldo de tus jugadores por fecha." },
      { property: "og:title", content: "Resumen del banquero — Tabla Fija" },
      { property: "og:description", content: "Ventas y movimientos de tus jugadores." },
    ],
  }),
  component: () => (
    <RoleGate allow={["banquero"]}>
      <ResumenView mode="banquero" />
    </RoleGate>
  ),
});
