import { defineStore } from "pinia";
import { shallowRef } from "vue";
import type { BackupInput, BackupProgress, ServerBackup } from "@better-eh/core";

/**
 * 在增强界面内切换路由时保留备份任务与进度。
 *
 * @return 当前传输及控制方法。
 */
export const useBackupStore = defineStore("backup", () => {
  const running = shallowRef(false);
  const progress = shallowRef<BackupProgress>();
  const result = shallowRef<"busy" | "failed" | "unavailable" | "exported" | "imported">();
  const cancellable = shallowRef(false);
  let controller: AbortController | undefined;
  async function start(transfer: ServerBackup, input?: BackupInput) {
    if (running.value) {
      return;
    }
    controller = new AbortController();
    const { signal } = controller;
    running.value = true;
    cancellable.value = true;
    result.value = undefined;
    progress.value = { phase: input ? "upload" : "prepare", done: 0, total: input?.file.size ?? 0 };
    try {
      await transfer(
        input,
        (next) => {
          progress.value = next;
          if (input && next.phase === "validate") {
            cancellable.value = false;
          }
        },
        signal,
      );
      result.value = input ? "imported" : "exported";
    } catch (error) {
      if (!signal.aborted && !(error instanceof Error && error.name === "AbortError")) {
        const reason = error instanceof Error ? error.message : "";
        result.value = reason === "busy" || reason === "unavailable" ? reason : "failed";
      }
    } finally {
      running.value = false;
      progress.value = undefined;
      controller = undefined;
    }
  }
  function cancel() {
    if (cancellable.value) {
      cancellable.value = false;
      controller?.abort();
    }
  }
  return { start, cancel, running, cancellable, progress, result };
});
