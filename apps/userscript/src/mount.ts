import { createPinia, disposePinia } from "pinia";
import { createApp, shallowRef } from "vue";
import type { InitialPage, SiteAdapter, Storage } from "@better-eh/core";
import {
  BetterEhApp,
  createPageRouter,
  installI18n,
  licenseKey,
  type FrameNotice,
  type SyncSettingsControls,
} from "@better-eh/ui";
import { unpackText } from "./unpack-text";
import styles from "@better-eh/ui/style.css?inline";

const packedLicenses: string | undefined = import.meta.env.BETTER_EH_LICENSES;

/**
 * 在页面的 Shadow DOM 中挂载 Better EH，并返回切换视图和卸载用的接口。
 *
 * @param host 挂载增强界面的宿主元素。
 * @param adapter 当前站点使用的适配器。
 * @param initialPage 挂载时已解析好的首屏数据或限流状态。
 * @param url 站点解析、导航或命令对应的页面地址。
 * @param storage 调用方组装的记录与缓存能力。
 * @param nativeLink 将页面地址转换成可以显示原站的链接。
 * @param syncSettings 同步设置页面可用的配置操作。
 * @return 已经挂载的视图控制器，可以切换活动状态或卸载。
 */
export function mount(
  host: HTMLElement,
  adapter: SiteAdapter,
  initialPage: InitialPage,
  url: URL,
  storage: Storage,
  nativeLink?: (href: string) => string,
  syncSettings?: SyncSettingsControls,
) {
  const viewActive = shallowRef(true);
  const openingNative = shallowRef(false);
  const frameNotice = shallowRef<FrameNotice>();
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles;
  const root = document.createElement("div");
  shadow.append(style, root);
  const app = createApp(BetterEhApp, {
    adapter,
    initialPage,
    initialUrl: url.href,
    nativeLink,
    viewActive,
    openingNative,
    frameNotice,
    storage,
    syncSettings,
  });
  if (packedLicenses) {
    app.provide(licenseKey, () => JSON.parse(unpackText(packedLicenses)));
  }
  const pinia = createPinia();
  app.use(pinia);
  installI18n(app);
  app.use(createPageRouter(adapter, initialPage, url));
  app.onUnmount(() => disposePinia(pinia));
  app.mount(root);
  return {
    setActive(active: boolean) {
      viewActive.value = active;
    },
    setFrameNotice(notice?: FrameNotice) {
      frameNotice.value = notice;
    },
    setOpeningNative(opening: boolean) {
      openingNative.value = opening;
    },
    unmount: () => app.unmount(),
  };
}
