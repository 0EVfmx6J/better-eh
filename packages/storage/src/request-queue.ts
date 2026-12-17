interface Job {
  /**
   * 在实际出队时读取，允许已排队的任务提级。
   */
  priority: () => number;
  /**
   * 任务结束后释放并发名额。
   */
  run: () => Promise<void>;
}

/**
 * 按前台需求调度读取任务。同一个优先级按入队顺序执行。
 *
 * @param limit 同时执行的任务上限。
 * @return 接受读取方法、优先级和取消信号的入队函数。
 */
export function createRequestQueue(limit: number) {
  const waiting = new Set<Job>();
  let running = 0;
  function drain() {
    while (running < limit && waiting.size) {
      let first: Job | undefined;
      for (const job of waiting) {
        if (!first || job.priority() < first.priority()) {
          first = job;
        }
      }
      if (!first) {
        return;
      }
      waiting.delete(first);
      running++;
      void first.run().finally(() => {
        running--;
        drain();
      });
    }
  }
  return function enqueue<T>(run: () => Promise<T>, priority: () => number = () => 1, signal?: AbortSignal) {
    return new Promise<T>((resolve, reject) => {
      signal?.throwIfAborted();
      const job: Job = {
        priority,
        async run() {
          signal?.removeEventListener("abort", cancel);
          try {
            resolve(await run());
          } catch (error) {
            reject(error);
          }
        },
      };
      function cancel() {
        if (waiting.delete(job)) {
          reject(signal?.reason);
        }
      }
      signal?.addEventListener("abort", cancel, { once: true });
      waiting.add(job);
      queueMicrotask(drain);
    });
  };
}
