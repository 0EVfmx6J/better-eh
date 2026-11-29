import { useResizeObserver } from "@vueuse/core";
import { computed, type Ref } from "vue";
import { useScrollEdgePull } from "./useScrollEdgePull";

type LoadDirection = "next" | "previous";

/**
 * 把顶端的下拉刷新和底端的触边反馈组合到同一个滚动容器上。
 *
 * @param surface 接收滚动和触摸事件的容器。
 * @param content 随滚动边缘位移一起变动的正文元素。
 * @param reducedMotion 系统是否要求减少动画。
 * @param refreshBlocked 当前是否禁止下拉刷新。
 * @param refresh 执行实际刷新并在结束时完成的回调。
 * @param reachedEnd 当前位置是否已到最后一页或最后一张图。
 * @param loadingEdges 标记顶端和底端是否还能加载更多内容。
 * @return 两端拉伸距离、提示状态和保留加载位置的方法。
 */
export function useScrollEdgeFeedback(
  surface: Readonly<Ref<HTMLElement | null>>,
  content: Readonly<Ref<HTMLElement | null>>,
  reducedMotion: Readonly<Ref<boolean>>,
  refreshBlocked: Readonly<Ref<boolean>>,
  refresh: () => Promise<void>,
  reachedEnd: Readonly<Ref<boolean>>,
  loadingEdges: Readonly<
    Ref<{
      /**
       * 顶端加载状态或测得的滚动位置。
       */
      top: boolean;
      /**
       * 底端是否允许在加载时显示触边反馈。
       */
      bottom: boolean;
    }>
  >,
) {
  const top = useScrollEdgePull(
    surface,
    computed(() => !refreshBlocked.value),
    computed(() => loadingEdges.value.top),
    reducedMotion,
    { edge: "top", refresh },
  );
  const bottom = useScrollEdgePull(
    surface,
    reachedEnd,
    computed(() => loadingEdges.value.bottom),
    reducedMotion,
    { edge: "bottom" },
  );
  useResizeObserver(
    () => [surface.value, content.value],
    () => {
      top.reconcileEdge();
      bottom.reconcileEdge();
    },
  );
  const contentOffset = computed(() => top.totalOffset.value - bottom.totalOffset.value);
  const edgePreload = computed(() => (top.needsMore.value ? "previous" : bottom.needsMore.value ? "next" : undefined));
  return {
    pullReady: top.ready,
    refreshOffset: top.refreshOffset,
    endOffset: bottom.limitOffset,
    contentOffset,
    edgePreload,
    captureLoad: (direction?: LoadDirection) =>
      direction ? (direction === "previous" ? top : bottom).captureLoad() : (top.captureLoad() ?? bottom.captureLoad()),
    clearHandoff: () => {
      top.carriedOffset.value = 0;
      bottom.carriedOffset.value = 0;
    },
  };
}
