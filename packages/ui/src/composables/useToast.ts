import { useTimeoutFn } from "@vueuse/core";
import { shallowRef } from "vue";

interface Toast {
  /**
   * 当前操作的反馈文案。
   */
  text: string;
  /**
   * 决定图标和播报优先级。
   */
  type: "success" | "error";
  /**
   * 提示保留的毫秒数。
   */
  duration?: number;
  /**
   * 可选的站内操作，例如查看刚保存的画廊。
   */
  action?: {
    /**
     * 操作名称。
     */
    label: string;
    /**
     * 可直接访问的目标地址。
     */
    href: string;
  };
}

/**
 * 管理一条悬浮提示，鼠标和键盘焦点都离开后重新计时。
 *
 * @return 当前提示、显示和关闭方法，以及提示容器的交互事件。
 */
export function useToast() {
  const current = shallowRef<Toast>();
  let hovered = false;
  let focused = false;
  const timer = useTimeoutFn(clear, () => current.value?.duration ?? 4800, { immediate: false });

  function clear() {
    timer.stop();
    hovered = false;
    focused = false;
    current.value = undefined;
  }

  function schedule() {
    if (current.value && !hovered && !focused) {
      timer.start();
    }
  }

  function show(message: Toast) {
    current.value = message;
    schedule();
    return message;
  }

  const events = {
    dismiss: clear,
    pointerenter(event: PointerEvent) {
      if (event.pointerType === "mouse") {
        hovered = true;
        timer.stop();
      }
    },
    pointerleave(event: PointerEvent) {
      if (event.pointerType === "mouse") {
        hovered = false;
        schedule();
      }
    },
    focusin() {
      focused = true;
      timer.stop();
    },
    focusout() {
      focused = false;
      schedule();
    },
  };

  return {
    current,
    clear,
    events,
    success: (text: string, options?: Pick<Toast, "action" | "duration">) =>
      show({ type: "success", text, ...options }),
    error: (text: string) => show({ type: "error", text }),
  };
}
