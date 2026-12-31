/**
 * HAFIZ NUTS - MySQL access (Hostinger).
 *
 * One small connection pool, from `DATABASE_URL` or from `DB_PASSWORD` with
 * `DB_USER`, `DB_NAME` and `DB_HOST`. Tables are created and the catalog is
 * seeded on first use, so there is no separate migration step to run.
 */
import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
} from "mysql2/promise";

import { migrate } from "@/lib/schema";

/* Kept on `globalThis` so dev hot-reloads don't open a new pool each time. */
const store = globalThis as unknown as { hnPool?: Pool; hnReady?: Promise<void> };

export type Param = string | number | boolean | Date | null | Buffer;

export function dbConfigured(): boolean {
  const { DATABASE_URL, DB_PASSWORD, DB_USER, DB_NAME } = process.env;
  return Boolean(DATABASE_URL || (DB_PASSWORD && DB_USER && DB_NAME));
}

function pool(): Pool {
  if (!dbConfigured()) throw new Error("The database is not set up");
  const { DATABASE_URL, DB_HOST, DB_USER, DB_PASSWORD, DB_NAME } = process.env;

  store.hnPool ??= mysql.createPool({
    /* Separate settings need no escaping of symbols in the password. */
    ...(DATABASE_URL
      ? { uri: DATABASE_URL }
      : {
          host: DB_HOST || "127.0.0.1",
          user: DB_USER,
          password: DB_PASSWORD,
          database: DB_NAME,
        }),
    connectionLimit: 5,
    connectTimeout: 5000,
    /* Every DATETIME is written and read as UTC. */
    timezone: "Z",
    charset: "utf8mb4",
    decimalNumbers: true,
  });
  return store.hnPool;
}

/** Resolves once the tables exist. A failure is retried on the next call. */
export function ready(): Promise<void> {
  store.hnReady ??= migrate(pool()).catch((error: unknown) => {
    store.hnReady = undefined;
    throw error;
  });
  return store.hnReady;
}

export async function rows<T>(sql: string, params: Param[] = []): Promise<T[]> {
  await ready();
  const [result] = await pool().query(sql, params);
  return result as T[];
}

export async function run(sql: string, params: Param[] = []): Promise<ResultSetHeader> {
  await ready();
  const [result] = await pool().query<ResultSetHeader>(sql, params);
  return result;
}

export type Tx = {
  rows<T>(sql: string, params?: Param[]): Promise<T[]>;
  run(sql: string, params?: Param[]): Promise<ResultSetHeader>;
};

function wrap(connection: PoolConnection): Tx {
  return {
    async rows<T>(sql: string, params: Param[] = []) {
      const [result] = await connection.query(sql, params);
      return result as T[];
    },
    async run(sql: string, params: Param[] = []) {
      const [result] = await connection.query<ResultSetHeader>(sql, params);
      return result;
    },
  };
}

export function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

/** Runs `work` in one transaction; a deadlock is retried once. */
export async function transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  await ready();

  for (let attempt = 1; ; attempt++) {
    const connection = await pool().getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(wrap(connection));
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback().catch(() => {});
      if (attempt === 1 && errorCode(error) === "ER_LOCK_DEADLOCK") continue;
      throw error;
    } finally {
      connection.release();
    }
  }
}
