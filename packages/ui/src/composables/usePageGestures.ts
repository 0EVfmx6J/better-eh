import { useEventListener } from "@vueuse/core";
import { computed, onScopeDispose, shallowRef, type Ref } from "vue";
import { usePreferencesStore } from "../stores/preferences";
import { readerTapTolerance } from "../utils/is-primary-click";

function useVerticalSwipe(
  surface: Readonly<Ref<HTMLElement | null>>,
  enabled: () => boolean,
  turn: (delta: number) => void,
) {
  let start: Touch | undefined;
  let atTop = false;
  let atBottom = false;
  useEventListener(
    surface,
    "touchstart",
    (event: TouchEvent) => {
      start = undefined;
      const root = surface.value;
      if (
        !root ||
        !enabled() ||
        event.touches.length !== 1 ||
        (event.target instanceof Element && event.target.closest("button,a"))
      ) {
        return;
      }
      start = event.touches[0];
      atTop = root.scrollTop <= 1;
      atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 1;
    },
    { passive: true },
  );
  useEventListener(surface, "touchcancel", () => {
    start = undefined;
  });
  useEventListener(
    surface,
    "touchend",
    (event: TouchEvent) => {
      const end = event.changedTouches[0];
      if (!start || !end || start.identifier !== end.identifier || !enabled()) {
        return;
      }
      const dy = end.clientY - start.clientY;
      const dx = end.clientX - start.clientX;
      start = undefined;
      if ((dy < 0 ? atBottom : atTop) && Math.abs(dy) > Math.max(45, Math.abs(dx) * 1.3)) {
        turn(dy < 0 ? 1 : -1);
      }
    },
    { passive: true },
  );
}

/**
 * 翻页模式下区分点击、滑动、双指缩放、拖动与滚轮惯性。
 *
 * @param surface 承载图片的可见容器。
 * @param turnByDirection 按当前翻页方向前进或后退。
 * @param turn 按阅读顺序翻页。
 * @param toggle 显隐菜单。
 * @param stopPlayback 手动翻页或双击缩放时停止自动阅读。
 * @return 当前变换及指针事件处理方法。
 */
