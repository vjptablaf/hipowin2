import { createFileRoute } from "@tanstack/react-router";
import { neon, Pool } from "@neondatabase/serverless";
import { createHmac, timingSafeEqual } from "node:crypto";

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

interface DbRequestBody {
  table?: string;
  action?:
    | "select"
    | "insert"
    | "update"
    | "delete"
    | "upsert"
    | "login"
    | "register";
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
  display_name?: string;
  seudonimo?: string;
}

const IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function quoteIdent(name: string): string {
  if (!IDENTIFIER_REGEX.test(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return `"${name}"`;
}

function parseSelectColumns(selectStr?: string): string {
  if (!selectStr || selectStr.trim() === "*") return "*";
  const parts = selectStr
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return "*";
  return parts
    .map((part) => {
      if (part === "*") return "*";
      const aliasMatch = part.match(
        /^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)$/
      );
      if (aliasMatch) {
        return `${quoteIdent(aliasMatch[2])} AS ${quoteIdent(aliasMatch[1])}`;
      }
      return quoteIdent(part);
    })
    .join(", ");
}

function buildWhereClause(filters: FilterOp[] = [], params: unknown[]): string {
  if (!Array.isArray(filters) || filters.length === 0) return "";
  const clauses: string[] = [];

  for (const f of filters) {
    const col = quoteIdent(f.column);
    switch (f.kind) {
      case "eq":
        params.push(f.value);
        clauses.push(`${col} = $${params.length}`);
        break;
      case "neq":
        params.push(f.value);
        clauses.push(`${col} <> $${params.length}`);
        break;
      case "gt":
        params.push(f.value);
        clauses.push(`${col} > $${params.length}`);
        break;
      case "gte":
        params.push(f.value);
        clauses.push(`${col} >= $${params.length}`);
        break;
      case "lt":
        params.push(f.value);
        clauses.push(`${col} < $${params.length}`);
        break;
      case "lte":
        params.push(f.value);
        clauses.push(`${col} <= $${params.length}`);
        break;
      case "like":
        params.push(f.value);
        clauses.push(`${col} LIKE $${params.length}`);
        break;
      case "ilike":
        params.push(f.value);
        clauses.push(`${col} ILIKE $${params.length}`);
        break;
      case "is":
        if (f.value === null) {
          clauses.push(`${col} IS NULL`);
        } else if (typeof f.value === "boolean") {
          clauses.push(`${col} IS ${f.value ? "TRUE" : "FALSE"}`);
        } else {
          params.push(f.value);
          clauses.push(`${col} IS $${params.length}`);
        }
        break;
      case "in": {
        const vals = Array.isArray(f.values) ? f.values : [];
        if (vals.length === 0) {
          clauses.push("FALSE");
        } else {
          const placeholders = vals.map((v) => {
            params.push(v);
            return `$${params.length}`;
          });
          clauses.push(`${col} IN (${placeholders.join(", ")})`);
        }
        break;
      }
    }
  }

  return clauses.length > 0 ? ` WHERE ${clauses.join(" AND ")}` : "";
}

function buildOrderClause(order: OrderBy[] = []): string {
  if (!Array.isArray(order) || order.length === 0) return "";
  const parts = order.map(
    (o) => `${quoteIdent(o.column)} ${o.ascending ? "ASC" : "DESC"}`
  );
  return ` ORDER BY ${parts.join(", ")}`;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ===== Sesión firmada =====
// Al iniciar sesión el servidor entrega un token firmado con el ID del usuario.
// En cada petición se verifica y ese ID se pasa a la base como auth.uid(),
// para que las reglas de la base (admin / superadmin) reconozcan al usuario.
const SESSION_DAYS = 7;

function sessionKey(): string {
  return process.env["SESSION_SECRET"] || process.env["DATABASE_URL"] || "";
}

function signSession(userId: string): string {
  const exp = Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify({ sub: userId, exp })).toString("base64url");
  const sig = createHmac("sha256", sessionKey()).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifySession(token: string | null): string | null {
  if (!token || !sessionKey()) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", sessionKey()).update(body).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as { sub?: string; exp?: number };
    if (!data.sub || !data.exp || data.exp < Date.now()) return null;
    return /^[0-9a-f-]{36}$/i.test(data.sub) ? data.sub : null;
  } catch {
    return null;
  }
}

async function runOn(
  url: string,
  sql: string,
  params: unknown[],
  userId: string | null,
  extraSettings: Record<string, string> = {}
): Promise<Record<string, unknown>[]> {
  const sqlClient = neon(url);
  const settings: Record<string, string> = { ...extraSettings };
  if (userId) settings["request.jwt.claim.sub"] = userId;
  const keys = Object.keys(settings);
  if (keys.length === 0) {
    const rows = (await sqlClient(sql, params)) as Record<string, unknown>[];
    return Array.isArray(rows) ? rows : [];
  }
  const setters = keys.map((k) =>
    sqlClient(`SELECT set_config($1, $2, true)`, [k, settings[k]])
  );
  const results = (await sqlClient.transaction([...setters, sqlClient(sql, params)])) as unknown[];
  const rows = results[results.length - 1] as Record<string, unknown>[];
  return Array.isArray(rows) ? rows : [];
}

async function runQuery(
  sql: string,
  params: unknown[] = [],
  userId: string | null = null
): Promise<{ rows: Record<string, unknown>[] }> {
  return { rows: await runOn(process.env.DATABASE_URL!, sql, params, userId) };
}

// ===== Espejo: copia las escrituras de la carga de programa en otras bases =====
// En Vercel, DATABASE_URL_ESPEJO puede tener una o varias cadenas de conexión,
// separadas por coma, espacio o salto de línea. También se aceptan variables
// adicionales DATABASE_URL_ESPEJO_1, DATABASE_URL_ESPEJO_2, ... (opcional).
function mirrorUrls(): string[] {
  const raw: string[] = [];
  for (const [k, v] of Object.entries(process.env)) {
    if (!v) continue;
    if (k === "DATABASE_URL_ESPEJO" || /^DATABASE_URL_ESPEJO_\d+$/.test(k)) raw.push(v);
  }
  const list = raw
    .flatMap((v) => v.split(/[\s,;]+/))
    .map((u) => u.trim())
    .filter((u) => /^postgres(ql)?:\/\//.test(u));
  const primary = process.env.DATABASE_URL ?? "";
  return Array.from(new Set(list)).filter((u) => u !== primary);
}

function mirrorName(url: string): string {
  try {
    return new URL(url).hostname.split(".")[0] ?? "espejo";
  } catch {
    return "espejo";
  }
}
// Clave primaria de cada tabla que se copia.
const MIRROR_TABLES: Record<string, string[]> = {
  programa: ["idprog", "idhip", "carrera"],
  detprog: ["id"],
  races: ["id"],
  horses: ["id"],
  remates: ["id"],
};
// Columnas con secuencia (serial) que hay que mantener al día en la base espejo.
const MIRROR_SERIALS: Record<string, string> = { programa: "idprog", detprog: "id" };

async function runMirror(
  mirrorUrl: string,
  sql: string,
  params: unknown[],
  mirrorUserId: string | null
): Promise<void> {
  // En la espejo solo se copia lo que la principal ya aceptó, así que se
  // marca como operación autorizada para que sus reglas no la bloqueen.
  await runOn(mirrorUrl, sql, params, mirrorUserId, {
    "app.remate_operacion": "on",
  });
}

async function mirrorUpsertRows(
  mirrorUrl: string,
  table: string,
  rows: Record<string, unknown>[],
  userId: string | null
): Promise<void> {
  if (rows.length === 0) return;
  const pk = MIRROR_TABLES[table] ?? ["id"];
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const params: unknown[] = [];
  const tuples = rows.map((row) => {
    const ph = cols.map((c) => {
      const v = row[c];
      params.push(v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) ? JSON.stringify(v) : v ?? null);
      return `$${params.length}`;
    });
    return `(${ph.join(", ")})`;
  });
  const updateCols = cols.filter((c) => !pk.includes(c));
  const conflict = pk.map(quoteIdent).join(", ");
  const sql =
    `INSERT INTO ${quoteIdent(table)} (${cols.map(quoteIdent).join(", ")}) VALUES ${tuples.join(", ")} ` +
    (updateCols.length
      ? `ON CONFLICT (${conflict}) DO UPDATE SET ${updateCols
          .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
          .join(", ")}`
      : `ON CONFLICT (${conflict}) DO NOTHING`);
  await runMirror(mirrorUrl, sql, params, userId);

  const serial = MIRROR_SERIALS[table];
  if (serial && cols.includes(serial)) {
    await runMirror(
      mirrorUrl,
      `SELECT setval(pg_get_serial_sequence($1, $2), GREATEST((SELECT COALESCE(MAX(${quoteIdent(serial)}), 1) FROM ${quoteIdent(table)}), 1))`,
      [`public.${table}`, serial],
      userId
    );
  }
}

// Devuelve solo las columnas pedidas en "select" (la base principal devuelve todas para poder copiarlas).
function projectRows(
  rows: Record<string, unknown>[],
  selectStr?: string
): Record<string, unknown>[] {
  if (!selectStr || selectStr.trim() === "*") return rows;
  const parts = selectStr.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0 || parts.includes("*")) return rows;
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const part of parts) {
      const m = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)$/);
      if (m && m[1] && m[2]) out[m[1]] = row[m[2]];
      else out[part] = row[part];
    }
    return out;
  });
}

