import type { NavigationState } from "./types/navigation-history";

/**
 * 读取 Better EH 放在当前浏览器历史条目里的导航状态。
 *
 * @return 当前历史记录的状态，未保存过时返回空值。
 */
export function readNavigationState(): NavigationState | null {
  return history.state;
}
