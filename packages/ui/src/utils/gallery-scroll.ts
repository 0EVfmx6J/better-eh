import type { InjectionKey, Ref, ShallowRef } from "vue";
import type { GalleryResizePosition, GalleryScrollAnchor, GalleryScrollPosition } from "./types/gallery-scroll";

/**
 * 让画廊虚拟列表与其容器共享缩放校正状态。
 */
export const galleryResizePositionKey: InjectionKey<ShallowRef<GalleryResizePosition | undefined>> =
  Symbol("gallery resize position");

/**
 * 让画廊分组取得滚动容器、历史恢复位置和回到顶部状态。
 */
export const galleryViewportKey: InjectionKey<{
  /**
   * 承载阅读内容或列表的滚动元素。
   */
  viewport: Readonly<Ref<HTMLElement | null>>;
  /**
   * 当前需要恢复的画廊滚动位置。
   */
  restoration: Readonly<Ref<GalleryScrollAnchor | undefined>>;
  /**
   * 是否正在执行返回顶部操作。
   */
  returningToTop: Readonly<Ref<boolean>>;
}> = Symbol("gallery viewport");

/**
 * 读取当前滚动高度，优先用触发导航或正在显示的画廊卡片作为锚点。
 *
 * @param viewport 用于读取滚动位置的容器。
 * @param source 触发导航的卡片或控件，用于优先确定锚点。
 * @return 当前纵向滚动高度及可以定位的画廊锚点。
 */
export function captureScrollPosition(
  viewport: HTMLElement | null,
  source?: EventTarget | null,
): GalleryScrollPosition {
  return { scrollTop: viewport?.scrollTop ?? 0, anchor: viewport ? captureGalleryAnchor(viewport, source) : undefined };
}

function captureGalleryAnchor(viewport: HTMLElement, source?: EventTarget | null): GalleryScrollAnchor | undefined {
  const clicked = source instanceof HTMLElement ? source.closest<HTMLElement>("[data-gallery-href]") : null;
  if (!viewport.scrollTop && !clicked) {
    return;
  }
  const bounds = viewport.getBoundingClientRect();
  const visibleTop = Math.max(bounds.top, viewport.querySelector(".masthead")?.getBoundingClientRect().bottom ?? 0);
  const isVisible = (card: HTMLElement) => {
    const { top, bottom } = card.getBoundingClientRect();
    return bottom > visibleTop && top < bounds.bottom;
  };
  const card =
    clicked && viewport.contains(clicked) && isVisible(clicked)
      ? clicked
      : Array.from(viewport.querySelectorAll<HTMLElement>("[data-gallery-href]")).find(isVisible);
  const href = card?.dataset.galleryHref;
  const group = card?.closest<HTMLElement>("[data-gallery-group]")?.dataset.galleryGroup;
  if (card && href && group) {
    return { href, group, offset: card.getBoundingClientRect().top - bounds.top };
  }
}
