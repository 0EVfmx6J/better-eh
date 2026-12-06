import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Inject, Injectable, type OnModuleInit } from "@nestjs/common";
import { cachedImageExtension, cachedImageType, maxCachedImageBytes } from "@better-eh/core/image-cache";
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
// 在单实例内串行处理缓存访问，以写入顺序管理容量。
export class ImageCacheService implements OnModuleInit {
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
      const match = /^(\d{1,15})-([a-f0-9]{64})\.(jpg|png|gif|webp|avif)$/.exec(file.name);
      if (!match?.[1] || !match[2]) {
        continue;
      }
      const { size } = await stat(path);
      entries.push({ sequence: Number(match[1]), key: match[2], name: file.name, size });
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

  get(key: string) {
    return this.enqueue(async () => {
      const { directory } = this.config;
      const entry = this.entries.get(key);
      if (!directory || !entry) {
        return undefined;
      }
      try {
        const bytes = await readFile(join(directory, entry.name));
        // 恢复后的图片可能采用不同格式，以当前文件内容为准。
        const type = cachedImageType(cachedImageExtension(bytes) ?? "");
        return type ? { bytes, type } : undefined;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
        this.forget(key, entry);
      }
    });
  }

  put(key: string, bytes: Uint8Array, replace = false): Promise<number> {
    return this.enqueue(async () => {
      const { directory, maxBytes } = this.config;
      if (!directory) {
        return 404;
      }
      if (bytes.length > Math.min(maxCachedImageBytes, maxBytes)) {
        return 413;
      }
      const extension = cachedImageExtension(bytes);
      if (!extension) {
        return 415;
      }
      const previous = this.entries.get(key);
      if (previous && !replace) {
        return 200;
      }

      const name = previous?.name ?? ++this.lastSequence + "-" + key + "." + extension;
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
