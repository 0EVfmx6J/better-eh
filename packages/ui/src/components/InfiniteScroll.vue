<script setup lang="ts">
import { useEventListener, usePreferredReducedMotion, useResizeObserver, useTimeoutFn } from "@vueuse/core";
import { computed, nextTick, onScopeDispose, shallowRef, useTemplateRef, watch, type HTMLAttributes } from "vue";
import { useScrollEdgeFeedback } from "../composables/useScrollEdgeFeedback";
import LoadMoreIndicator from "./LoadMoreIndicator.vue";
import ScrollEdgeIndicator from "./ScrollEdgeIndicator.vue";

type Direction = "next" | "previous";

const props = withDefaults(
  defineProps<{
    /**
     * 请求刷新当前可见的内容。
     */
    refresh: () => Promise<void>;
    /**
     * 加载指定方向的下一批内容。
     */
    loadMore: (direction: Direction) => Promise<void>;
    /**
     * 重新尝试指定方向上最近一次失败的加载。
     */
    retryLoadMore?: (direction: Direction) => Promise<void>;
    /**
     * 当前浏览方向是否还有下一批内容。
     */
    hasMore: boolean;
    /**
     * 当前内容已到末尾，可以显示触底反馈。
     */
    reachedEnd: boolean;
    /**
     * 当前开头是否还有更早的页可以加载。
     */
    hasPrevious?: boolean;
    /**
     * 正在等待加载请求返回。
     */
    loading?: boolean;
    /**
     * 最近失败的原因，用来给用户显示重试提示。
     */
    error?: string;
    /**
     * 上一批内容加载失败时的提示。
     */
    previousError?: string;
    /**
     * 刷新请求是否还在进行。
     */
    refreshing?: boolean;
    /**
     * 当前状态是否禁止触发刷新。
     */
    refreshBlocked?: boolean;
    /**
     * 当前是否应暂停自动加载更多。
     */
    loadingBlocked?: boolean;
    /**
     * 组件目前可见，可以加载或响应操作。
     */
    active?: boolean;
    /**
     * 是否显示用于手动加载后续内容的提示。
     */
    showLoadHint?: boolean;
    /**
     * 离边缘多少像素时提前开始加载。
     */
    preloadDistance: number;
    /**
     * 列表只在向下滚动或上拉触底后预加载，防止内容不足时连续翻页。
     */
    preloadOnScroll?: boolean;
    /**
     * 两个连续加载请求之间的最小间隔。
     */
    loadInterval?: number;
    /**
     * 当前状态是否允许提前请求更多内容。
     */
    canPreload?: boolean;
    /**
     * 应优先加载更早还是更后的内容。
     */
    preloadDirection?: Direction;
    /**
     * 当前内容使用虚拟列表，由它安排条目位置。
     */
    virtual?: boolean;
    /**
     * 指定承载正文的 HTML 元素。
     */
    contentAs?: "main" | "div";
    /**
     * 传给正文容器的属性和输入监听器。
     */
    contentAttrs?: HTMLAttributes;
    /**
     * 附加到列表结束提示上的样式类。
     */
    endIndicatorClass?: string | Record<string, boolean>;
    /**
     * 用来判断插入或追加了哪些可见条目的稳定键。
     */
    itemKeys?: readonly string[];
  }>(),
  { active: true, canPreload: true },
);

const viewport = useTemplateRef<HTMLElement>("viewport");
const content = useTemplateRef<HTMLElement>("content");
const motion = usePreferredReducedMotion();
const visual = window.visualViewport;
const zoomed = shallowRef((visual?.scale ?? 1) > 1.01);
useEventListener(visual, "resize", () => {
  zoomed.value = (visual?.scale ?? 1) > 1.01;
});
useResizeObserver(
  () => viewport.value?.querySelector(":scope > header"),
  ([entry]) => {
    if (entry) {
      const height = entry.target.getBoundingClientRect().height + "px";
      viewport.value?.style.setProperty("--masthead-height", height);
    }
  },
);

const refreshingPull = shallowRef(false);

async function refreshFromEdge(): Promise<void> {
  refreshingPull.value = true;
  try {
    await props.refresh();
  } finally {
    refreshingPull.value = false;
  }
}

