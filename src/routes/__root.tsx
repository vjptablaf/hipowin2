import { useEffect, type ReactNode } from "react";
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
  useRouter,
} from "@tanstack/react-router";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/neonClient";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Hipowin2" },
    ],
  }),
  component: RootComponent,
  errorComponent: ({ error, reset }) => (
    <RootDocument>
      <div style={{ padding: "2rem", textAlign: "center" }}>
        <h1>ESTA PÁGINA NO CARGÓ</h1>
        <p>{error instanceof Error ? error.message : "Error inesperado"}</p>
        <button type="button" onClick={reset}>
          Intentar de nuevo
        </button>
      </div>
    </RootDocument>
  ),
});

function AuthSync({ queryClient }: { queryClient: QueryClient }) {
  const router = useRouter();

  useEffect(() => {
    const authClient = supabase?.auth;
    if (!authClient?.onAuthStateChange) return;

    const { data } = authClient.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") {
        return;
      }
      router.invalidate();
      if (event !== "SIGNED_OUT") {
        queryClient.invalidateQueries();
      }
    });

    return () => {
      data?.subscription?.unsubscribe?.();
    };
  }, [router, queryClient]);

  return null;
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <AuthSync queryClient={queryClient} />
      <RootDocument>
        <Outlet />
      </RootDocument>
    </QueryClientProvider>
  );
}
