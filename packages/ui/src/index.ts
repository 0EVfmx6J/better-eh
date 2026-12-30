/**
 * 为原站切换入口和增强页面提供统一的基础控件。
 */
export { default as Button } from "./components/base/Button.vue";
/**
 * 提供模态对话框和非模态浮层。
 */
export { default as Dialog } from "./components/base/Dialog.vue";
/**
 * 提供行内、通知区和浮动消息。
 */
export { default as Message } from "./components/base/Message.vue";
/**
 * 提供供用户脚本挂载的根组件。
 */
export { default as BetterEhApp } from "./BetterEhApp.vue";
/**
 * 创建用户脚本挂载时使用的页面路由。
 */
export { createPageRouter } from "./routing/createPageRouter";
/**
 * 公开脚本和界面共享的主题存储键。
 */
export { themeStorageKey } from "./stores/preferences";
/**
 * 为脚本挂载和原站入口提供国际化支持。
 */
export { installI18n, locale, t } from "./i18n";
/**
 * 公开用户脚本与同步设置页面之间的操作接口。
 */
export type { SyncSettingsControls } from "./components/types/sync-settings";
/**
 * 供用户脚本挂载时提供离线许可证。
 */
export { licenseKey } from "./utils/licenseKey";
/**
 * 约定用户脚本打包和设置页展示的许可内容。
 */
export type { LicenseTexts } from "./utils/types/licenses";
/**
 * 公开原站页面加载失败时的提示信息。
 */
export type { FrameNotice } from "./components/types/native-frame";
