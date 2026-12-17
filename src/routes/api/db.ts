
import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __neonPool: Pool | undefined;
}

const pool =
  global.__neonPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL?.includes("localhost")
      ? false
      : { rejectUnauthorized: false },
  });

if (!global.__neonPool) {
  global.__neonPool = pool;
}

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
  action?: "select" | "insert" | "update" | "delete" | "upsert" | "login";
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res
      .status(405)
      .json({ data: null, error: { message: "Method not allowed" } });
  }

  if (!process.env.DATABASE_URL) {
    return res
      .status(500)
      .json({ data: null, error: { message: "DATABASE_URL is not set" } });
  }

  try {
    const body: DbRequestBody =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body ?? {};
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
    } = body;

    if (action === "login") {
      const email =
        typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const password = typeof body.password === "string" ? body.password : "";

      if (!email || !password) {
        return res.status(400).json({
          data: null,
          error: { message: "Correo y clave requeridos" },
        });
      }

      const authQuery = await pool.query(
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
        LEFT JOIN public.user_roles ur ON ur.user_id = u.id
        WHERE LOWER(u.email) = $1
          AND u.password_hash IS NOT NULL
          AND u.password_hash = crypt($2, u.password_hash)
        LIMIT 1
        `,
        [email, password]
      );

      const userRow = authQuery.rows[0];
      if (!userRow) {
        return res.status(401).json({
          data: null,
          error: { message: "Correo o clave incorrectos" },
        });
      }

      if (userRow.activo === false) {
        return res.status(403).json({
          data: null,
          error: { message: "Usuario inactivo" },
        });
      }

      return res.status(200).json({
        data: {
          user: {
            id: userRow.id,
            email: userRow.email,
            role: userRow.role ?? "jugador",
            display_name: userRow.display_name ?? null,
            seudonimo: userRow.seudonimo ?? null,
          },
        },
        error: null,
      });
    }

    if (!table) {
      return res
        .status(400)
        .json({ data: null, error: { message: "Table is required" } });
    }

    const tableIdent = quoteIdent(table);
    const params: unknown[] = [];
    let sql = "";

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
        return res
          .status(400)
          .json({ data: null, error: { message: "No values provided for insert" } });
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
      )} RETURNING ${parseSelectColumns(select)}`;
    } else if (action === "upsert") {
      const rows = Array.isArray(values) ? values : values ? [values] : [];
      if (rows.length === 0) {
        return res
          .status(400)
          .json({ data: null, error: { message: "No values provided for upsert" } });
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
      const conflictCol = onConflict ? quoteIdent(onConflict) : quoteIdent("id");
      const updateCols = cols
        .filter((c) => c !== (onConflict ?? "id"))
        .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
        .join(", ");

      sql = updateCols
        ? `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(
            ", "
          )} ON CONFLICT (${conflictCol}) DO UPDATE SET ${updateCols} RETURNING ${parseSelectColumns(
            select
          )}`
        : `INSERT INTO ${tableIdent} (${colIdents}) VALUES ${valueTuples.join(
            ", "
          )} ON CONFLICT (${conflictCol}) DO NOTHING RETURNING ${parseSelectColumns(
            select
          )}`;
    } else if (action === "update") {
      if (!values || Array.isArray(values) || Object.keys(values).length === 0) {
        return res
          .status(400)
          .json({ data: null, error: { message: "No values provided for update" } });
      }
      const setClauses = Object.entries(values).map(([k, v]) => {
        params.push(v);
        return `${quoteIdent(k)} = $${params.length}`;
      });
      sql = `UPDATE ${tableIdent} SET ${setClauses.join(", ")}`;
      sql += buildWhereClause(filters, params);
      sql += ` RETURNING ${parseSelectColumns(select)}`;
    } else if (action === "delete") {
      sql = `DELETE FROM ${tableIdent}`;
      sql += buildWhereClause(filters, params);
      sql += ` RETURNING ${parseSelectColumns(select)}`;
    } else {
      return res.status(400).json({
        data: null,
        error: { message: `Unsupported action: ${action}` },
      });
    }

    const result = await pool.query(sql, params);

    if (single) {
      if (result.rows.length === 0) {
        return res
          .status(200)
          .json({ data: null, error: { message: "Row not found" } });
      }
      return res.status(200).json({ data: result.rows[0], error: null });
    }

    if (maybeSingle) {
      return res
        .status(200)
        .json({ data: result.rows[0] ?? null, error: null });
    }

    return res.status(200).json({ data: result.rows, error: null });
  } catch (err) {
    return res.status(500).json({
      data: null,
      error: {
        message: err instanceof Error ? err.message : "Database query failed",
      },
    });
  }
}
