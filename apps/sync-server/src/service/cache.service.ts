import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rmdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { z } from "zod";
import type { BookScope } from "@better-eh/core";
import { cachedImageExtension, cachedImageType, maxCachedImageBytes } from "@better-eh/core/image-cache";
import { decodeCachedPage, encodeCacheFiles, maxCachedPageBytes } from "@better-eh/core/page-cache";
import { recoverTransfers } from "../backup/swap.ts";
import { DatabaseConnection } from "../config/database.ts";
import { imageCacheConfigToken, type resolveImageCacheConfig } from "../config/image-cache.ts";
import type { bookCheckSchema } from "../dto/cache-request.ts";
import { CacheIndex } from "../repository/cache-index.ts";
import { cacheRules } from "../sites.ts";
import type { CacheEntry, CacheSnapshot } from "../types/backup.ts";
import { bookInventory } from "./book-inventory.ts";
import { cacheFileKey, imageCachePath, pageCachePath } from "./cache-path.ts";

async function removeFile(path: string): Promise<void> {
  await unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") {
      throw error;
    }
  });
}

async function removeCacheFile(root: string, name: string): Promise<void> {
  const file = join(root, name);
  await removeFile(file);
  for (let folder = dirname(file); folder !== root; folder = dirname(folder)) {
    try {
      await rmdir(folder);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      if (code === "ENOTEMPTY" || code === "EEXIST") {
        break;
      }
      if (code !== "ENOENT") {
        throw error;
      }
    }
  }
}

async function* cacheFiles(root: string, folder = ""): AsyncGenerator<string> {
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const name = folder ? folder + "/" + entry.name : entry.name;
    if (!folder && name === ".better-eh-transfer") {
      continue;
    }
    if (entry.isDirectory()) {
      yield* cacheFiles(root, name);
    }
    if (entry.isFile()) {
      yield name;
    }
  }
}

type BookItem = z.infer<typeof bookCheckSchema>["items"][number];

function galleryKey(href: string) {
  const address = cacheRules.address(href);
  if (address && !address.page && !address.fullComments && address.batch === 1) {
    return `${address.site}/gallery/${address.galleryId}`;
  }
}

@Injectable()
// 串行处理图片与页面缓存，以写入顺序管理共用容量。
export class CacheService implements OnModuleInit {
  private readonly entries = new Map<string, CacheEntry>();
  private totalBytes = 0;
  private lastWrite = 0;
  /**
   * 分批核对时，写入或淘汰会使已经核对的结果失效。
   */
  private revision = randomUUID();
  private queue = Promise.resolve();

  private readonly index: CacheIndex;

  constructor(
    @Inject(imageCacheConfigToken) private readonly config: ReturnType<typeof resolveImageCacheConfig>,
    private readonly connection: DatabaseConnection,
  ) {
    this.index = new CacheIndex(connection.db);
  }

  async onModuleInit() {
    if (this.config.directory) {
      await recoverTransfers(this.config.directory, this.connection.client);
      await this.scan();
    }
  }

  withSnapshot<T>(run: (snapshot: CacheSnapshot) => Promise<T>, refresh = false) {
    return this.enqueue(async () => {
      const { directory, maxBytes } = this.config;
      if (!directory) {
        throw new Error("Cache unavailable");
      }
      const result = await run({ directory, maxBytes, entries: this.entries, db: this.connection.client });
      if (refresh) {
        this.entries.clear();
        this.index.reset();
        this.totalBytes = 0;
        this.lastWrite = 0;
        this.revision = randomUUID();
        await this.scan();
      }
      return result;
    });
  }

  private async scan(): Promise<void> {
    const { directory } = this.config;
    if (!directory) {
      return;
    }
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const entries = [];
    for await (const name of cacheFiles(directory)) {
      const path = join(directory, name);
      if (/(?:^|\/)\.better-eh-[a-f0-9-]{36}\.tmp$/.test(name)) {
        await removeFile(path);
        continue;
      }
      const key = cacheFileKey(name);
      if (key) {
        const { size, mtimeMs, ctimeMs } = await stat(path);
        entries.push({ key, name, size, writtenAt: mtimeMs, changedAt: ctimeMs });
      }
    }
    for (const { key, name, size, writtenAt } of entries.sort(
      (a, b) => a.writtenAt - b.writtenAt || b.changedAt - a.changedAt,
    )) {
      if (this.entries.has(key)) {
        await removeFile(join(directory, name));
        continue;
      }
      this.entries.set(key, { name, size, writtenAt });
      this.index.track(key);
      this.totalBytes += size;
      this.lastWrite = writtenAt;
    }
    await this.evict(directory, 0);
  }

  private enqueue<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(run);
    this.queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private forget(key: string, entry: CacheEntry): void {
    this.revision = randomUUID();
    this.entries.delete(key);
    this.totalBytes -= entry.size;
    this.index.forget(key);
  }

