import { integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { SyncCollection, SyncEntry, SyncOutcome } from "@better-eh/core";

// 单个站点内的同步记录及删除标记。
export const records = sqliteTable(
  "records",
  {
    site: text("site").notNull(),
    collection: text("collection").$type<SyncCollection>().notNull(),
    key: text("key").notNull(),
    entry: text("value", { mode: "json" }).$type<Exclude<SyncEntry, null>>(),
    progressAt: integer("progress_at"),
    deletedRevision: integer("deleted_revision").notNull().default(0),
    revision: integer("revision").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.site, table.collection, table.key] }),
    uniqueIndex("records_by_revision").on(table.site, table.revision),
  ],
);

// 站点下已经提交的操作及其幂等结果。
export const receipts = sqliteTable(
  "receipts",
  {
    site: text("site").notNull(),
    id: text("id").notNull(),
    status: text("status").$type<SyncOutcome>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.site, table.id] })],
);

// 缓存文件上次写入的摘要及拼图覆盖的正文页码。
export const cacheFiles = sqliteTable("cache_files", {
  key: text("key").primaryKey(),
  digest: text("digest").notNull(),
  indexes: text("indexes", { mode: "json" }).$type<number[]>(),
});

// 只保留每本画廊最近一次核对成功的封面关联。
export const cacheCovers = sqliteTable("cache_covers", {
  gallery: text("gallery").primaryKey(),
  key: text("key")
    .notNull()
    .references(() => cacheFiles.key, { onDelete: "cascade" }),
});
