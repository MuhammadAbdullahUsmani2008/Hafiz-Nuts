/**
 * HAFIZ NUTS - MySQL access (Hostinger).
 *
 * One small connection pool from `DATABASE_URL`, which Hostinger adds to the
 * app when the database is connected. Tables are created and the catalog is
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
  return Boolean(process.env.DATABASE_URL);
}

function pool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  store.hnPool ??= mysql.createPool({
    uri: url,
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
