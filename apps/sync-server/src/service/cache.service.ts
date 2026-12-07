import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, rmdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import type { Thumbnail } from "@better-eh/core";
import { cachedImageExtension, cachedImageType, maxCachedImageBytes } from "@better-eh/core/image-cache";
import { decodeCachedPage, maxCachedPageBytes } from "@better-eh/core/page-cache";
import { imageCacheConfigToken, type resolveImageCacheConfig } from "../config/image-cache.ts";
import { cacheRules } from "../sites.ts";
import { cacheFileKey, imageCachePath, pageCachePath } from "./cache-path.ts";

interface CacheEntry {
  // 缓存根目录内的相对文件名。
  name: string;
  // 已保存的图片字节数。
  size: number;
  // 文件的写入时间，替换时保留淘汰顺序。
  writtenAt: number;
}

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
    if (entry.isDirectory()) {
      yield* cacheFiles(root, name);
    }
    if (entry.isFile()) {
      yield name;
    }
  }
}

async function cacheThumbnails(thumbnails: Thumbnail[]) {
  return Promise.all(
    thumbnails.map(async (thumbnail) => {
      const image = typeof thumbnail?.image === "string" ? URL.parse(thumbnail.image) : null;
      const imageKey = image && /^https?:$/.test(image.protocol) ? await cacheRules.imageKey(image.href) : undefined;
      return { ...thumbnail, imageKey };
    }),
  );
}

@Injectable()
// 串行处理图片与页面缓存，以写入顺序管理共用容量。
export class CacheService implements OnModuleInit {
  private readonly entries = new Map<string, CacheEntry>();
  private totalBytes = 0;
  private lastWrite = 0;
  private queue = Promise.resolve();

  constructor(@Inject(imageCacheConfigToken) private readonly config: ReturnType<typeof resolveImageCacheConfig>) {}

  async onModuleInit(): Promise<void> {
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
    this.entries.delete(key);
    this.totalBytes -= entry.size;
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

  private read(key: string) {
    return this.enqueue(async () => {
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
    const thumbnails = await cacheThumbnails(page.page.thumbnails);
    const snapshot = new TextEncoder().encode(JSON.stringify({ ...page, page: { ...page.page, thumbnails } }));
    if (snapshot.byteLength > Math.min(maxCachedPageBytes, this.config.maxBytes)) {
      return 413;
    }
    if (path.thumbnails) {
      const manifest = new TextEncoder().encode(JSON.stringify({ url: page.url, thumbnails }));
      await this.write(path.thumbnails, path.thumbnails, manifest, true);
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
      this.entries.set(key, { name, size: bytes.length, writtenAt });
      this.totalBytes += bytes.length - (previous?.size ?? 0);
      this.lastWrite = Math.max(this.lastWrite, writtenAt);
      if (previous && previous.name !== name) {
        await removeFile(join(directory, previous.name));
      }
      return 200;
    });
  }
}
