import type { ReaderImageLoader } from "@better-eh/core";
import type { SyncSettingsControls } from "../../components/types/sync-settings";
import type { useAppRouting } from "../../composables/useAppRouting";
import type { useGalleryLibrary } from "../../composables/useGalleryLibrary";
import type { useGallerySearch } from "../../composables/useGallerySearch";
import type { useNavigation } from "../../composables/useNavigation";
import type { useReader } from "../../composables/useReader";

/**
 * 页面组件共享的导航、阅读和视口状态。
 */
export interface PageContentProps {
  /**
   * 页面加载、阅读定位以及原站操作。
   */
  navigation: ReturnType<typeof useNavigation>;
  /**
   * 站点导航和进入阅读的操作。
   */
  routing: ReturnType<typeof useAppRouting>;
  /**
   * 多选、画廊进度和阅读库操作。
   */
  library: ReturnType<typeof useGalleryLibrary>;
  /**
   * 阅读器正文、预加载和图像恢复状态。
   */
  readerUi: ReturnType<typeof useReader>;
  /**
   * 详情页使用的标签选择状态。
   */
  gallerySearch: ReturnType<typeof useGallerySearch>;
  /**
   * 当前设备提供的同步设置操作。
   */
  syncSettings?: SyncSettingsControls;
  /**
   * 可选的正文图片缓存加载能力。
   */
  loadReaderImage?: ReaderImageLoader;
  /**
   * 承载正文的实际滚动视口。
   */
  viewport: HTMLElement | null;
  /**
   * 更新正文后保持阅读位置。
   *
   * @return 是否找到了需要保留的滚动位置。
   */
  preserveEdgePosition: () => Promise<boolean>;
  /**
   * 将站内地址转换成可打开原站的链接。
   *
   * @param href 要打开的站内地址。
   * @return 原站链接。
   */
  nativeLink?: (href: string) => string;
  /**
   * 增强界面当前是否可交互。
   */
  active: boolean;
  /**
   * 是否采用桌面布局。
   */
  desktop: boolean;
  /**
   * 是否正在导航或连续加载。
   */
  busy: boolean;
}

/**
 * 文件路由下各页面共享的界面状态和链接处理。
 */
export interface PageContent {
  /**
   * 由增强视图提供的页面状态。
   */
  props: Readonly<PageContentProps>;
  /**
   * 处理用户点击的站内链接。
   *
   * @param event 触发站内导航的鼠标事件。
   * @param href 要打开的地址。
   * @return 不返回值。
   */
  openLink: (event: MouseEvent, href: string) => void;
}