export function usePageGestures(
  surface: Readonly<Ref<HTMLElement | null>>,
  turnByDirection: (direction: number) => void,
  turn: (delta: number) => void,
  toggle: () => void,
  stopPlayback: () => void,
) {
  const prefs = usePreferencesStore();
  const points = new Map<number, PointerEvent>();
  const zoom = shallowRef(1);
  const x = shallowRef(0);
  const y = shallowRef(0);
  const transform = computed(() => "translate(" + x.value + "px," + y.value + "px) scale(" + zoom.value + ")");
  let first: PointerEvent | undefined;
  let last: PointerEvent | undefined;
  let distance = 0;
  let pinched = false;
  let tap: ReturnType<typeof setTimeout> | undefined;
  let lastWheel = 0;
  function reset() {
    zoom.value = 1;
    x.value = 0;
    y.value = 0;
  }
  function cancel() {
    points.clear();
    first = undefined;
    pinched = false;
    clearTimeout(tap);
    tap = undefined;
    last = undefined;
  }
  onScopeDispose(cancel);
  function bound(value: number, size: number) {
    const limit = ((zoom.value - 1) * size) / 2;
    return Math.min(limit, Math.max(-limit, value));
  }
  function adjust(scale: number, dx: number, dy: number) {
    const element = surface.value;
    if (!element) {
      return;
    }
    const previous = zoom.value;
    zoom.value = Math.max(1, Math.min(5, scale));
    const ratio = zoom.value / previous;
    x.value = bound(x.value * ratio + dx, element.clientWidth);
    y.value = bound(y.value * ratio + dy, element.clientHeight);
  }
  function span() {
    const [a, b] = points.values();
    return a && b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
  }
  function start(event: PointerEvent) {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button,a"))) {
      return;
    }
    if (!points.size) {
      first = event;
      pinched = false;
    }
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    points.set(event.pointerId, event);
    if (points.size === 2) {
      pinched = true;
      distance = span();
      clearTimeout(tap);
      tap = undefined;
    }
  }
  function move(event: PointerEvent) {
    const old = points.get(event.pointerId);
    if (!old) {
      return;
    }
    points.set(event.pointerId, event);
    if (points.size === 2) {
      const next = span();
      if (distance && next) {
        adjust((zoom.value * next) / distance, 0, 0);
      }
      distance = next;
    } else if (zoom.value > 1) {
      adjust(zoom.value, event.clientX - old.clientX, event.clientY - old.clientY);
    }
  }
  // 适宽阅读使用原生纵向滚动，浏览器接管时会取消指针事件。只有从边缘开始的滑动才能翻页。
  useVerticalSwipe(surface, () => prefs.options.vertical && zoom.value === 1, turn);
  function swipe(dx: number, dy: number) {
    const [along, across] = prefs.options.vertical ? [dy, dx] : [dx, dy];
    if (zoom.value === 1 && Math.abs(along) > Math.max(45, Math.abs(across) * 1.3)) {
      turnByDirection(along > 0 ? -1 : 1);
    }
  }
  function end(event: PointerEvent) {
    if (!points.delete(event.pointerId) || pinched || !first) {
      return;
    }
    const dx = event.clientX - first.clientX;
    const dy = event.clientY - first.clientY;
    if (Math.hypot(dx, dy) > readerTapTolerance) {
      if (!prefs.options.vertical || event.pointerType !== "touch") {
        swipe(dx, dy);
      }
      return;
    }
    if (event.timeStamp - first.timeStamp > 500) {
      return;
    }
    // 触控区域固定在视口上，不随进出场的页面一起移动。
    if (!(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = prefs.options.vertical
      ? (event.clientY - rect.top) / rect.height
      : (event.clientX - rect.left) / rect.width;
    if (tap && last && Math.hypot(last.clientX - event.clientX, last.clientY - event.clientY) < 40) {
      clearTimeout(tap);
      tap = undefined;
      stopPlayback();
      if (zoom.value > 1) {
        reset();
        return;
      }
      const offset = 1 - prefs.options.zoom;
      adjust(
        prefs.options.zoom,
        offset * (event.clientX - rect.left - rect.width / 2),
        offset * (event.clientY - rect.top - rect.height / 2),
      );
      return;
    }
    const menuTap = zoom.value > 1 || (ratio >= 0.3 && ratio <= 0.7);
    if (!menuTap) {
      stopPlayback();
    }
    clearTimeout(tap);
    last = event;
    tap = setTimeout(() => {
      tap = undefined;
      if (menuTap) {
        toggle();
      } else {
        turnByDirection(ratio < 0.3 ? -1 : 1);
      }
    }, 235);
  }
  function wheel(event: WheelEvent) {
    const root = surface.value;
    if (!root || event.ctrlKey || event.metaKey) {
      return;
    }
    if (zoom.value > 1) {
      event.preventDefault();
      adjust(zoom.value, -event.deltaX, -event.deltaY);
      return;
    }
    const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    if (
      !horizontal &&
      (event.deltaY < 0 ? root.scrollTop > 1 : root.scrollTop + root.clientHeight < root.scrollHeight - 1)
    ) {
      return;
    }
    event.preventDefault();
    const stamp = event.timeStamp;
    const gap = stamp - lastWheel;
    lastWheel = stamp;
    if (gap < 180 && gap !== stamp) {
      return;
    }
    if (horizontal && !prefs.options.vertical) {
      turnByDirection(Math.sign(event.deltaX));
    } else if (!horizontal && event.deltaY) {
      turn(Math.sign(event.deltaY));
    }
  }
  return { start, move, end, cancel, wheel, reset, transform, zoom };
}
