import type { Ref } from "vue";
import type { InitialPage, SiteAdapter, Storage } from "@better-eh/core";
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
 * @param initialPage 挂载时已解析好的首屏数据或限流状态。
 * @param initialUrl 首屏数据对应的地址。
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @param pageContent 当前路由内容的根元素，用于播放换页过渡。
 * @param viewActive 可选的增强界面活动状态，离开界面时可暂停工作。
 * @param createPageLoader 存储包提供的页面加载管道。
 * @return 当前路由、加载状态和浏览阅读所需的操作。
 */
export function useNavigation(
  adapter: SiteAdapter,
  initialPage: InitialPage,
  initialUrl: string,
  viewport: Readonly<Ref<HTMLElement | null>>,
  pageContent: Readonly<Ref<HTMLElement | null>>,
  viewActive: Readonly<Ref<boolean>> | undefined,
  createPageLoader: Storage["createPageLoader"],
) {
  const state = createNavigationState(adapter, initialPage, initialUrl);
  const { route } = state;
  const pagination = createPaginationState(state, viewActive);
  const loader = createPageLoader(
    adapter,
    state.localPage(initialUrl) ? adapter.home(new URL(initialUrl)) : initialUrl,
    initialPage,
  );
  const pageHistory = useNavigationHistory();
  const readerNavigation = useReaderNavigation(state, adapter, loader, pageHistory, viewActive);
  const pager = createNavigationPager(state, pagination, loader, readerNavigation.resolver, viewActive);
  const router = useRouteNavigation(state, pagination, pager.cancelLoadMore, loader, pageHistory, readerNavigation, {
    viewport,
    pageContent,
    viewActive,
  });
  const siteActions = useSitePageActions(adapter, route, loader, loader.cache, pageHistory);
  return {
    bookCache: loader.bookCache,
    async loadGalleryCover(href: string, signal: AbortSignal) {
      const group = adapter.pageCacheGroup(new URL(href));
      if (group.kind !== "gallery") {
        return;
      }
      const { page } = await loader.load(href, signal, false, 3);
      // 跳转到其他画廊时不能把它的封面写到原记录上。
      if (page.kind === "gallery" && adapter.pageCacheGroup(new URL(page.href)).key === group.key) {
        return page.cover;
      }
    },
    catalogTimeUrl: adapter.catalogTimeUrl,
    jumpCatalogPage(page: number) {
      // 连续加载不改地址栏，从页尾选回起始页时直接回到顶部。
      const current = route.page.value;
      if (current.kind === "catalog" && current.jump?.kind === "page" && current.jump.page === page) {
        viewport.value?.scrollTo(0, 0);
      } else {
        void router.navigate(adapter.catalogPageUrl?.(route.currentUrl.value, page));
      }
    },
    ...route,
    ...pagination,
    ...pager,
    ...router,
    ...readerNavigation.controls(router.navigate),
    ...siteActions,
    readNavigationState,
  };
}
