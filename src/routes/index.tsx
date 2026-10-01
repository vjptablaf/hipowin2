import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Tabla Fija — Juego hípico de oriente" },
      {
        name: "description",
        content:
          "Tabla fija venezolana: cada banquero monta sus carreras y sus jugadores ven la pizarra, los multiplicadores y sus tickets.",
      },
      { property: "og:title", content: "Tabla Fija — Juego hípico de oriente" },
      {
        property: "og:description",
        content: "Pizarra, multiplicadores fijos y tickets, cada jugador con su banquero.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-5 py-12">
      <p className="text-[11px] uppercase tracking-[0.25em] text-primary">Juego hípico de oriente</p>
      <h1 className="mt-1 text-6xl leading-none">Tabla Fija</h1>
      <p className="mt-4 text-sm text-muted-foreground">
        Entra con tu cuenta para ver la pizarra de tu banquero, calcular cuánto paga cada caballo y
        revisar tus tickets. Los banqueros montan sus carreras y llevan su balance.
      </p>

      <div className="mt-7 space-y-3">
        <Link
          to="/auth"
          className="block rounded-md bg-primary px-4 py-3 text-center text-sm font-semibold uppercase tracking-wide text-primary-foreground"
        >
          Entrar o registrarme
        </Link>
        <Link to="/tutorial" className="block rounded-md border border-border px-4 py-3 text-center text-sm font-semibold text-foreground">Ver tutorial guiado</Link>
        <p className="text-center text-xs text-muted-foreground">
          Al registrarte entras como jugador. Pide a tu banquero su código para vincularte.
        </p>
      </div>

      <ul className="mt-10 space-y-3 text-sm">
        <li className="rounded-xl border bg-card p-4">
          <span className="font-display text-xl text-primary">Jugador</span>
          <p className="text-muted-foreground">
            Pizarra en vivo, calculadora de pago y el estado de todos tus tickets.
          </p>
        </li>
        <li className="rounded-xl border bg-card p-4">
          <span className="font-display text-xl text-primary">Banquero</span>
          <p className="text-muted-foreground">
            Carreras, tabla fija, tickets, cierre, quién cruzó la raya y balance.
          </p>
        </li>
      </ul>
    </main>
  );
}
