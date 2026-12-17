type FilterOp =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "neq"; column: string; value: unknown }
  | { kind: "gt"; column: string; value: unknown }
  | { kind: "gte"; column: string; value: unknown }
  | { kind: "lt"; column: string; value: unknown }
  | { kind: "lte"; column: string; value: unknown }
  | { kind: "like"; column: string; value: unknown }
  | { kind: "ilike"; column: string; value: unknown }
  | { kind: "in"; column: string; values: unknown[] }
  | { kind: "is"; column: string; value: unknown };

interface OrderBy {
  column: string;
  ascending: boolean;
}

interface DbPayload {
  table: string;
  action: "select" | "insert" | "update" | "delete" | "upsert" | "login";
  select?: string;
  filters?: FilterOp[];
  order?: OrderBy[];
  limit?: number;
  single?: boolean;
  maybeSingle?: boolean;
  values?: Record<string, unknown> | Record<string, unknown>[];
  onConflict?: string;
  email?: string;
  password?: string;
}

export interface NeonUser {
  id: string;
  email: string;
  role?: string;
  display_name?: string | null;
  seudonimo?: string | null;
}

export interface NeonSession {
  user: NeonUser;
}

type AuthCallback = (event: string, session: NeonSession | null) => void;

const SESSION_STORAGE_KEY = "hipowin_neon_session";
const authListeners = new Set<AuthCallback>();

function readStoredSession(): NeonSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as NeonSession;
    return parsed?.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredSession(session: NeonSession | null) {
  if (typeof window === "undefined") return;
  try {
    if (session) {
      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } else {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignorar errores de almacenamiento del navegador
  }
}

function notifyAuth(event: string, session: NeonSession | null) {
  for (const cb of authListeners) {
    cb(event, session);
  }
}

async function callDbApi<T = unknown>(
  payload: DbPayload
): Promise<{ data: T; error: { message: string } | null }> {
  try {
    const res = await fetch("/api/db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || json.error) {
      return {
        data: null as T,
        error: {
          message:
            json?.error?.message ||
            (typeof json?.error === "string" ? json.error : `HTTP ${res.status}`),
        },
      };
    }
    return { data: json.data as T, error: null };
  } catch (err) {
    return {
      data: null as T,
      error: { message: err instanceof Error ? err.message : "Network error" },
    };
  }
}

class NeonQueryBuilder<T = Record<string, unknown>>
  implements PromiseLike<{ data: T; error: { message: string } | null }>
{
  private payload: DbPayload;

  constructor(table: string) {
    this.payload = {
      table,
      action: "select",
      select: "*",
      filters: [],
      order: [],
    };
  }

  select(columns = "*") {
    this.payload.select = columns;
    return this;
  }

  insert(values: Record<string, unknown> | Record<string, unknown>[]) {
    this.payload.action = "insert";
    this.payload.values = values;
    return this;
  }

  update(values: Record<string, unknown>) {
    this.payload.action = "update";
    this.payload.values = values;
    return this;
  }

  upsert(
    values: Record<string, unknown> | Record<string, unknown>[],
    options?: { onConflict?: string }
  ) {
    this.payload.action = "upsert";
    this.payload.values = values;
    if (options?.onConflict) {
      this.payload.onConflict = options.onConflict;
    }
    return this;
  }

  delete() {
    this.payload.action = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "eq", column, value });
    return this;
  }

  neq(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "neq", column, value });
    return this;
  }

  gt(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "gt", column, value });
    return this;
  }

  gte(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "gte", column, value });
    return this;
  }

  lt(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "lt", column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "lte", column, value });
    return this;
  }

  like(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "like", column, value });
    return this;
  }

  ilike(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "ilike", column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.payload.filters?.push({ kind: "in", column, values });
    return this;
  }

  is(column: string, value: unknown) {
    this.payload.filters?.push({ kind: "is", column, value });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.payload.order?.push({
      column,
      ascending: options?.ascending ?? true,
    });
    return this;
  }

  limit(count: number) {
    this.payload.limit = count;
    return this;
  }

  single() {
    this.payload.single = true;
    this.payload.limit = 1;
    return this;
  }

  maybeSingle() {
    this.payload.maybeSingle = true;
    this.payload.limit = 1;
    return this;
  }

  then<
    TResult1 = { data: T; error: { message: string } | null },
    TResult2 = never,
  >(
    onfulfilled?:
      | ((value: { data: T; error: { message: string } | null }) =>
          | TResult1
          | PromiseLike<TResult1>)
      | null,
    onrejected?:
      | ((reason: unknown) => TResult2 | PromiseLike<TResult2>)
      | null
  ): Promise<TResult1 | TResult2> {
    return callDbApi<T>(this.payload).then(onfulfilled, onrejected);
  }
}

export const supabase = {
  from: <T = Record<string, unknown>>(table: string) =>
    new NeonQueryBuilder<T>(table),
  auth: {
    signInWithPassword: async ({
      email,
      password,
    }: {
      email: string;
      password: string;
    }) => {
      const res = await callDbApi<NeonSession | null>({
        table: "users",
        action: "login",
        email,
        password,
      });

      if (res.error || !res.data?.user) {
        return {
          data: { user: null, session: null },
          error: { message: res.error?.message || "Credenciales inválidas" },
        };
      }

      writeStoredSession(res.data);
      notifyAuth("SIGNED_IN", res.data);

      return {
        data: { user: res.data.user, session: res.data },
        error: null,
      };
    },
    resetPasswordForEmail: async () => ({
      data: {},
      error: {
        message: "Recuperación de clave no configurada en este entorno.",
      },
    }),
    onAuthStateChange: (callback: AuthCallback) => {
      authListeners.add(callback);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(callback);
            },
          },
        },
      };
    },
    getSession: async () => {
      const session = readStoredSession();
      return { data: { session }, error: null };
    },
    getUser: async () => {
      const session = readStoredSession();
      return { data: { user: session?.user ?? null }, error: null };
    },
    signOut: async () => {
      writeStoredSession(null);
      notifyAuth("SIGNED_OUT", null);
      return { error: null };
    },
  },
  channel: (_name: string) => ({
    on: () => ({
      subscribe: () => ({
        unsubscribe: () => {},
      }),
    }),
    subscribe: () => ({
      unsubscribe: () => {},
    }),
  }),
  removeChannel: async (_channel: unknown) => "ok",
};

export const neonClient = supabase;
export default supabase;
