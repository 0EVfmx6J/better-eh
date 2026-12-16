import { bookResources, type BookScope } from "@better-eh/core";
import type { BookTask } from "../stores/types/book-cache";
import { displayTargets } from "./book-cache-counts";

/**
 * 按资源数量计算进度，服务器计入启用项，最终核对成功后才显示百分之百。
 *
 * @param task 画廊的缓存任务。
 * @param scope 服务器的校验范围，省略时计算本机进度。
 * @return 已保存资源占本次目标的百分比。
 */
export function bookPercent(task: BookTask, scope?: BookScope): number {
  const { progress, server } = task;
  const counts = scope ? server : progress;
  if (!progress || !counts) {
    return 0;
  }
  const target = displayTargets(task, scope);
  if (!target.readers && !target.images) {
    return 0;
  }
  if (scope ? server?.phase === "verified" : progress.complete) {
    return 100;
  }
  let total = Number(target.cover);
  let saved = Number(target.cover && counts.cover);
  for (const key of bookResources) {
    const amount = target[key];
    if (amount !== undefined) {
      // 已知页数的画廊至少有一个详情批次。
      total += amount || 1;
      saved += counts[key];
    }
  }
  return Math.min(99, Math.floor((saved * 100) / total));
}
