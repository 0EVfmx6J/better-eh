import type { BookProgress } from "@better-eh/core";
import type { BookTask } from "../stores/types/book-cache";

/**
 * 整本任务的本机状态文案。
 */
export const bookStatus = {
  partial: "部分缓存",
  queued: "排队中",
  saving: "缓存中",
  paused: "已暂停",
  failed: "缓存失败",
  complete: "已缓存",
};
const phases = {
  partial: "已校验部分缓存",
  failed: "同步失败",
  checking: "校验中",
  uploading: "补传中",
  verifying: "复核中",
  verified: "已校验",
};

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
      return "同步失败";
    }
    if (task.status === "queued" || task.status === "paused") {
      return bookStatus[task.status];
    }
  }
  if (server?.phase === "uploading" && server.upload) {
    const { sent, total } = server.upload;
    return `补传中 ${sent}/${total}`;
  }
  if (
    server?.phase === "partial" &&
    !server.details &&
    !server.readers &&
    !server.images &&
    !server.thumbnails &&
    !server.cover
  ) {
    return "暂无缓存";
  }
  return server ? phases[server.phase] : "待校验";
}

function pageNumbers(indexes: number[]) {
  const first = indexes.slice(0, 8).join("、");
  return indexes.length > 8 ? `第 ${first} 页等 ${indexes.length} 页` : `第 ${first} 页`;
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
    return "刷新失败";
  }
  if (task.error || server?.phase === "failed") {
    return server?.phase === "failed" || progress?.complete ? "同步失败" : "缓存失败";
  }
  const missing = progress?.skipped;
  if (!missing) {
    return "";
  }
  const pages = new Set([...missing.pages, ...missing.thumbnails]).size;
  const items = [pages ? `${pages} 页` : "", missing.cover ? "封面" : ""].filter(Boolean);
  return items.length ? `已跳过 ${items.join("和")}` : "";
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
    items.push(pageNumbers(missing.thumbnails) + "的缩略图");
  }
  if (missing.cover) {
    items.push("封面");
  }
  return items.length ? `已跳过${items.join("、")}，可稍后补齐。` : "";
}
