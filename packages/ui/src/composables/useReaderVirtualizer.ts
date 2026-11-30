import type { Ref } from "vue";
import type { ReaderVirtualizerProps } from "./reader-virtualizer-types";
import { useReaderScrollPosition } from "./useReaderScrollPosition";
import { useReaderViewport } from "./useReaderViewport";
import { useReaderVirtualLayout } from "./useReaderVirtualLayout";

/**
 * 阅读器组件传给虚拟列表的布局、预加载和滚动状态。
 */
export type { ReaderVirtualizerProps } from "./reader-virtualizer-types";

/**
 * 按正文图片尺寸计算虚拟位置，并在跳页或恢复历史时对齐锚点。
 *
 * @param props 界面传入的阅读布局和预加载选项，详见对应类型。
 * @param framesElement 正文虚拟列表的根元素。
 * @param heightProbe 测量适屏模式最大图片高度使用的元素。
 * @param fitWidth 是否按容器宽度铺放正文图片。
 * @param showPage 阅读位置变化时接收章节和页码的回调。
 * @return 虚拟布局、大小测量以及跳到指定页的方法。
 */
export function useReaderVirtualizer(
  props: ReaderVirtualizerProps,
  framesElement: Readonly<Ref<HTMLElement | null>>,
  heightProbe: Readonly<Ref<HTMLElement | null>>,
  fitWidth: Readonly<Ref<boolean>>,
  showPage: (chapter: number, index: number) => void,
) {
  const viewport = useReaderViewport(props, framesElement, heightProbe, fitWidth);
  const layout = useReaderVirtualLayout(props, viewport);
  const { updateGeometry } = viewport.observe(layout);
  const position = useReaderScrollPosition(props, framesElement, viewport, layout, updateGeometry, showPage);
  return {
    rendered: layout.rendered,
    renderedBuffer: layout.renderedBuffer,
    totalHeight: layout.totalHeight,
    focusedPage: layout.focusedPage,
    recordImageSize: layout.recordImageSize,
    endSpace: viewport.endSpace,
    ...position,
  };
}
