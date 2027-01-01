
import { createClient } from "@supabase/supabase-js";
import { config } from "../config";

const storageClient = createClient(config.supabaseUrl, config.supabaseKey);

type Result = {
  data: any;
  error: any;
  count?: number | null;
};

const apiUrl = process.env.D1_API_URL!;
const apiSecret = process.env.D1_API_SECRET!;

async function query(sql: string, params: any[] = []): Promise<any> {
  if (!apiUrl || !apiSecret) {
    throw new Error("D1_API_URL or D1_API_SECRET is missing.");
  }

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiSecret}`,
    },
    body: JSON.stringify({ sql, params }),
  });

  const result = (await response.json()) as any;

  if (!response.ok || !result.success) {
    throw new Error(result.error || "D1 database request failed.");
  }

  return result;
}

function identifier(value: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value)) {
    throw new Error(`Invalid database identifier: ${value}`);
  }

  return `"${value}"`;
}

function valueForDatabase(value: any): any {
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

function filterValue(column: string, value: any): any {
  if (column === "droppable" && typeof value === "boolean") {
    return String(value);
  }

  return valueForDatabase(value);
}

function parseColumns(columns: string): {
  fields: string[];
  joined: boolean;
} {
  const parts: string[] = [];
  let current = "";
  let depth = 0;

  for (const char of columns) {
    if (char === "(") depth++;
    if (char === ")") depth--;

    if (char === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  if (current.trim()) parts.push(current.trim());

  const fields: string[] = [];
  let joined = false;

  for (const part of parts) {
    const relation = part.match(/^cards\s*\((.*)\)$/s);

    if (relation) {
      joined = true;
      fields.push(
        ...relation[1].split(",").map((field) => `cards.${field.trim()}`)
      );
    } else if (part && part !== "*") {
      fields.push(part);
    }
  }

  return { fields, joined };
}

class QueryBuilder {
  private table: string;
  private columns = "*";
  private filters: string[] = [];
  private params: any[] = [];
  private sort = "";
  private maxRows?: number;
  private offsetRows = 0;
  private operation: "select" | "insert" | "update" | "delete" = "select";
  private payload: any;
  private returning = false;
  private exactCount = false;

  constructor(table: string) {
    this.table = identifier(table);
  }

  select(columns = "*"): this {
    this.columns = columns;
    if (this.operation !== "select") this.returning = true;
    return this;
  }

  eq(column: string, value: any): this {
    this.filters.push(`${identifier(column)} = ?`);
    this.params.push(filterValue(column, value));
    return this;
  }

  neq(column: string, value: any): this {
    this.filters.push(`${identifier(column)} != ?`);
    this.params.push(filterValue(column, value));
    return this;
  }

  gt(column: string, value: any): this {
    this.filters.push(`${identifier(column)} > ?`);
    this.params.push(filterValue(column, value));
    return this;
  }

  in(column: string, values: any[]): this {
    if (!values.length) {
      this.filters.push("1 = 0");
      return this;
    }

    this.filters.push(
      `${identifier(column)} IN (${values.map(() => "?").join(",")})`
    );

    this.params.push(
      ...values.map((value) => filterValue(column, value))
    );

    return this;
  }

  ilike(column: string, value: string): this {
    this.filters.push(`LOWER(${identifier(column)}) LIKE LOWER(?)`);
    this.params.push(value);
    return this;
  }

  or(expression: string): this {
    const conditions = expression.split(",").map((part) => {
      const match = part.trim().match(
        /^([a-zA-Z_][a-zA-Z0-9_]*)\.eq\.(true|false)$/
      );

      if (!match) throw new Error("Unsupported OR filter.");

      this.params.push(
        filterValue(match[1], match[2] === "true")
      );

      return `${identifier(match[1])} = ?`;
    });

    if (conditions.length) {
      this.filters.push(`(${conditions.join(" OR ")})`);
    }

    return this;
  }

  not(column: string, operator: string, value: any): this {
    if (operator === "is" && value === null) {
      this.filters.push(`${identifier(column)} IS NOT NULL`);
    } else {
      throw new Error(`Unsupported NOT filter: ${operator}`);
    }

    return this;
  }

  order(column: string, options?: { ascending?: boolean }): this {
    this.sort =
      ` ORDER BY ${identifier(column)} ` +
      ((options?.ascending ?? true) ? "ASC" : "DESC");

    return this;
  }

  limit(count: number): this {
    this.maxRows = count;
    return this;
  }

  range(from: number, to: number): this {
    this.maxRows = to - from + 1;
    this.offsetRows = from;
    return this;
  }

  insert(data: any): this {
    this.operation = "insert";
    this.payload = data;
    return this;
  }

  update(data: any): this {
    this.operation = "update";
    this.payload = data;
    return this;
  }

  delete(options?: { count?: "exact" }): this {
    this.operation = "delete";
    this.exactCount = options?.count === "exact";
    return this;
  }

  private where(): string {
    return this.filters.length
      ? ` WHERE ${this.filters.join(" AND ")}`
      : "";
  }

  private async execute(): Promise<Result> {
    try {
      let sql = "";
      const params = [...this.params];

      if (this.operation === "select") {
        const parsed = parseColumns(this.columns);

        if (parsed.joined && this.table !== '"inventory"') {
          throw new Error("Unsupported table relationship.");
        }

        if (parsed.joined) {
          const inventoryFields = parsed.fields
            .filter((field) => !field.startsWith("cards."))
            .map((field) => `i.${identifier(field.split(".").pop()!)}`);

          const cardFields = parsed.fields
            .filter((field) => field.startsWith("cards."))
            .map((field) => {
              const name = field.split(".")[1];
              return `'${name}', c.${identifier(name)}`;
            });

          const selected = [
            ...inventoryFields,
            `json_object(${cardFields.join(", ")}) AS "__cards"`,
          ];

          sql =
            `SELECT ${selected.join(", ")} FROM "inventory" i ` +
            `LEFT JOIN "cards" c ON i."card_code" = c."card_code"`;

          const where = this.where().replace(
            /"([^"]+)"/g,
            'i."$1"'
          );

          sql += where;

          if (this.sort) sql += this.sort;

          if (this.maxRows !== undefined) {
            sql += ` LIMIT ${this.maxRows} OFFSET ${this.offsetRows}`;
          }

          const result = await query(sql, params);

          return {
            data: (result.results || []).map((row: any) => {
              const { __cards, ...inventory } = row;
              let cards = null;

              try {
                cards = __cards ? JSON.parse(__cards) : null;
              } catch (error) {
                console.error("[D1 JOIN PARSE ERROR]", error);
              }

              return { ...inventory, cards };
            }),
            error: null,
          };
        }

        sql =
          `SELECT ${
            this.columns === "*"
              ? "*"
              : parsed.fields.map(identifier).join(", ")
          } FROM ${this.table}`;

        sql += this.where();
        sql += this.sort;

        if (this.maxRows !== undefined) {
          sql += ` LIMIT ${this.maxRows} OFFSET ${this.offsetRows}`;
        }

        const result = await query(sql, params);

        return {
          data: result.results || [],
          error: null,
        };
      }

      if (this.operation === "insert") {
        const rows = Array.isArray(this.payload)
          ? this.payload
          : [this.payload];

        if (!rows.length) return { data: [], error: null };

        const keys = Object.keys(rows[0]);
        const columns = keys.map(identifier).join(", ");
        const placeholders = keys.map(() => "?").join(", ");
        const returning = this.returning ? " RETURNING *" : "";

        const allRows = [];

        for (const row of rows) {
          const result = await query(
            `INSERT INTO ${this.table} (${columns}) VALUES (${placeholders})${returning}`,
            keys.map((key) => filterValue(key, row[key]))
          );

          allRows.push(...(result.results || []));
        }

        return {
          data: this.returning ? allRows : null,
          error: null,
        };
      }

      if (this.operation === "update") {
        const keys = Object.keys(this.payload || {});

        if (!keys.length) return { data: [], error: null };

        const assignments = keys
          .map((key) => `${identifier(key)} = ?`)
          .join(", ");

        const returning = this.returning ? " RETURNING *" : "";

        sql =
          `UPDATE ${this.table} SET ${assignments}` +
          `${this.where()}${returning}`;

        const result = await query(sql, [
          ...keys.map((key) => filterValue(key, this.payload[key])),
          ...params,
        ]);

        return {
          data: this.returning ? result.results || [] : null,
          error: null,
        };
      }

      sql = `DELETE FROM ${this.table}${this.where()} RETURNING *`;

      const result = await query(sql, params);
      const deleted = result.results || [];

      return {
        data: this.returning ? deleted : null,
        error: null,
        count: this.exactCount ? deleted.length : null,
      };
    } catch (error: any) {
      console.error("[D1 DATABASE ERROR]", {
        table: this.table,
        operation: this.operation,
        error,
      });

      return {
        data: null,
        error: {
          message: error?.message || "Database error",
        },
        count: null,
      };
    }
  }

  async single(): Promise<Result> {
    const result = await this.execute();

    if (result.error) return result;

    if (!result.data || result.data.length !== 1) {
      return {
        data: null,
        error: { message: "Expected exactly one row." },
      };
    }

    return {
      ...result,
      data: result.data[0],
    };
  }

  async maybeSingle(): Promise<Result> {
    const result = await this.execute();

    if (result.error) return result;

    if (!result.data || result.data.length === 0) {
      return {
        ...result,
        data: null,
      };
    }

    if (result.data.length > 1) {
      return {
        data: null,
        error: { message: "Expected at most one row." },
      };
    }

    return {
      ...result,
      data: result.data[0],
    };
  }

  then<TResult1 = Result, TResult2 = never>(
    onfulfilled?: ((value: Result) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export const supabase = {
  from(table: string) {
    return new QueryBuilder(table);
  },

  storage: storageClient.storage,
};
