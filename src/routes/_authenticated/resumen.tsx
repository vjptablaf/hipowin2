import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/RoleGate";
import { ResumenView } from "@/components/ResumenView";

export const Route = createFileRoute("/_authenticated/resumen")({
  head: () => ({
    meta: [
      { title: "Resumen del administrador — Tabla Fija" },
      { name: "description", content: "Ventas, premios y balance de tus banqueros por fecha." },
      { property: "og:title", content: "Resumen del administrador — Tabla Fija" },
      { property: "og:description", content: "Ventas, premios y balance de tus banqueros." },
    ],
  }),
  component: () => (
    <RoleGate allow={["admin"]}>
      <ResumenView mode="admin" />
    </RoleGate>
  ),
});
