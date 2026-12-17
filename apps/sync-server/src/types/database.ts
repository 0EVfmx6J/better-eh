import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

/**
 * 同步服务的类型化 SQLite 连接。
 */
export type SyncDatabase = BetterSQLite3Database;

/**
 * 对数据库连接及事务均可执行的查询。
 */
export type SyncQueries = Pick<SyncDatabase, "select" | "insert" | "delete">;
