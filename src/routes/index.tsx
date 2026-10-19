/* eslint-disable */
// @ts-nocheck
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
    <div className="min-h-screen bg-black text-white flex flex-col justify-center">
      <main className="mx-auto w-full max-w-xl px-5 py-12">
        <p className="text-[11px] uppercase tracking-[0.25em] text-[#00ff66] font-extrabold">
          Juego hípico de oriente
        </p>
        <h1 className="mt-2 text-5xl sm:text-6xl font-black tracking-tight text-white">
          Tabla Fija
        </h1>
        <p className="mt-4 text-xs sm:text-sm text-zinc-400 leading-relaxed">
          Entra con tu cuenta para ver la pizarra de tu banquero, calcular cuánto paga cada caballo y
          revisar tus tickets. Los banqueros montan sus carreras y llevan su balance.
        </p>

        <div className="mt-7 space-y-3">
          <Link
            to="/auth"
            className="block rounded-xl bg-[#00ff66] px-4 py-3.5 text-center text-sm font-extrabold uppercase tracking-wide text-black hover:bg-[#00e65c] active:scale-[0.98] transition-all shadow-[0_0_20px_rgba(0,255,102,0.25)]"
          >
            Entrar o registrarme
          </Link>
          <Link
            to="/tutorial"
            className="block rounded-xl border border-[#00ff66]/30 bg-[#060a08] px-4 py-3.5 text-center text-sm font-bold text-white hover:bg-zinc-900 hover:border-[#00ff66] active:scale-[0.98] transition-all"
          >
            Ver tutorial guiado
          </Link>
          <p className="text-center text-xs text-zinc-500 pt-1">
            Al registrarte entras como jugador. Pide a tu banquero su código para vincularte.
          </p>
        </div>

        <ul className="mt-10 space-y-4 text-sm">
          <li className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <span className="font-display text-xl font-extrabold text-[#00ff66]">Jugador</span>
            <p className="text-zinc-400 text-xs sm:text-sm mt-1">
              Pizarra en vivo, calculadora de pago y el estado de todos tus tickets.
            </p>
          </li>
          <li className="rounded-2xl border border-[#00ff66]/30 bg-[#060a08] p-5 shadow-[0_0_20px_rgba(0,255,102,0.08)]">
            <span className="font-display text-xl font-extrabold text-[#00ff66]">Banquero</span>
            <p className="text-zinc-400 text-xs sm:text-sm mt-1">
              Carreras, tabla fija, tickets, cierre, quién cruzó la raya y balance.
            </p>
          </li>
        </ul>
      </main>
    </div>
  );
}
