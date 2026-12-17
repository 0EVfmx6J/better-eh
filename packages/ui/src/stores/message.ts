import { useTimeoutFn } from "@vueuse/core";
import { defineStore } from "pinia";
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
 * 每个应用只显示最新一条短消息，操作链接获得焦点时暂停计时。
 *
 * @return 成功、失败、清除提示及控制消失时间的方法。
 */
export const useMessageStore = defineStore("message", () => {
  const current = shallowRef<Toast>();
  const { start: resume, stop: pause } = useTimeoutFn(
    () => (current.value = undefined),
    () => current.value?.duration ?? 4800,
    { immediate: false },
  );

  function clear() {
    pause();
    current.value = undefined;
  }

  function show(message: Toast) {
    current.value = message;
    resume();
    return message;
  }

  return {
    current,
    clear,
    resume,
    pause,
    success: (text: string, options?: Pick<Toast, "action" | "duration">) =>
      show({ type: "success", text, ...options }),
    error: (text: string) => show({ type: "error", text }),
  };
});