const { pullReady, refreshOffset, endOffset, contentOffset, edgePreload, captureLoad, clearHandoff } =
  useScrollEdgeFeedback(
    viewport,
    content,
    computed(() => motion.value === "reduce"),
    computed(() => !props.active || Boolean(props.refreshBlocked || props.refreshing || refreshingPull.value)),
    refreshFromEdge,
    computed(() => props.active && props.reachedEnd && !props.refreshing && !refreshingPull.value),
    computed(() => {
      const active = props.active && !props.refreshing && !refreshingPull.value;
      return {
        top: active && Boolean(props.hasPrevious),
        bottom: active && (props.hasMore || Boolean(props.loading)),
      };
    }),
  );
const contentStyle = computed(() =>
  contentOffset.value ? { transform: `translateY(${contentOffset.value}px)` } : undefined,
);

async function preserveEdgePosition(direction?: Direction): Promise<boolean> {
  const handoff = captureLoad(direction);
  const element = viewport.value;
  const container = content.value;
  if (!handoff || !element || !container) {
    return false;
  }

  // 占位符被替换或图片重新测量时，保持已可见条目的位置。
  let anchor = handoff.anchor;
  if (!anchor || !container.contains(anchor)) {
    anchor = undefined;
    const bounds = element.getBoundingClientRect();
    for (const item of container.querySelectorAll<HTMLElement>("[data-scroll-item]")) {
      const position = item.getBoundingClientRect();
      anchor = item;
      if (position.bottom > bounds.top && position.top < bounds.bottom) {
        break;
      }
    }
  }
  const anchorTop = anchor?.getBoundingClientRect().top ?? 0;
  // 新位置渲染后，虚拟列表可能还排着一次滚动校正。
  await nextTick();
  await nextTick();
  if (content.value !== container) {
    return false;
  }
  const shift = anchor && container.contains(anchor) ? anchor.getBoundingClientRect().top - anchorTop : 0;
  return handoff.restore(anchor, shift);
}

watch(
  () => props.itemKeys,
  async (items, previous) => {
    const first = previous?.[0];
    if (!previous || first === undefined) {
      return;
    }
    if (!items?.includes(first)) {
      clearHandoff();
    }
    if (!items || items.length <= previous.length) {
      return;
    }
    // 只有在原列表一端补入内容时才交接拉伸。换页或筛选会另行恢复滚动位置。
    const count = items.length - previous.length;
    const last = previous.at(-1);
    const append = items[0] === first && items[previous.length - 1] === last;
    const prepend = items[count] === first && items.at(-1) === last;
    if (!append && !prepend) {
      return;
    }
    const container = content.value;
    if (!container || !(await preserveEdgePosition(append ? "next" : "previous"))) {
      return;
    }
    if (content.value !== container || props.itemKeys !== items || motion.value === "reduce") {
      return;
    }

    const added = new Set(append ? items.slice(previous.length) : items.slice(0, count));
    for (const item of container.querySelectorAll<HTMLElement>("[data-scroll-item]")) {
      if (added.has(item.dataset.scrollItem ?? "")) {
        item.animate({ opacity: [0, 1] }, { duration: 180, easing: "ease-out" });
      }
    }
  },
);

const canLoad = computed(
  () => props.active && !props.loadingBlocked && !props.refreshing && !refreshingPull.value && !refreshOffset.value,
);
const showFooter = computed(() => props.hasMore || props.loading || props.error);
const loadingPage = shallowRef(false);
const preloadTimer = useTimeoutFn(checkPreload, () => props.loadInterval ?? 100, { immediate: false });
let lastTop = 0;
let scrollRequested = false;
let disposed = false;
onScopeDispose(() => {
  disposed = true;
});

async function requestMore(direction: Direction = "next", retry = false): Promise<void> {
  if (!canLoad.value || props.loading || loadingPage.value) {
    return;
  }
  loadingPage.value = true;
  try {
    await (retry ? (props.retryLoadMore ?? props.loadMore) : props.loadMore)(direction);
  } finally {
    loadingPage.value = false;
    if (!disposed) {
      preloadTimer.start();
    }
  }
}

