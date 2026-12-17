import { neon } from '@neondatabase/serverless';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ data: null, error: 'Método no permitido' });
  }

  try {
    const sql = neon(process.env.DATABASE_URL!);
    const { table, action, select = '*', filters = [], payload, order, limit, single } = req.body;

    // Lista blanca de tablas permitidas
    const allowedTables = new Set([
      'profiles', 'user_roles', 'hipodromos', 'programa', 'detprog',
      'races', 'horses', 'tickets', 'apuestas_win', 'remates',
      'det_remate', 'dupletas_config', 'dupletas_precios', 'dupletas_apuestas',
      'movimientos', 'depositos', 'retiros', 'reclamos_jugadores',
      'dividendos', 'retrospectos', 'balance_movements_archive'
    ]);

    if (!allowedTables.has(table)) {
      return res.status(400).json({ data: null, error: `Tabla no permitida: ${table}` });
    }

    const params: any[] = [];
    const whereParts: string[] = [];

    for (const f of filters) {
      if (f.type === 'eq') {
        params.push(f.value);
        whereParts.push(`"${f.col}" = $${params.length}`);
      } else if (f.type === 'neq') {
        params.push(f.value);
        whereParts.push(`"${f.col}" != $${params.length}`);
      } else if (f.type === 'in' && Array.isArray(f.value)) {
        const placeholders = f.value.map((v: any) => {
          params.push(v);
          return `$${params.length}`;
        });
        whereParts.push(`"${f.col}" IN (${placeholders.join(', ')})`);
      }
    }

    const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';
    const orderSql = order ? `ORDER BY "${order.col}" ${order.ascending === false ? 'DESC' : 'ASC'}` : '';
    const limitSql = limit ? `LIMIT ${Number(limit)}` : '';

    let query = '';
    if (action === 'select') {
      query = `SELECT ${select} FROM "${table}" ${whereSql} ${orderSql} ${limitSql}`;
    } else if (action === 'insert') {
      const rows = Array.isArray(payload) ? payload : [payload];
      const cols = Object.keys(rows[0]);
      const valueGroups = rows.map((row) => {
        const group = cols.map((c) => {
          params.push(row[c]);
          return `$${params.length}`;
        });
        return `(${group.join(', ')})`;
      });
      query = `INSERT INTO "${table}" (${cols.map(c => `"${c}"`).join(', ')}) VALUES ${valueGroups.join(', ')} RETURNING *`;
    } else if (action === 'update') {
      const cols = Object.keys(payload);
      const setSql = cols.map((c) => {
        params.push(payload[c]);
        return `"${c}" = $${params.length}`;
      }).join(', ');
      query = `UPDATE "${table}" SET ${setSql} ${whereSql} RETURNING *`;
    } else if (action === 'delete') {
      query = `DELETE FROM "${table}" ${whereSql} RETURNING *`;
    } else {
      return res.status(400).json({ data: null, error: 'Acción no válida' });
    }

    const rows = await sql(query, params);
    return res.status(200).json({
      data: single ? (rows[0] ?? null) : rows,
      error: null,
    });
  } catch (err: any) {
    return res.status(500).json({ data: null, error: err.message });
  }
}
