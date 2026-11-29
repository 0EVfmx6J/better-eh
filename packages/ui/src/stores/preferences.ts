import { useLocalStorage, useMediaQuery, usePreferredDark } from "@vueuse/core";
import { defineStore } from "pinia";
import { computed } from "vue";

/**
 * 用户脚本和界面共同使用的主题存储键。
 */
export const themeStorageKey = "better-eh-theme";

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
  const desktopNavigation = useMediaQuery("(min-width: 960px)");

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
    layout,
    desktopReaderFit,
    narrowReaderFit,
    desktopNavigation,
    readerFit,
    toggleTheme,
    toggleReaderFit,
  };
});
