import { Check, Clock3, CloudCheck, CloudUpload, Download, Pause, Play, RotateCw, X } from "@lucide/vue";
import { t } from "../i18n";
import type { BookTask } from "../stores/types/book-cache";

const actions = {
  partial: { label: "cache.action.fill", icon: Download },
  queued: { label: "cache.action.unqueue", icon: Clock3 },
  saving: { label: "cache.action.pause", icon: Pause },
  paused: { label: "cache.action.resume", icon: Play },
  failed: { label: "cache.action.retry", icon: RotateCw },
  complete: { label: "cache.status.cached", icon: Check },
} as const;
const syncActions = {
  ...actions,
  saving: { label: "cache.action.pauseSync", icon: Pause },
  paused: { label: "cache.action.resumeSync", icon: Play },
  failed: { label: "cache.action.retrySync", icon: RotateCw },
  complete: { label: "cache.action.verifyAndFill", icon: CloudUpload },
} as const;

/**
 * 根据整本任务和同步阶段选择当前可执行的操作。
 *
 * @param current 当前画廊任务，首次缓存时为空。
 * @param remote 本机已缓存整本且启用同步，或当前正校验、补传本机资源。
 * @return 按钮文案与对应图标。
 */
export function bookAction(current: BookTask | undefined, remote: boolean) {
  if (!current) {
    return { label: t("cache.library.title"), icon: Download };
  }
  if (current.selection && current.status === "saving") {
    return { label: t("cache.selection.stop"), icon: X };
  }
  if (remote && current.status === "complete" && current.server?.phase === "verified") {
    return { label: t("cache.action.recheck"), icon: CloudCheck };
  }
  const { label, icon } = (remote ? syncActions : actions)[current.status];
  return { label: t(label), icon };
}