async function handleDbRequest(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      { data: null, error: { message: "Method not allowed" } },
      405
    );
  }

  if (!process.env.DATABASE_URL) {
    return jsonResponse(
      { data: null, error: { message: "DATABASE_URL is not set" } },
      500
    );
  }

  const sessionUserId = verifySession(request.headers.get("x-session-token"));

  try {
    const body = (await request.json()) as DbRequestBody;
    const {
      table,
      action = "select",
      select,
      filters = [],
      order = [],
      limit,
      single,
      maybeSingle,
      values,
      onConflict,
    } = body ?? {};

    if (action === "register") {
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";
      const displayName =
        typeof body.display_name === "string" && body.display_name.trim()
          ? body.display_name.trim()
          : email.split("@")[0];
      const seudonimo =
        typeof body.seudonimo === "string" && body.seudonimo.trim()
          ? body.seudonimo.trim()
          : displayName;

      if (!email || !password || password.length < 6) {
        return jsonResponse(
          {
            data: null,
            error: { message: "Correo y clave (mínimo 6 caracteres) requeridos" },
          },
          400
        );
      }

      const existing = await runQuery(
        `SELECT id FROM public.users WHERE LOWER(email) = $1 LIMIT 1`,
        [email]
      );
      if (existing.rows.length > 0) {
        return jsonResponse(
          { data: null, error: { message: "Ese correo ya está registrado" } },
          409
        );
      }

      const txPool = new Pool({ connectionString: process.env.DATABASE_URL });
      const client = await txPool.connect();
      try {
        await client.query("BEGIN");

        const insertedUser = await client.query(
          `
          INSERT INTO public.users (email, password_hash, activo)
          VALUES ($1, crypt($2, gen_salt('bf')), true)
          RETURNING id, email
          `,
          [email, password]
        );
        const newUser = insertedUser.rows[0] as { id: string; email: string };

        await client.query(
          `
          INSERT INTO public.profiles (
            id,
            email,
            display_name,
            seudonimo,
            balance,
            max_tablas,
            remate_sin_saldo,
            win,
            tabla,
            remate,
            dupleta,
            apostar,
            dividendos,
            resultados,
            retrospectos,
            cargar
          )
          VALUES ($1, $2, $3, $4, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 0)
          ON CONFLICT (id) DO NOTHING
          `,
          [newUser.id, newUser.email, displayName, seudonimo]
        );

        await client.query(
          `
          INSERT INTO public.user_roles (id, user_id, role)
          VALUES (gen_random_uuid(), $1, 'jugador'::app_role)
          ON CONFLICT DO NOTHING
          `,
          [newUser.id]
        );

        await client.query("COMMIT");

        return jsonResponse(
          {
            data: {
              user: {
                id: newUser.id,
                email: newUser.email,
                role: "jugador",
                display_name: displayName,
                seudonimo,
              },
              token: signSession(newUser.id),
            },
            error: null,
          },
          201
        );
      } catch (txErr) {
        await client.query("ROLLBACK");
        throw txErr;
      } finally {
        client.release();
        await txPool.end();
      }
    }

    if (action === "login") {
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!email || !password) {
        return jsonResponse(
          { data: null, error: { message: "Correo y clave requeridos" } },
          400
        );
      }

      const authQuery = await runQuery(
        `
        SELECT
          u.id,
          u.email,
          u.activo,
          p.display_name,
          p.seudonimo,
          ur.role
        FROM public.users u
        LEFT JOIN public.profiles p ON p.id = u.id
        LEFT JOIN LATERAL (
          SELECT role
          FROM public.user_roles r
          WHERE r.user_id = u.id
          ORDER BY CASE r.role::text
            WHEN 'superadmin' THEN 1
            WHEN 'admin' THEN 2
            WHEN 'banquero' THEN 3
            ELSE 4
          END
          LIMIT 1
        ) ur ON TRUE
        WHERE LOWER(u.email) = $1
          AND u.password_hash IS NOT NULL
          AND u.password_hash = crypt($2, u.password_hash)
        LIMIT 1
        `,
        [email, password]
      );

      const userRow = authQuery.rows[0] as
        | {
            id: string;
            email: string;
            activo?: boolean | null;
            display_name?: string | null;
            seudonimo?: string | null;
            role?: string | null;
          }
        | undefined;

      if (!userRow) {
        return jsonResponse(
          { data: null, error: { message: "Correo o clave incorrectos" } },
          401
        );
      }

      if (userRow.activo === false) {
        return jsonResponse(
          { data: null, error: { message: "Usuario inactivo" } },
          403
        );
      }

      return jsonResponse(
        {
          data: {
            user: {
              id: userRow.id,
              email: userRow.email,
              role: userRow.role ?? "jugador",
              display_name: userRow.display_name ?? null,
              seudonimo: userRow.seudonimo ?? null,
            },
            token: signSession(userRow.id),
          },
          error: null,
        },
        200
      );
    }

    if (!table) {
      return jsonResponse(
        { data: null, error: { message: "Table is required" } },
        400
      );
    }

    const tableIdent = quoteIdent(table);
    const params: unknown[] = [];
    let sql = "";

    const mirrors = mirrorUrls();
    const mirrorOn =
      mirrors.length > 0 &&
      Object.prototype.hasOwnProperty.call(MIRROR_TABLES, table) &&
      ["insert", "upsert", "update", "delete"].includes(action);
    // Si se copia a la base espejo, la principal devuelve la fila completa.
    const returningCols = mirrorOn ? "*" : parseSelectColumns(select);

    if (action === "select") {
      const cols = parseSelectColumns(select);
      sql = `SELECT ${cols} FROM ${tableIdent}`;
      sql += buildWhereClause(filters, params);
      sql += buildOrderClause(order);
      if (typeof limit === "number" && limit > 0) {
        params.push(limit);
        sql += ` LIMIT $${params.length}`;
      }
    } else if (action === "insert") {
      const rows = Array.isArray(values) ? values : values ? [values] : [];
      if (rows.length === 0) {
        return jsonResponse(
          { data: null, error: { message: "No values provided for insert" } },
          400
        );
      }
      const cols = Object.keys(rows[0]);
      const colIdents = cols.map(quoteIdent).join(", ");
      const valueTuples = rows.map((row) => {
        const placeholders = cols.map((c) => {
          params.push(row[c] ?? null);
          return `$${params.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });
      sql = `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(
        ", "
      )} RETURNING ${returningCols}`;
    } else if (action === "upsert") {
      const rows = Array.isArray(values) ? values : values ? [values] : [];
      if (rows.length === 0) {
        return jsonResponse(
          { data: null, error: { message: "No values provided for upsert" } },
          400
        );
      }
      const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
      const colIdents = cols.map(quoteIdent).join(", ");
      const valueTuples = rows.map((row) => {
        const placeholders = cols.map((c) => {
          params.push(row[c] ?? null);
          return `$${params.length}`;
        });
        return `(${placeholders.join(", ")})`;
      });
      const conflictCol = onConflict ? quoteIdent(onConflict) : quoteIdent("id");
      const updateCols = cols
        .filter((c) => c !== (onConflict ?? "id"))
        .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
        .join(", ");

      sql = updateCols
        ? `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(
            ", "
          )} ON CONFLICT (${conflictCol}) DO UPDATE SET ${updateCols} RETURNING ${returningCols}`
        : `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(
            ", "
          )} ON CONFLICT (${conflictCol}) DO NOTHING RETURNING ${returningCols}`;
    } else if (action === "update") {
      if (!values || Array.isArray(values) || Object.keys(values).length === 0) {
        return jsonResponse(
          { data: null, error: { message: "No values provided for update" } },
          400
        );
      }
      const setClauses = Object.entries(values).map(([k, v]) => {
        params.push(v);
        return `${quoteIdent(k)} = $${params.length}`;
      });
      sql = `UPDATE ${tableIdent} SET ${setClauses.join(", ")}`;
      sql += buildWhereClause(filters, params);
      sql += ` RETURNING ${returningCols}`;
    } else if (action === "delete") {
      sql = `DELETE FROM ${tableIdent}`;
      sql += buildWhereClause(filters, params);
      sql += ` RETURNING ${returningCols}`;
    } else {
      return jsonResponse(
        { data: null, error: { message: `Unsupported action: ${action}` } },
        400
      );
    }

    const primary = await runQuery(sql, params, sessionUserId);
    const result = { rows: mirrorOn ? projectRows(primary.rows, select) : primary.rows };

    if (mirrorOn) {
      // Copia en todas las bases espejo a la vez. Si una falla, las demás
      // siguen y la principal ya quedó guardada; el fallo se registra en logs.
      const outcomes = await Promise.allSettled(
        mirrors.map(async (mUrl) => {
          if (action === "delete") {
            const mParams: unknown[] = [];
            const mSql = `DELETE FROM ${tableIdent}` + buildWhereClause(filters, mParams);
            await runMirror(mUrl, mSql, mParams, sessionUserId);
          } else if (action === "update") {
            // Mismo UPDATE que en la principal (los IDs son iguales en todas las bases).
            await runMirror(mUrl, sql, params, sessionUserId);
          } else {
            await mirrorUpsertRows(mUrl, table, primary.rows, sessionUserId);
          }
        })
      );
      outcomes.forEach((o, i) => {
        if (o.status === "rejected") {
          console.error(
            `[espejo ${mirrorName(mirrors[i]!)}] ${action} ${table}:`,
            o.reason instanceof Error ? o.reason.message : o.reason
          );
        }
      });
    }

    if (single) {
      if (result.rows.length === 0) {
        return jsonResponse(
          { data: null, error: { message: "Row not found" } },
          200
        );
      }
      return jsonResponse({ data: result.rows[0], error: null }, 200);
    }

    if (maybeSingle) {
      return jsonResponse({ data: result.rows[0] ?? null, error: null }, 200);
    }

    return jsonResponse({ data: result.rows, error: null }, 200);
  } catch (err) {
    return jsonResponse(
      {
        data: null,
        error: {
          message: err instanceof Error ? err.message : "Database query failed",
        },
      },
      500
    );
  }
}

export const Route = createFileRoute("/api/db")({
  server: {
    handlers: {
      POST: async ({ request }) => handleDbRequest(request),
    },
  },
});
