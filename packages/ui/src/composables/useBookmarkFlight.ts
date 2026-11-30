import { shallowRef, type Ref } from "vue";
import { getBookmarkOrigin, getFlightCenter } from "../utils/flight-geometry";
import { useIconFlight } from "./useIconFlight";

/**
 * 为稍后阅读操作提供动画，终点可以是侧栏或提示。
 *
 * @param app 承载 Better EH 内容的滚动根元素。
 * @param reducedMotion 系统是否要求减少动画。
 * @return 生成书签反馈动画和定位动画终点所用的方法。
 */
export function useBookmarkFlight(app: Readonly<Ref<HTMLElement | null>>, reducedMotion: Readonly<Ref<boolean>>) {
  const token = shallowRef<HTMLElement | null>(null);
  const noticeDestination = shallowRef<HTMLElement | null>(null);
  const { cancel, fly } = useIconFlight(token, reducedMotion);

  function sidebarDestination(): Element | undefined {
    const sidebar = app.value?.querySelector(".site-sidebar");
    const icon = sidebar?.querySelector("[data-section='later'] svg");
    if (!sidebar || !icon) {
      return undefined;
    }
    const point = getFlightCenter(icon);
    const { top, bottom } = sidebar.getBoundingClientRect();
    if (point && point.y >= top && point.y <= bottom) {
      return icon;
    }
  }

  function flyToNotice(start: ReturnType<typeof getBookmarkOrigin>): boolean {
    return fly(start, noticeDestination.value ?? undefined);
  }

  return { cancel, fly, flyToNotice, sidebarDestination, token, noticeDestination };
}
