import type { BookProgress } from "@better-eh/core";
import { t, listText } from "../i18n";
import type { BookTask } from "../stores/types/book-cache";

/**
 * 判断本机任务是否占用队列，包括正在同步的整本或选页任务。
 *
 * @param task 当前任务。
 * @return 正排队或执行时返回真。
 */
export function isBookBusy(task?: BookTask): boolean {
  return task?.status === "queued" || task?.status === "saving";
}

/**
 * 首次校验期间没有计数，再次校验时可以继续展示上次的结果。
 *
 * @param server 当前服务器进度。
 * @return 可显示的计数，未知时返回空值。
 */
export function serverCounts(server: BookTask["server"]) {
  return server?.phase === "checking" && !server.checkedAt ? undefined : server;
}

/**
 * 整本任务的本机状态文案。
 */
export const bookStatus = {
  partial: "cache.status.partial",
  queued: "cache.status.queued",
  saving: "cache.status.caching",
  paused: "cache.status.paused",
  failed: "cache.status.failed",
  complete: "cache.status.cached",
} as const;
const phases = {
  partial: "cache.status.partialCheck",
  failed: "cache.status.syncFailed",
  checking: "cache.status.checking",
  uploading: "cache.status.uploading",
  verifying: "cache.status.verifying",
  verified: "cache.status.verified",
} as const;

/**
 * 根据本机任务与服务器阶段生成状态说明。
 *
 * @param task 正在展示的整本任务。
 * @return 包含补传数量的服务器进度提示。
 */
export function serverStatus(task: BookTask) {
  const { server, progress } = task;
  if (progress?.complete) {
    if (task.status === "failed") {
      return t("cache.status.syncFailed");
    }
    if (task.status === "queued" || task.status === "paused") {
      return t(bookStatus[task.status]);
    }
  }
  if (server?.phase === "uploading" && server.upload) {
    const { sent, total } = server.upload;
    return `${t("cache.status.uploading")} ${sent}/${total}`;
  }
  if (
    server?.phase === "partial" &&
    !server.details &&
    !server.readers &&
    !server.images &&
    !server.thumbnails &&
    !server.cover
  ) {
    return t("cache.status.empty");
  }
  return server ? t(phases[server.phase]) : t("cache.status.pendingCheck");
}

function pageNumbers(indexes: number[]) {
  const first = listText(indexes.slice(0, 8).map(String));
  return indexes.length > 8
    ? t("cache.skipped.pages", { first, count: indexes.length })
    : t("common.page.number", { page: first });
}

/**
 * 折叠时优先显示校验失败，其次合并同一页的预览和正文失败。
 *
 * @param task 正在展示的整本任务。
 * @param refreshError 最近一次手动校验的错误。
 * @return 折叠面板中的短提示。
 */
export function summaryWarning(task: BookTask, refreshError: string) {
  const { progress, server } = task;
  if (refreshError) {
    return t("cache.progress.refreshFailed");
  }
  if (task.error || server?.phase === "failed") {
    return server?.phase === "failed" || progress?.complete ? t("cache.status.syncFailed") : t("cache.status.failed");
  }
  const missing = progress?.skipped;
  if (!missing) {
    return "";
  }
  const pages = new Set([...missing.pages, ...missing.thumbnails]).size;
  const items = [
    pages ? t("common.page.count", { count: pages }) : "",
    missing.cover ? t("cache.resource.cover") : "",
  ].filter(Boolean);
  return items.length ? t("cache.skipped.summary", { items: listText(items) }) : "";
}

/**
 * 列出整本任务跳过的阅读页、缩略图和封面。
 *
 * @param missing 尚未补回的资源。
 * @return 可展开查看的详细提示。
 */
export function skippedResources(missing: BookProgress["skipped"]) {
  if (!missing) {
    return "";
  }
  const items = [];
  if (missing.pages.length) {
    items.push(pageNumbers(missing.pages));
  }
  if (missing.thumbnails.length) {
    items.push(t("cache.skipped.thumbnails", { pages: pageNumbers(missing.thumbnails) }));
  }
  if (missing.cover) {
    items.push(t("cache.resource.cover"));
  }
  return items.length ? t("cache.skipped.details", { items: listText(items) }) : "";
}
