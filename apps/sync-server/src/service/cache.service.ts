import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { cachedImageExtension, cachedImageType, maxCachedImageBytes } from "@better-eh/core/image-cache";
import { decodeCachedPage, maxCachedPageBytes } from "@better-eh/core/page-cache";
import { imageCacheConfigToken, type resolveImageCacheConfig } from "../config/image-cache.ts";

interface CacheEntry {
  // 写入序号、图片键和格式组成的磁盘文件名。
  name: string;
  // 已保存的图片字节数。
  size: number;
}

async function removeFile(path: string): Promise<void> {
  await unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") {
      throw error;
    }
  });
}

@Injectable()
// 串行处理图片与页面缓存，以写入顺序管理共用容量。
export class CacheService implements OnModuleInit {
  private readonly entries = new Map<string, CacheEntry>();
  private totalBytes = 0;
  private lastSequence = 0;
  private queue = Promise.resolve();

  constructor(@Inject(imageCacheConfigToken) private readonly config: ReturnType<typeof resolveImageCacheConfig>) {}

  async onModuleInit(): Promise<void> {
    const { directory } = this.config;
    if (!directory) {
      return;
    }
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const entries = [];
    for (const file of await readdir(directory, { withFileTypes: true })) {
      if (!file.isFile()) {
        continue;
      }
      const path = join(directory, file.name);
      if (/^\.better-eh-[a-f0-9-]{36}\.tmp$/.test(file.name)) {
        await removeFile(path);
        continue;
      }
      const match = /^(\d{1,15})-([a-f0-9]{64})\.(jpg|png|gif|webp|avif|json)$/.exec(file.name);
      if (!match?.[1] || !match[2]) {
        continue;
      }
      const { size } = await stat(path);
      const key = match[3] === "json" ? "page:" + match[2] : match[2];
      entries.push({ sequence: Number(match[1]), key, name: file.name, size });
    }
    for (const { sequence, key, name, size } of entries.sort((a, b) => a.sequence - b.sequence)) {
      if (this.entries.has(key)) {
        await removeFile(join(directory, name));
        continue;
      }
      this.entries.set(key, { name, size });
      this.totalBytes += size;
      this.lastSequence = sequence;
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
      await removeFile(join(directory, entry.name));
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

  async get(key: string) {
    const bytes = await this.read(key);
    // 恢复后的图片可能采用不同格式，以当前文件内容为准。
    const type = bytes && cachedImageType(cachedImageExtension(bytes) ?? "");
    return bytes && type ? { bytes, type } : undefined;
  }

  getPage(key: string) {
    return this.read("page:" + key);
  }

  put(key: string, bytes: Uint8Array, replace = false): Promise<number> {
    if (!this.config.directory) {
      return Promise.resolve(404);
    }
    if (bytes.length > Math.min(this.config.maxBytes, maxCachedImageBytes)) {
      return Promise.resolve(413);
    }
    const extension = cachedImageExtension(bytes);
    return extension ? this.write(key, key + "." + extension, bytes, replace) : Promise.resolve(415);
  }

  putPage(key: string, bytes: Uint8Array): Promise<number> {
    if (bytes.length > maxCachedPageBytes) {
      return Promise.resolve(413);
    }
    return decodeCachedPage(bytes) ? this.write("page:" + key, key + ".json", bytes, true) : Promise.resolve(400);
  }

  private write(key: string, filename: string, bytes: Uint8Array, replace: boolean): Promise<number> {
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

      const name = previous?.name ?? ++this.lastSequence + "-" + filename;
      const temporary = join(directory, ".better-eh-" + randomUUID() + ".tmp");
      try {
        await writeFile(temporary, bytes, { flag: "wx", mode: 0o600 });
        await this.evict(directory, bytes.length - (previous?.size ?? 0), key);
        await rename(temporary, join(directory, name));
      } finally {
        await removeFile(temporary);
      }
      this.entries.set(key, { name, size: bytes.length });
      this.totalBytes += bytes.length - (previous?.size ?? 0);
      return 200;
    });
  }
}
