import { Injectable } from "@nestjs/common";
import type { SyncResponse } from "@better-eh/core";
import { SyncRepository } from "../repository/sync.repository.ts";
import type { SyncRequest } from "../types/sync.ts";
import { identifyChange, mergeEntry } from "./sync-change.ts";

const pageSize = 100;

@Injectable()
// 处理同步冲突、进度合并、幂等重试和增量读取。
export class SyncService {
  constructor(private readonly repository: SyncRepository) {}

  synchronize(request: SyncRequest): SyncResponse | undefined {
    const { cursor, site, changes } = request;
    return this.repository.transaction(site, changes.length > 0, (entries, operations) => {
      const latest = entries.latestRevision();
      if (cursor > latest) {
        return undefined;
      }
      let revision = latest;
      const checkCapacity = new Set<"search" | "history">();
      const outcomes = changes.map<SyncResponse["outcomes"][number]>((input) => {
        const stored = operations.find(input.id);
        if (stored) {
          return { id: input.id, status: stored };
        }

        const change = identifyChange(input);
        const { id, collection, key, entry } = change;
        const previous = entries.find(collection, key);
        const cleared = collection === "search" ? (entries.find("search", "")?.revision ?? 0) : 0;
        const previousRevision = Math.max(previous?.revision ?? 0, cleared);
        // 同一批内刚写入的记录允许继续修改，其版本必定大于请求开始时的版本。
        const stale = previousRevision > change.baseRevision && previousRevision <= latest;
        const deletion = collection === "search" ? cleared : (previous?.deletedRevision ?? 0);
        const unseenDelete = deletion > change.baseRevision && deletion <= latest;
        const status =
          (change.initial && previousRevision > 0) || (key !== "" && (unseenDelete || (!entry && stale)))
            ? "conflict"
            : "applied";
        if (status === "applied") {
          if (collection === "search" && !key) {
            entries.clearSearch();
          }
          const merged = mergeEntry(entry, previous);
          if (!previous || previous.entry !== merged.entry || (!key && collection === "search")) {
            entries.save({ collection, key, entry: merged.entry, revision: ++revision }, merged.progressAt, !entry);
          }
          if (entry && collection !== "later") {
            checkCapacity.add(collection);
          }
        }
        operations.save(id, status);
        return { id, status };
      });

      for (const collection of checkCapacity) {
        for (const key of entries.overflow(collection)) {
          entries.save({ collection, key, entry: null, revision: ++revision });
        }
      }

      const page = entries.page(cursor, pageSize + 1);
      const records = page.slice(0, pageSize);
      return { cursor: records.at(-1)?.revision ?? cursor, hasMore: page.length > pageSize, records, outcomes };
    });
  }
}
