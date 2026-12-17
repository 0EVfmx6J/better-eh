import { useLocalStorage, useMediaQuery, usePreferredDark } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed } from "vue";
import { language } from "../i18n";

/**
 * 用户脚本和界面共同使用的主题存储键。
 */
export const themeStorageKey = "better-eh-theme";

/**
 * 阅读器快捷键的出厂设置。
 */
export const defaultKeys = {
  previous: "ArrowLeft",
  next: "ArrowRight",
  jump: "g",
  retry: "r",
  fullscreen: "f",
  play: " ",
};

/**
 * 仅替换出厂方向键，保留用户自定义按键和其他操作占用的上下键。
 */
function verticalKeys(keys: typeof defaultKeys) {
  const assigned = Object.values(keys);
  return {
    ...keys,
    previous: keys.previous === defaultKeys.previous && !assigned.includes("ArrowUp") ? "ArrowUp" : keys.previous,
    next: keys.next === defaultKeys.next && !assigned.includes("ArrowDown") ? "ArrowDown" : keys.next,
  };
}

/**
 * 录入和触发阅读快捷键时共用修饰键过滤及字母大小写规则。
 *
 * @param event 键盘事件。
 * @return 可用的按键名，组合键和输入法输入返回空值。
 */
export function shortcutKey(event: KeyboardEvent) {
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.isComposing) {
    return;
  }
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

const defaultOptions = {
  mode: "scroll",
  rtl: true,
  vertical: false,
  cover: true,
  interval: 5,
  speed: 40,
  wake: false,
  zoom: 2,
  retry: true,
  thumbnails: false,
  cacheStatus: true,
  returnToPage: true,
  learn: true,
  watched: true,
  finished: true,
  rememberFilters: false,
  shortcuts: true,
};

/**
 * 持久化主题、浏览布局和阅读适配偏好。
 *
 * @return 当前 Pinia 实例中的主题、布局和阅读偏好。
 */
export const usePreferencesStore = defineStore("preferences", () => {
  const prefersDark = usePreferredDark();
  const theme = useLocalStorage(themeStorageKey, prefersDark.value ? "dark" : "light");
  const layout = useLocalStorage("better-eh-layout", "grid");
  const desktopReaderFit = useLocalStorage("better-eh-reader-fit", "screen");
  const narrowReaderFit = useLocalStorage("better-eh-reader-fit-narrow", "width");
  const options = useLocalStorage("better-eh-options", { ...defaultOptions }, { mergeDefaults: true });
  const keys = useLocalStorage("better-eh-reader-keys", { ...defaultKeys }, { mergeDefaults: true });
  const desktopNavigation = useMediaQuery("(min-width: 960px)");

  // 窄屏临时用单页展示双页偏好，改变窗口宽度时保留用户原来的选择。
  const readerMode = computed({
    get: () => (!desktopNavigation.value && options.value.mode === "spread" ? "single" : options.value.mode),
    set: (mode: string) => {
      options.value.mode = mode;
    },
  });
  // 连续阅读和上下翻页按页码递增，左右翻页沿用用户已保存的方向。
  const readerRtl = computed(() => readerMode.value !== "scroll" && !options.value.vertical && options.value.rtl);
  const readerKeys = computed(() => (options.value.vertical ? verticalKeys(keys.value) : keys.value));
  const readerFit = computed(() => (desktopNavigation.value ? desktopReaderFit.value : narrowReaderFit.value));

  function toggleTheme(): void {
    theme.value = theme.value === "dark" ? "light" : "dark";
  }

  function toggleReaderFit(): void {
    const preference = desktopNavigation.value ? desktopReaderFit : narrowReaderFit;
    preference.value = preference.value === "screen" ? "width" : "screen";
  }

  return {
    theme,
    language,
    options,
    keys,
    layout,
    desktopReaderFit,
    narrowReaderFit,
    desktopNavigation,
    readerMode,
    readerRtl,
    readerKeys,
    readerFit,
    toggleTheme,
    toggleReaderFit,
  };
});
