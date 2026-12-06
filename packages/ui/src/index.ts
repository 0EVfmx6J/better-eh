/**
 * 提供供用户脚本挂载的根组件。
 */
export { default as BetterEhApp } from "./BetterEhApp.vue";
/**
 * 公开脚本和界面共享的主题存储键。
 */
export { themeStorageKey } from "./stores/preferences";
/**
 * 公开用户脚本与同步设置页面之间的操作接口。
 */
export type { SyncSettingsControls } from "./components/types/sync-settings";
