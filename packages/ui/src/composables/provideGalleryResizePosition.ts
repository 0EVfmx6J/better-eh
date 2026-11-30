import { useEventListener } from "@vueuse/core";
import { inject, provide, shallowRef } from "vue";
import { galleryResizePositionKey, galleryViewportKey } from "../utils/gallery-scroll";
import type { GalleryResizePosition } from "../utils/types/gallery-scroll";

/**
 * 让同一画廊列表里的虚拟分组共享缩放前的滚动锚点。
 *
 * @return 不返回值，向下层组件提供共享的滚动锚点。
 */
export function provideGalleryResizePosition(): void {
  const viewport = inject(galleryViewportKey)?.viewport;
  const resizePosition = shallowRef<GalleryResizePosition>();
  provide(galleryResizePositionKey, resizePosition);
  useEventListener(
    () => viewport?.value,
    "scroll",
    () => {
      const scroll = viewport?.value;
      const top = resizePosition.value?.scrollTop;
      if (!scroll || top === undefined || Math.abs(scroll.scrollTop - top) <= 1) {
        return;
      }
      // 视口变高时，浏览器可能在布局更新前就缩小底部能达到的滚动位置。
      const clampedTop = Math.min(top, Math.max(0, scroll.scrollHeight - scroll.clientHeight));
      if (Math.abs(scroll.scrollTop - clampedTop) > 1) {
        resizePosition.value = undefined;
      }
    },
    { passive: true },
  );
}
