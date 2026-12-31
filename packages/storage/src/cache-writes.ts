const limit = 64;
const byteLimit = 48 * 1024 * 1024;
const concurrency = 3;

interface CacheWrite {
  /**
   * 这次写入要保留的缓存字节数。
   */
  bytes: number;
  /**
   * 将缓存写入远端的任务。
   */
  write: () => Promise<void>;
}

/**
 * 限制待写缓存的容量和并发，同一资源的写入按顺序执行。
 *
 * @return 写入调度和等待指定资源写完的操作。
 */
export function createCacheWrites() {
  const pending = new Map<string, CacheWrite>();
  const active = new Map<string, Promise<void>>();
  let bytes = 0;

  function drain(): void {
    for (const [key, task] of pending) {
      if (active.size >= concurrency) {
        break;
      }
      if (active.has(key)) {
        continue;
      }
      pending.delete(key);
      const result = Promise.resolve()
        .then(task.write)
        .catch(() => undefined)
        .finally(() => {
          active.delete(key);
          bytes -= task.bytes;
          drain();
        });
      active.set(key, result);
    }
  }

  function enqueue(key: string, size: number, write: () => Promise<void>): void {
    const previous = pending.get(key);
    if (previous) {
      bytes -= previous.bytes;
      pending.delete(key);
    }
    if (pending.size >= limit || bytes + size > byteLimit) {
      return;
    }
    bytes += size;
    pending.set(key, { bytes: size, write });
    drain();
  }

  async function settle(matches: (key: string) => boolean) {
    // 清理前等同一画廊的旧回填结束，避免清除后又收到旧内容。
    while ([...pending.keys(), ...active.keys()].some(matches)) {
      await Promise.race(active.values());
    }
  }

  return { enqueue, settle };
}
