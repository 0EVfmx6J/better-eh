import { Injectable } from "@nestjs/common";
import { and, asc, desc, eq, gt, inArray, isNotNull, max, sql } from "drizzle-orm";
import type { SyncCollection, SyncOutcome, SyncRecord } from "@better-eh/core";
import { partitionRecent } from "@better-eh/core/history";
import { DatabaseConnection } from "../config/database.ts";
import { receipts, records } from "../model/schema.ts";
import type { SyncDatabase, SyncQueries } from "../types/database.ts";

function createRecordQueries(db: SyncQueries, site: string) {
  const scope = eq(records.site, site);
  const columns = {
    collection: records.collection,
    key: records.key,
    entry: records.entry,
    revision: records.revision,
  };

  return {
    latestRevision(): number {
      return (
        db
          .select({ revision: max(records.revision) })
          .from(records)
          .where(scope)
          .get()?.revision ?? 0
      );
    },
    find(collection: SyncCollection, key: string) {
      return db
        .select({ ...columns, progressAt: records.progressAt, deletedRevision: records.deletedRevision })
        .from(records)
        .where(and(scope, eq(records.collection, collection), eq(records.key, key)))
        .get();
    },
    page(cursor: number, limit: number, collections: SyncCollection[]) {
      if (!collections.length) {
        return [];
      }
      return db
        .select({ ...columns, progressAt: records.progressAt })
        .from(records)
        .where(and(scope, gt(records.revision, cursor), inArray(records.collection, collections)))
        .orderBy(asc(records.revision))
        .limit(limit)
        .all();
    },
    overflow(collection: "search" | "history" | "progress"): string[] {
      const time =
        collection === "search"
          ? sql`json_extract(${records.entry}, '$.searchedAt')`
          : collection === "progress"
            ? sql`json_extract(${records.entry}, '$.progressAt')`
            : sql`json_extract(${records.entry}, '$.visitedAt')`;
      const ordered = db
        .select({ key: records.key })
        .from(records)
        .where(and(scope, eq(records.collection, collection), isNotNull(records.entry)))
        .orderBy(desc(time), desc(records.revision))
        .all();
      return partitionRecent(collection, ordered).evicted.map(({ key }) => key);
    },
    save(record: SyncRecord, progressAt: number | null = null, userDeleted = false): void {
      const deletedRevision = userDeleted ? record.revision : 0;
      db.insert(records)
        .values({ site, ...record, progressAt, deletedRevision })
        .onConflictDoUpdate({
          target: [records.site, records.collection, records.key],
          set: {
            entry: record.entry,
            progressAt,
            revision: record.revision,
            deletedRevision: userDeleted ? deletedRevision : records.deletedRevision,
          },
        })
        .run();
    },
    clearSearch(): void {
      db.delete(records)
        .where(and(scope, eq(records.collection, "search")))
        .run();
    },
  };
}

function createReceiptQueries(db: SyncQueries, site: string) {
  const scope = eq(receipts.site, site);
  return {
    find(id: string): SyncOutcome | undefined {
      return db
        .select({ status: receipts.status })
        .from(receipts)
        .where(and(scope, eq(receipts.id, id)))
        .get()?.status;
    },
    save(id: string, status: SyncOutcome): void {
      db.insert(receipts).values({ site, id, status }).run();
    },
  };
}

@Injectable()
// 在同一事务中读写站点下的同步记录与回执。
export class SyncRepository {
  private readonly db: SyncDatabase;

  constructor(connection: DatabaseConnection) {
    this.db = connection.db;
  }

  transaction<T>(
    site: string,
    write: boolean,
    run: (entries: ReturnType<typeof createRecordQueries>, operations: ReturnType<typeof createReceiptQueries>) => T,
  ): T {
    return this.db.transaction((tx) => run(createRecordQueries(tx, site), createReceiptQueries(tx, site)), {
      behavior: write ? "immediate" : "deferred",
    });
  }
}
