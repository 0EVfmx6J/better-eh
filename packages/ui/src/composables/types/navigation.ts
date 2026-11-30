import type { QueuePosition } from "../../utils/types/navigation-history";

/**
 * 区分需要新增历史、恢复旧访问、刷新或在阅读器内移动的导航方式。
 */
export type NavigationMode =
  | "push"
  | "pop"
  | "replace"
  | "refresh"
  | "reader-start"
  | "gallery-start"
  | "reader-seek"
  | "queue-start"
  | "queue-chapter";

/**
 * 请求切换页面或定位阅读位置。
 *
 * @param url 目标地址，缺失时不执行导航。
 * @param mode 导航方式，默认新增一条浏览器历史。
 * @param index 跳页时的目标页码。
 * @param queue 需要切换到的阅读队列和章节。
 * @param source 触发导航的元素，保存滚动位置时优先以它为锚点。
 * @return 导航处理结束时完成的 Promise。
 */
export type Navigate = (
  url: string | undefined,
  mode?: NavigationMode,
  index?: number,
  queue?: QueuePosition,
  source?: EventTarget | null,
) => Promise<void>;
