import { useElementSize, useScroll } from "@vueuse/core";
import { computed, watch, type Ref } from "vue";
import { usePreferencesStore } from "../stores/preferences";

/**
 * 在阅读器的横向导航中只渲染可见位置附近的条目，按阅读方向换算滚动坐标。
 *
 * @param strip 可横向滚动的窗口。
 * @param current 从 1 开始的当前页码或书序号。
 * @param total 页数或书本数。
 * @param cell 包含间距的单项宽度。
 * @return 可见序号、布局、定位和滚轮操作。
 */
export function useReaderRail(
  strip: Readonly<Ref<HTMLElement | null>>,
  current: () => number,
  total: () => number,
  cell: number,
) {
  const prefs = usePreferencesStore();
  const { width } = useElementSize(strip);
  const { x } = useScroll(strip);

  function at(position: number) {
    const index = Math.min(total(), Math.max(1, position));
    return prefs.readerRtl ? total() + 1 - index : index;
  }

  const center = computed(() => (width.value ? at(Math.floor((x.value + width.value / 2) / cell) + 1) : current()));
  const numbers = computed(() => {
    const start = Math.max(1, center.value - 6);
    const count = Math.max(0, Math.min(total(), center.value + 6) - start + 1);
    return Array.from({ length: count }, (_, i) => start + (prefs.readerRtl ? count - 1 - i : i));
  });
  const trackStyle = computed(() => ({
    width: total() * cell + "px",
    paddingLeft: (at(numbers.value[0] ?? 1) - 1) * cell + "px",
    "--cell": cell + "px",
  }));

  function centerOn(index: number) {
    const node = strip.value;
    if (node && width.value) {
      node.scrollLeft = (at(index) - 0.5) * cell - width.value / 2;
      x.value = node.scrollLeft;
    }
  }

  // 只跟踪实际位置、方向和尺寸。上下页预读更新画廊对象时保留手动滚动位置。
  watch([() => strip.value, () => width.value, current, () => prefs.readerRtl, total], () => centerOn(current()), {
    flush: "post",
    immediate: true,
  });

  function onWheel(event: WheelEvent) {
    if (!strip.value || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) {
      return;
    }
    event.preventDefault();
    strip.value.scrollLeft += prefs.readerRtl ? -event.deltaY : event.deltaY;
  }

  return { width, center, numbers, trackStyle, centerOn, onWheel };
}
