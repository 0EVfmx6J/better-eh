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
 * @return 接收资源键、体积和写入任务的调度函数。
 */
export function createCacheWrites() {
  const pending = new Map<string, CacheWrite>();
  const active = new Set<string>();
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
      active.add(key);
      void Promise.resolve()
        .then(task.write)
        .catch(() => undefined)
        .finally(() => {
          active.delete(key);
          bytes -= task.bytes;
          drain();
        });
    }
  }

  return (key: string, size: number, write: () => Promise<void>): void => {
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
  };
}
