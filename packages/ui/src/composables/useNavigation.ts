import type { Ref } from "vue";
import { createPageLoader, type SharedPageCache, type SiteAdapter, type SitePage } from "@better-eh/core";
import { usePageCacheStore } from "../stores/page-cache";
import { readNavigationState } from "../utils/navigation-history";
import { createNavigationPager } from "./createNavigationPager";
import { createNavigationState } from "./createNavigationState";
import { createPaginationState } from "./createPaginationState";
import { useNavigationHistory } from "./useNavigationHistory";
import { useReaderNavigation } from "./useReaderNavigation";
import { useRouteNavigation } from "./useRouteNavigation";
import { useSitePageActions } from "./useSitePageActions";

/**
 * 组装站内路由、阅读器导航、连续加载和站点操作，供应用根组件使用。
 *
 * @param adapter 当前站点使用的适配器。
 * @param initialPage 挂载时已解析好的首屏数据。
 * @param initialUrl 首屏数据对应的地址。
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @param pageContent 当前路由内容的根元素，用于播放换页过渡。
 * @param viewActive 可选的增强界面活动状态，离开界面时可暂停工作。
 * @param sharedCache 可选的跨设备页面缓存。
 * @return 当前路由、加载状态和浏览阅读所需的操作。
 */
export function useNavigation(
  adapter: SiteAdapter,
  initialPage: SitePage,
  initialUrl: string,
  viewport: Readonly<Ref<HTMLElement | null>>,
  pageContent: Readonly<Ref<HTMLElement | null>>,
  viewActive?: Readonly<Ref<boolean>>,
  sharedCache?: SharedPageCache,
) {
  const state = createNavigationState(adapter, initialPage, initialUrl);
  const { route } = state;
  const pagination = createPaginationState(state, viewActive);
  const pageCache = usePageCacheStore();
  const loader = createPageLoader(
    adapter,
    state.localPage(initialUrl) ? adapter.home(new URL(initialUrl)) : initialUrl,
    initialPage,
    pageCache,
    sharedCache,
  );
  const pageHistory = useNavigationHistory();
  const readerNavigation = useReaderNavigation(state, adapter, loader, pageHistory, viewActive);
  const pager = createNavigationPager(state, pagination, loader, readerNavigation.resolver, viewActive);
  const router = useRouteNavigation(state, pagination, pager.cancelLoadMore, loader, pageHistory, readerNavigation, {
    viewport,
    pageContent,
    viewActive,
  });
  const siteActions = useSitePageActions(adapter, route, loader, pageCache, pageHistory);
  return {
    ...route,
    ...pagination,
    ...pager,
    ...router,
    ...readerNavigation.controls(router.navigate),
    ...siteActions,
    readNavigationState,
  };
}
