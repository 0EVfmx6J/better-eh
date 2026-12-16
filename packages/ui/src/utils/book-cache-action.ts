import { Check, Clock3, CloudCheck, CloudUpload, Download, Pause, Play, RotateCw, X } from "@lucide/vue";
import type { BookTask } from "../stores/types/book-cache";

const actions = {
  partial: { label: "补齐缓存", icon: Download },
  queued: { label: "取消排队", icon: Clock3 },
  saving: { label: "暂停缓存", icon: Pause },
  paused: { label: "继续缓存", icon: Play },
  failed: { label: "重试缓存", icon: RotateCw },
  complete: { label: "已缓存", icon: Check },
};
const syncActions = {
  ...actions,
  saving: { label: "暂停同步", icon: Pause },
  paused: { label: "继续同步", icon: Play },
  failed: { label: "重试同步", icon: RotateCw },
  complete: { label: "校验并补齐", icon: CloudUpload },
};

/**
 * 根据整本任务和同步阶段选择当前可执行的操作。
 *
 * @param current 当前画廊任务，首次缓存时为空。
 * @param remote 本机已完成且启用了服务器缓存。
 * @return 按钮文案与对应图标。
 */
export function bookAction(current: BookTask | undefined, remote: boolean) {
  if (!current) {
    return { label: "整本缓存", icon: Download };
  }
  if (current.selection && current.status === "saving") {
    return { label: "停止选页缓存", icon: X };
  }
  if (remote && current.status === "complete" && current.server?.phase === "verified") {
    return { label: "重新校验", icon: CloudCheck };
  }
  return (remote ? syncActions : actions)[current.status];
}
