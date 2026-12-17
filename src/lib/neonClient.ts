class NeonQueryBuilder {
  private table: string;
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private selectCols = '*';
  private filters: any[] = [];
  private payload: any = null;
  private orderCfg: { col: string; ascending: boolean } | null = null;
  private limitVal: number | null = null;
  private isSingle = false;

  constructor(table: string) {
    this.table = table;
  }

  select(cols = '*') {
    if (this.action === 'select') this.selectCols = cols;
    return this;
  }
  insert(data: any) {
    this.action = 'insert';
    this.payload = data;
    return this;
  }
  update(data: any) {
    this.action = 'update';
    this.payload = data;
    return this;
  }
  delete() {
    this.action = 'delete';
    return this;
  }
  eq(col: string, value: any) {
    this.filters.push({ type: 'eq', col, value });
    return this;
  }
  neq(col: string, value: any) {
    this.filters.push({ type: 'neq', col, value });
    return this;
  }
  in(col: string, value: any[]) {
    this.filters.push({ type: 'in', col, value });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderCfg = { col, ascending: opts?.ascending !== false };
    return this;
  }
  limit(n: number) {
    this.limitVal = n;
    return this;
  }
  single() {
    this.isSingle = true;
    return this;
  }
  maybeSingle() {
    this.isSingle = true;
    return this;
  }

  async then(resolve: (value: any) => void, reject?: (reason: any) => void) {
    try {
      const res = await fetch('/api/db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          table: this.table,
          action: this.action,
          select: this.selectCols,
          filters: this.filters,
          payload: this.payload,
          order: this.orderCfg,
          limit: this.limitVal,
          single: this.isSingle,
        }),
      });
      const json = await res.json();
      resolve(json);
    } catch (err: any) {
      if (reject) reject(err);
      else resolve({ data: null, error: { message: err.message } });
    }
  }
}

export const supabase = {
  from: (table: string) => new NeonQueryBuilder(table),
};
