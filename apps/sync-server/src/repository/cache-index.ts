import { createHash } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { cacheCovers, cacheFiles } from "../model/schema.ts";
import type { SyncDatabase } from "../types/database.ts";

// 文件索引只保存校验和与页码关联，缓存内容仍从文件系统读取。
export class CacheIndex {
  private readonly galleries = new Map<string, Set<string>>();

  constructor(private readonly db: SyncDatabase) {}

  reset() {
    this.galleries.clear();
  }

  track(key: string) {
    const gallery = /^([^/]+\/gallery\/\d+)\//.exec(key)?.[1];
    if (gallery) {
      const keys = this.galleries.get(gallery) ?? new Set<string>();
      keys.add(key);
      this.galleries.set(gallery, keys);
    }
  }

  forget(key: string) {
    const gallery = /^([^/]+\/gallery\/\d+)\//.exec(key)?.[1];
    if (gallery) {
      const keys = this.galleries.get(gallery);
      keys?.delete(key);
      if (!keys?.size) {
        this.galleries.delete(gallery);
      }
    }
    this.db.delete(cacheFiles).where(eq(cacheFiles.key, key)).run();
  }

  keys(gallery: string) {
    return this.galleries.get(gallery) ?? new Set<string>();
  }

  file(key: string) {
    return this.db.select().from(cacheFiles).where(eq(cacheFiles.key, key)).get();
  }

  write(key: string, bytes: Uint8Array) {
    const digest = createHash("sha256").update(bytes).digest("hex");
    this.db
      .insert(cacheFiles)
      .values({ key, digest })
      .onConflictDoUpdate({ target: cacheFiles.key, set: { digest } })
      .run();
    this.track(key);
  }

  /**
   * 老版本缓存首次使用时建立基准，以后的查询可以识别同长度的内容损坏。
   */
  verify(key: string, bytes: Uint8Array) {
    const saved = this.file(key);
    if (!saved) {
      this.write(key, bytes);
      return true;
    }
    return createHash("sha256").update(bytes).digest("hex") === saved.digest;
  }

  setIndexes(key: string, indexes: number[]) {
    this.db.update(cacheFiles).set({ indexes }).where(eq(cacheFiles.key, key)).run();
  }

  setCover(gallery: string, key: string) {
    this.db
      .insert(cacheCovers)
      .values({ gallery, key })
      .onConflictDoUpdate({ target: cacheCovers.gallery, set: { key } })
      .run();
  }

  cover(gallery: string) {
    return this.db.select().from(cacheCovers).where(eq(cacheCovers.gallery, gallery)).get()?.key;
  }

  detachCover(gallery: string) {
    this.db.delete(cacheCovers).where(eq(cacheCovers.gallery, gallery)).run();
  }

  hasOtherOwner(key: string, gallery: string) {
    return Boolean(
      this.db
        .select()
        .from(cacheCovers)
        .where(and(eq(cacheCovers.key, key), ne(cacheCovers.gallery, gallery)))
        .get(),
    );
  }
}