  private async evict(directory: string, incomingBytes: number, replacingKey?: string): Promise<void> {
    for (const [key, entry] of this.entries) {
      if (this.totalBytes + incomingBytes <= this.config.maxBytes) {
        break;
      }
      if (key === replacingKey) {
        continue;
      }
      await removeCacheFile(directory, entry.name);
      this.forget(key, entry);
    }
  }

  private async readFileForKey(key: string) {
    const { directory } = this.config;
    const entry = this.entries.get(key);
    if (!directory || !entry) {
      return undefined;
    }
    try {
      return await readFile(join(directory, entry.name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      this.forget(key, entry);
    }
  }

  private async verifiedBytes(key: string) {
    const bytes = await this.readFileForKey(key);
    return bytes && this.index.verify(key, bytes) ? bytes : undefined;
  }

  private read(key: string) {
    return this.enqueue(() => this.verifiedBytes(key));
  }

  private async matches(key: string, digest: string) {
    const bytes = await this.readFileForKey(key);
    if (!bytes || createHash("sha256").update(bytes).digest("hex") !== digest) {
      return false;
    }
    if (this.index.file(key)?.digest !== digest) {
      this.index.write(key, bytes);
    }
    return true;
  }

  private async checkItem({ resource, digest, manifest }: BookItem) {
    if (resource.kind !== "page") {
      const path = imageCachePath(resource);
      if (!path) {
        return undefined;
      }
      const gallery =
        resource.kind === "cover" && resource.galleryHref ? cacheRules.address(resource.galleryHref) : undefined;
      if (
        resource.kind === "cover" &&
        resource.galleryHref !== undefined &&
        (!gallery || gallery.site !== resource.site || gallery.page || gallery.fullComments)
      ) {
        return undefined;
      }
      if (!(await this.matches(path.key, digest))) {
        return false;
      }
      if (gallery) {
        this.index.setCover(`${gallery.site}/gallery/${gallery.galleryId}`, path.key);
      } else if (resource.kind === "thumbnail" && resource.indexes) {
        this.index.setIndexes(path.key, resource.indexes);
      }
      return true;
    }
    const path = pageCachePath(resource.pageHref);
    if (!path || Boolean(path.thumbnails) !== Boolean(manifest)) {
      return undefined;
    }
    if (path.thumbnails && manifest && !(await this.matches(path.thumbnails, manifest))) {
      return false;
    }
    return this.matches(path.name, digest);
  }

  checkBook(items: BookItem[]) {
    return this.enqueue(async () => {
      if (!this.config.directory) {
        return { status: 404 };
      }
      const missing: number[] = [];
      for (const [index, item] of items.entries()) {
        const matches = await this.checkItem(item);
        if (matches === undefined) {
          return { status: 400 };
        }
        if (!matches) {
          missing.push(index);
        }
      }
      return { status: 200, missing, revision: this.revision };
    });
  }

  private async verifiedFile(key: string, page?: number) {
    const { directory } = this.config;
    const entry = this.entries.get(key);
    if (!directory || !entry) {
      return undefined;
    }
    try {
      const file = await stat(join(directory, entry.name));
      if (file.size !== entry.size || !file.size || file.size > (page ? maxCachedPageBytes : maxCachedImageBytes)) {
        return undefined;
      }
      if (file.ctimeMs !== entry.verifiedAt) {
        const bytes = await this.verifiedBytes(key);
        if (!bytes) {
          return undefined;
        }
        if (page) {
          const snapshot = decodeCachedPage(bytes);
          if (
            snapshot?.page.kind !== "reader" ||
            snapshot.page.index !== page ||
            pageCachePath(snapshot.url)?.name !== key
          ) {
            return undefined;
          }
          entry.readerTotal = snapshot.page.total;
        } else if (!cachedImageExtension(bytes)) {
          return undefined;
        }
        entry.verifiedAt = file.ctimeMs;
      }
      return entry;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
      this.forget(key, entry);
      return undefined;
    }
  }

  inventory(href: string, scope: BookScope) {
    return this.enqueue(async () => {
      const gallery = galleryKey(href);
      if (!gallery) {
        return { status: 400 };
      }
      if (!this.config.directory) {
        return { status: 404 };
      }
      const inventory = await bookInventory(
        {
          index: this.index,
          read: (key) => this.verifiedBytes(key),
          readerTotal: async (key, page) => (await this.verifiedFile(key, page))?.readerTotal,
          image: async (key) => Boolean(await this.verifiedFile(key)),
        },
        gallery,
        scope,
      );
      return { status: 200, inventory, revision: this.revision };
    });
  }

  private async coverKey(gallery: string) {
    const bytes = await this.verifiedBytes(gallery + "/gallery.json");
    const entry = bytes && decodeCachedPage(bytes);
    if (entry?.page.kind === "gallery" && entry.page.cover) {
      const key = await cacheRules.imageKey(entry.page.cover).catch(() => undefined);
      if (key) {
        return gallery.split("/")[0] + "/cover/" + key;
      }
    }
  }

  clearBook(href: string, scope: BookScope, revision: string) {
    return this.enqueue(async () => {
      const gallery = galleryKey(href);
      const { directory } = this.config;
      if (!gallery || !directory) {
        return { status: gallery ? 404 : 400 };
      }
      if (revision !== this.revision) {
        return { status: 409 };
      }
      const keys = [...this.index.keys(gallery)].filter((key) =>
        scope === "all" ? true : key.endsWith(".json") === (scope === "pages"),
      );
      if (scope !== "pages") {
        const covers = new Set([this.index.cover(gallery), await this.coverKey(gallery)]);
        for (const cover of covers) {
          if (cover && !this.index.hasOtherOwner(cover, gallery)) {
            keys.unshift(cover);
          }
        }
      }
      this.revision = randomUUID();
      for (const key of keys) {
        const entry = this.entries.get(key);
        if (entry) {
          await removeCacheFile(directory, entry.name);
          this.forget(key, entry);
        }
      }
      if (scope !== "pages") {
        this.index.detachCover(gallery);
      }
      return { status: 200, cleared: true };
    });
  }

  async get(resource: Parameters<typeof imageCachePath>[0]) {
    const path = imageCachePath(resource);
    const bytes = path && (await this.read(path.key));
    const type = bytes && cachedImageType(cachedImageExtension(bytes) ?? "");
    return bytes && type ? { bytes, type } : undefined;
  }

  getPage(href: string) {
    const path = pageCachePath(href);
    return path && this.read(path.name);
  }

  put(resource: Parameters<typeof imageCachePath>[0], bytes: Uint8Array, replace = false): Promise<number> {
    if (!this.config.directory) {
      return Promise.resolve(404);
    }
    if (bytes.length > Math.min(this.config.maxBytes, maxCachedImageBytes)) {
      return Promise.resolve(413);
    }
    const path = imageCachePath(resource);
    if (!path?.stem) {
      return Promise.resolve(400);
    }
    const extension = cachedImageExtension(bytes);
    return extension ? this.write(path.key, path.stem + "." + extension, bytes, replace) : Promise.resolve(415);
  }

  async putPage(href: string, bytes: Uint8Array): Promise<number> {
    if (bytes.length > maxCachedPageBytes) {
      return 413;
    }
    const path = pageCachePath(href);
    const page = decodeCachedPage(bytes);
    if (
      !path ||
      !page ||
      pageCachePath(page.url)?.name !== path.name ||
      (page.page.kind === "reader" ? page.page.index !== path.address.page : path.address.page !== undefined)
    ) {
      return 400;
    }
    if (bytes.length > this.config.maxBytes) {
      return 413;
    }
    if (page.page.kind === "reader") {
      return this.write(path.name, path.name, bytes, true);
    }
    const { snapshot, manifest } = await encodeCacheFiles(page, cacheRules);
    if (snapshot.byteLength > Math.min(maxCachedPageBytes, this.config.maxBytes)) {
      return 413;
    }
    if (path.thumbnails && manifest) {
      const status = await this.write(path.thumbnails, path.thumbnails, manifest, true);
      if (status !== 200) {
        return status;
      }
    }
    return this.write(path.name, path.name, snapshot, true);
  }

  private write(key: string, name: string, bytes: Uint8Array, replace: boolean): Promise<number> {
    return this.enqueue(async () => {
      const { directory, maxBytes } = this.config;
      if (!directory) {
        return 404;
      }
      if (bytes.length > maxBytes) {
        return 413;
      }
      const previous = this.entries.get(key);
      if (previous && !replace) {
        return 200;
      }

      const path = join(directory, name);
      const folder = dirname(path);
      const temporary = join(folder, ".better-eh-" + randomUUID() + ".tmp");
      const writtenAt = previous?.writtenAt ?? Math.max(Date.now(), Math.ceil(this.lastWrite) + 1);
      await mkdir(folder, { recursive: true, mode: 0o700 });
      try {
        await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
        await utimes(temporary, writtenAt / 1000, writtenAt / 1000);
        await this.evict(directory, bytes.length - (previous?.size ?? 0), key);
        await rename(temporary, path);
      } finally {
        await removeFile(temporary);
      }
      this.revision = randomUUID();
      this.entries.set(key, { name, size: bytes.length, writtenAt });
      this.totalBytes += bytes.length - (previous?.size ?? 0);
      this.lastWrite = Math.max(this.lastWrite, writtenAt);
      this.index.write(key, bytes);
      if (key.endsWith("/gallery.json")) {
        const gallery = key.slice(0, -"/gallery.json".length);
        const cover = await this.coverKey(gallery);
        if (cover && this.index.file(cover)) {
          this.index.setCover(gallery, cover);
        }
      }
      if (previous && previous.name !== name) {
        await removeFile(join(directory, previous.name));
      }
      return 200;
    });
  }
}
