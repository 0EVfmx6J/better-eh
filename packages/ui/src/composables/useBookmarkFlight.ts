import { useTemplateRef, type Ref } from "vue";
import { flightCenter, useIconFlight } from "./useIconFlight";

/**
 * 取书签按钮图标的位置，作为稍后阅读反馈动画的起点。
 *
 * @param source 用户操作的书签控件，可能为空。
 * @return 能取到图标位置时返回中心坐标，否则返回空值。
 */
export function bookmarkOrigin(source: EventTarget | null) {
  if (source instanceof HTMLElement) {
    return flightCenter(source.querySelector("svg") ?? source);
  }
}

/**
 * 为稍后阅读操作提供动画，终点可以是侧栏或提示。
 *
 * @param app 承载 Better EH 内容的滚动根元素。
 * @param reducedMotion 系统是否要求减少动画。
 * @return 生成书签反馈动画和定位动画终点所用的方法。
 */
export function useBookmarkFlight(app: Readonly<Ref<HTMLElement | null>>, reducedMotion: Readonly<Ref<boolean>>) {
  const token = useTemplateRef<HTMLElement>("bookmarkFlight");
  const noticeDestination = useTemplateRef<HTMLElement>("bookmarkNoticeDestination");
  const { cancel, fly } = useIconFlight(token, reducedMotion);

  function sidebarDestination(): Element | undefined {
    const sidebar = app.value?.querySelector(".site-sidebar");
    const icon = sidebar?.querySelector("[data-section='later'] svg");
    if (!sidebar || !icon) {
      return undefined;
    }
    const point = flightCenter(icon);
    const { top, bottom } = sidebar.getBoundingClientRect();
    if (point && point.y >= top && point.y <= bottom) {
      return icon;
    }
  }

  function flyToNotice(start: ReturnType<typeof bookmarkOrigin>): boolean {
    return fly(start, noticeDestination.value ?? undefined);
  }

  return { cancel, fly, flyToNotice, sidebarDestination };
}
