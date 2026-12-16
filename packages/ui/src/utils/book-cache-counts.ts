import { bookResources, bookTargets, type BookScope } from "@better-eh/core";
import type { BookTask } from "../stores/types/book-cache";

const labels = { details: "详情页", thumbnails: "缩略图", readers: "阅读页", images: "正文图片" };

/**
 * 计算界面应展示的本机或服务器目标。旧记录缺少总数时，借用另一端的已知数量。
 *
 * @param task 当前画廊缓存任务。
 * @param scope 服务器的同步范围，缺省表示本机。
 * @return 每种资源的目标数量与封面要求。
 */
export function displayTargets(task: BookTask, scope?: BookScope) {
  const { progress, server } = task;
  const inventory = server?.inventory;
  const pages = progress?.gallery.pages || task.gallery.pages;
  const batches = progress?.batches;
  const hasCover = Boolean(inventory?.hasCover || progress?.gallery.cover);
  return bookTargets(
    {
      pages: (scope && inventory?.pages) || pages || inventory?.pages || 0,
      batches: (scope && inventory?.batches) || batches || inventory?.batches || 0,
      hasCover,
    },
    scope,
  );
}

/**
 * 生成本机与服务器对照表，保留未校验和未启用两种情况的占位符。
 *
 * @param task 要显示的缓存任务。
 * @param scope 服务器启用的资源范围。
 * @return 当前启用的资源明细行。
 */
export function bookCacheCounts(task: BookTask, scope?: BookScope) {
  const { progress, server } = task;
  const local = displayTargets(task);
  const remote = scope && displayTargets(task, scope);
  const checking = server?.phase === "checking";
  const rows = bookResources.map((key) => ({
    label: labels[key],
    local: `${progress?.[key] ?? 0}/${local[key] || "—"}`,
    remote:
      server && remote?.[key] !== undefined && (!checking || server.checkedAt)
        ? `${server[key]}/${remote[key] || "—"}`
        : "—",
  }));
  if (scope && local.cover) {
    rows.push({
      label: "封面",
      local: progress?.cover ? "1/1" : "0/1",
      remote: !remote?.cover || !server || checking ? "—" : server.cover ? "1/1" : "0/1",
    });
  }
  return rows;
}