function checkPreload(): void {
  const element = viewport.value;
  const requested = scrollRequested;
  scrollRequested = false;
  if (!element?.clientHeight || !canLoad.value || props.loading || loadingPage.value) {
    return;
  }
  if (props.preloadOnScroll && !requested) {
    return;
  }
  const pulling = edgePreload.value;
  const direction =
    pulling === "previous" && props.hasPrevious && !props.previousError
      ? pulling
      : pulling === "next" && props.hasMore && !props.error
        ? pulling
        : props.preloadDirection;
  if (direction) {
    void requestMore(direction);
  } else if (
    props.canPreload &&
    props.hasMore &&
    !props.error &&
    element.scrollHeight - element.clientHeight - element.scrollTop <= props.preloadDistance + 1
  ) {
    // 等待请求间隔时记住这次滚动，加载结束后的计时器不能再自行触发下一页。
    if (preloadTimer.isPending.value) {
      scrollRequested = requested;
    } else {
      void requestMore();
    }
  }
}

useEventListener(
  viewport,
  "scroll",
  () => {
    const top = Math.max(0, viewport.value?.scrollTop ?? 0);
    scrollRequested = top > lastTop;
    lastTop = top;
    checkPreload();
  },
  { passive: true },
);
watch(edgePreload, (direction) => {
  if (direction === "next") {
    scrollRequested = true;
  }
});
useResizeObserver(() => [viewport.value, content.value], checkPreload);
watch(
  () => [
    canLoad.value,
    props.hasMore,
    props.hasPrevious,
    props.loading,
    props.error,
    props.previousError,
    props.canPreload,
    props.preloadDirection,
    edgePreload.value,
  ],
  checkPreload,
  { flush: "post" },
);

defineExpose({ viewport, content });
type ScrollSlot = (props: {
  /**
   * 承载阅读内容或列表的滚动元素。
   */
  viewport: HTMLElement | null;
  /**
   * 插入内容或测量图片时保持滚动边缘位置。
   */
  preserveEdgePosition: () => Promise<boolean>;
}) => unknown;
defineSlots<{
  /**
   * 在滚动内容顶部渲染导航栏的插槽。
   */
  header?: () => unknown;
  /**
   * 组件渲染主内容时使用的默认插槽。
   */
  default?: ScrollSlot;
  /**
   * 当前内容使用虚拟列表，由它安排条目位置。
   */
  virtual?: ScrollSlot;
  /**
   * 在正文后渲染分页等随内容滚动的控件。
   */
  "after-content"?: () => unknown;
  /**
   * 在正文之外渲染浮层或状态提示。
   */
  after?: (props: {
    /**
     * 当前从边缘拉出的空白高度，单位为像素。
     */
    pullOffset: number;
  }) => unknown;
}>();
</script>

<template>
  <div ref="viewport" class="infinite-scroll" :class="{ 'is-zoomed': zoomed }">
    <slot name="header" />
    <component
      :is="contentAs ?? 'div'"
      ref="content"
      class="transition-none"
      v-bind="contentAttrs ?? {}"
      :style="contentStyle"
    >
      <slot
        v-if="virtual && $slots.virtual"
        name="virtual"
        :viewport="viewport"
        :preserve-edge-position="preserveEdgePosition"
      />
      <slot v-else :viewport="viewport" :preserve-edge-position="preserveEdgePosition" />
      <LoadMoreIndicator
        v-if="showFooter"
        :loading="Boolean(loading)"
        :error="error"
        :show-hint="Boolean(showLoadHint)"
        @load="requestMore()"
        @retry="requestMore('next', true)"
      />
      <slot name="after-content" />
    </component>
    <div class="infinite-scroll-overlay">
      <ScrollEdgeIndicator
        class="infinite-scroll-refresh"
        :offset="refreshOffset"
        :ready="pullReady"
        :refreshing="refreshing || refreshingPull"
      />
      <ScrollEdgeIndicator class="infinite-scroll-end" :class="endIndicatorClass" :offset="endOffset" edge="bottom" />
    </div>
    <slot name="after" :pull-offset="refreshOffset" />
  </div>
</template>
