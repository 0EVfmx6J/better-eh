import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { SyncDatabase } from "../types/database.ts";

const defaultPath = fileURLToPath(new URL("../../../data/sync.sqlite", import.meta.url));
const schema = new URL("../../../schema.sql", import.meta.url);

// 用于注入 SQLite 文件路径的 NestJS 令牌。
export const databasePathToken = Symbol("BETTER_EH_SYNC_DB");

/**
 * 从启动参数或环境变量读取同步数据库的位置。
 *
 * @param path 由应用显式传入的数据库路径。
 * @return SQLite 文件的位置或内存标记。
 */
export function resolveDatabasePath(path?: string): string {
  return path ?? process.env.BETTER_EH_SYNC_DB ?? defaultPath;
}

function openDatabase(path: string) {
  const filename = path === ":memory:" ? path : resolve(path);
  if (filename !== ":memory:") {
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  }
  const client = new Database(filename, { timeout: 5_000 });
  const db = drizzle(client);
  try {
    client.pragma("journal_mode = WAL");
    const ddl = readFileSync(schema, "utf8");
    db.transaction(() => client.exec(ddl), { behavior: "immediate" });
    return { db, client, close: () => client.close() };
  } catch (error) {
    client.close();
    throw error;
  }
}

@Injectable()
// 持有应用共享的 Drizzle 连接，并在 HTTP 服务关闭后释放底层数据库。
export class DatabaseConnection implements OnApplicationShutdown {
  readonly db: SyncDatabase;
  readonly client: Database.Database;
  private readonly close: () => void;

  constructor(@Inject(databasePathToken) path: string) {
    const database = openDatabase(path);
    this.db = database.db;
    this.client = database.client;
    this.close = database.close;
  }

  onApplicationShutdown(): void {
    this.close();
  }
}
