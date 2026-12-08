import { nativePageFlag as nativeFlag, type InitialPage, type SiteAdapter } from "@better-eh/core";
import { createCacheRules } from "@better-eh/core/cache";
import { ehAdapter } from "@better-eh/site-eh";
import { ehCache } from "@better-eh/site-eh/cache";
import { nhAdapter } from "@better-eh/site-nh";
import { nhCache } from "@better-eh/site-nh/cache";
import { createStorage } from "@better-eh/storage";
import { isRateLimited } from "@better-eh/storage/rate-limit";
import { loadOriginImage } from "./load-origin-image";
import { mount } from "./mount";
import { createNativePull, prefersReducedMotion } from "./native-pull";
import { createDocumentLock, createNativeFrame } from "./native-surface";
import { initializeSyncSettings } from "./sync-settings";

const rootId = "better-eh-root";
const pullId = "better-eh-native-pull";
const frameId = "better-eh-native-frame";
const revealFlag = "better-eh-reveal";
const adapters = new Map<string, SiteAdapter>([
  ...ehCache.hosts.map((host) => [host, ehAdapter] as const),
  ...nhCache.hosts.map((host) => [host, nhAdapter] as const),
]);
const cacheRules = createCacheRules([ehCache, nhCache]);

function nativeLink(href: string): string {
  const url = new URL(href);
  url.searchParams.set(nativeFlag, "1");
  return url.href;
}

function cleanUrl(input: URL): URL {
  const url = new URL(input);
  url.searchParams.delete(nativeFlag);
  url.searchParams.delete(revealFlag);
  return url;
}

function nativeMode(enabled?: boolean): boolean {
  try {
    if (enabled === true) {
      sessionStorage.setItem(nativeFlag, "1");
    } else if (enabled === false) {
      sessionStorage.removeItem(nativeFlag);
    }
    return sessionStorage.getItem(nativeFlag) === "1";
  } catch {
    return false;
  }
}

function homeFromUploads(): string {
  return document.referrer.startsWith("https://exhentai.org/") ? "https://exhentai.org/" : "https://e-hentai.org/";
}

function install(): void {
  const initial = new URL(location.href);
  const adapter = adapters.get(initial.hostname);
  if (window.top !== window.self || (!adapter && initial.hostname !== "upld.e-hentai.org")) {
    return;
  }
  if (document.getElementById(rootId) || document.getElementById(pullId)) {
    return;
  }

  let originalUrl = cleanUrl(initial);
  const lock = createDocumentLock(new Set([rootId, pullId, frameId]));
  const nativeFrame = createNativeFrame(frameId);
  let root: HTMLElement | undefined;
  let mounted: ReturnType<typeof mount> | undefined;
  let framed = false;
  let transition: AbortController | undefined;
  let enhancedUrl: URL | undefined;
  let openedNativeUrl: string | undefined;
  let frameNotice: HTMLElement | undefined;
  let enhancedState: unknown;
  let enhancedTitle = "";
  let enhancedFocus: HTMLElement | undefined;
  const originalTitle = document.title;
  const originalScrollRestoration = history.scrollRestoration;
  const pull = createNativePull(pullId, resume);
  const syncSettings = adapter
    ? initializeSyncSettings(initial.hostname, cacheRules).catch(() => undefined)
    : undefined;

  function beginTransition(): AbortController {
    transition?.abort();
    transition = new AbortController();
    return transition;
  }

  function finishTransition(current: AbortController): void {
    if (transition === current) {
      transition = undefined;
    }
  }

  function readInitialPage(doc: Document, url: URL): InitialPage | undefined {
    if (!adapter) {
      return undefined;
    }
    const [navigation] = doc.defaultView?.performance.getEntriesByType("navigation") ?? [];
    const status = (navigation as PerformanceNavigationTiming | undefined)?.responseStatus;
    if (status !== 429) {
      const page = adapter.parse(doc, url);
      if (page) {
        return page;
      }
    }
    if (isRateLimited(status, doc.body?.textContent ?? "")) {
      return { kind: "rate-limited", title: "原站访问限流" };
    }
  }

  function rememberMode(original: boolean, url?: URL): void {
    const state = { ...history.state };
    if (original) {
      state[nativeFlag] = true;
    } else {
      delete state[nativeFlag];
    }
    nativeMode(original);
    history.replaceState(state, "", url?.href);
  }

  function focusEnhanced(): void {
    if (enhancedFocus?.getClientRects().length) {
      enhancedFocus.focus({ preventScroll: true });
    } else {
      root?.shadowRoot?.querySelector<HTMLElement>(".eh-app")?.focus({ preventScroll: true });
    }
  }

  function showFrameNotice(surface: HTMLElement, target: URL): void {
    const shadow = surface.shadowRoot;
    if (!shadow) {
      return;
    }
    const previousFocus = shadow.activeElement;
    const notice = document.createElement("div");
    notice.className = "native-frame-notice";
    notice.setAttribute("role", "status");
    const link = document.createElement("a");
    link.href = nativeLink(target.href);
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = "在新标签页打开原站";
    const message = document.createElement("span");
    message.append("原站页面无法在这里载入。 ", link);
    const close = document.createElement("button");
    close.className = "notice-dismiss";
    close.type = "button";
    close.textContent = "×";
    close.title = "关闭原站提示";
    close.setAttribute("aria-label", close.title);
    close.addEventListener("click", () => {
      notice.remove();
      frameNotice = undefined;
      const focus =
        previousFocus instanceof HTMLElement && previousFocus.getClientRects().length
          ? previousFocus
          : shadow.querySelector<HTMLElement>(".eh-app");
      focus?.focus({ preventScroll: true });
    });
    notice.append(close, message);
    frameNotice?.remove();
    shadow.append(notice);
    frameNotice = notice;
    close.focus({ preventScroll: true });
  }

  async function showEnhanced(
    site: SiteAdapter,
    page: InitialPage,
    url: URL,
    animate: boolean,
    signal: AbortSignal,
  ): Promise<void> {
    const previousRoot = root;
    // 原站仍在同一页时复用增强视图，保住滚动位置和已经加载的阅读内容。
    if (!root || enhancedUrl?.href !== url.href) {
      const sync = await syncSettings;
      if (signal.aborted) {
        return;
      }
      const storage =
        sync?.storage ?? createStorage(window, undefined, { loadOrigin: loadOriginImage, rules: cacheRules });
      mounted?.unmount();
      root?.remove();
      root = document.createElement("div");
      root.id = rootId;
      root.style.zIndex = "2147483646";
      root.addEventListener("click", openOriginal);
      document.body.append(root);
      if (previousRoot || cleanUrl(new URL(location.href)).href !== url.href) {
        history.replaceState({}, "", url.href);
      }
      rememberMode(false, url);
      mounted = mount(root, site, page, url, storage, nativeLink, sync?.controls);
      enhancedFocus = undefined;
    } else {
      history.replaceState(enhancedState, "", url.href);
      rememberMode(false);
      root.hidden = false;
      document.title = enhancedTitle;
      history.scrollRestoration = "manual";
    }
    const surface = root;
    mounted?.setActive(true);
    surface.inert = false;
    lock.set(true, framed);
    focusEnhanced();
    await Promise.all([animateCurtain(surface, true, animate, signal), pull.hide(animate)]);
    if (!signal.aborted) {
      nativeFrame.setVisible(false);
      framed = false;
    }
  }

  async function resume(): Promise<void> {
    if (transition) {
      return;
    }
    const currentTransition = beginTransition();
    try {
      const current = framed ? nativeFrame.current() : { doc: document, url: new URL(location.href) };
      if (current) {
        const url = cleanUrl(current.url);
        // 原站没有跳到别处时，回到切出之前的增强视图地址。
        const resumeUrl = url.href === openedNativeUrl ? (enhancedUrl ?? url) : url;
        const page = readInitialPage(current.doc, url);
        if (adapter && page) {
          if (!framed) {
            originalUrl = url;
          }
          await showEnhanced(adapter, page, resumeUrl, true, currentTransition.signal);
          return;
        }
      }

      const home = new URL(adapter?.home(originalUrl) ?? homeFromUploads());
      home.searchParams.set(revealFlag, "1");
      nativeMode(false);
      await pull.hide(true);
      if (!currentTransition.signal.aborted) {
        location.assign(home.href);
      }
    } finally {
      finishTransition(currentTransition);
    }
  }

  function openOriginal(event: MouseEvent): void {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = event.composedPath().find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
    if (!link?.hasAttribute("href") || (link.target && link.target !== "_self")) {
      return;
    }
    const destination = new URL(link.href);
    if (destination.origin !== location.origin || !destination.searchParams.has(nativeFlag)) {
      return;
    }
    event.preventDefault();
    if (!transition) {
      void hideEnhanced(cleanUrl(destination));
    }
  }

  function revealOriginal(target: URL, surface: HTMLElement, needsFrame: boolean): void {
    // 将地址栏和标题交还给原站前，留存增强视图的历史状态和焦点。
    enhancedUrl = cleanUrl(new URL(location.href));
    enhancedState = history.state;
    enhancedTitle = document.title;
    enhancedFocus =
      surface.shadowRoot?.activeElement instanceof HTMLElement ? surface.shadowRoot.activeElement : undefined;
    framed = needsFrame;
    const native = framed ? nativeFrame.current() : undefined;
    openedNativeUrl = target.href;
    rememberMode(true, cleanUrl(native?.url ?? target));
    document.title = native?.doc.title ?? originalTitle;
    surface.inert = true;
    mounted?.setActive(false);
    nativeFrame.setVisible(framed);
    lock.set(false, framed);
    history.scrollRestoration = originalScrollRestoration;
  }

  async function hideEnhanced(target: URL): Promise<void> {
    const surface = root;
    const currentApp = mounted;
    if (!surface || !currentApp) {
      return;
    }
    frameNotice?.remove();
    const current = beginTransition();
    const { signal } = current;
    const startingUrl = location.href;
    try {
      // 站内导航只切换了增强视图。目标和首屏不同时，要另外加载对应的原站页面。
      const needsFrame = target.href !== originalUrl.href;
      if (needsFrame) {
        currentApp.setOpeningNative(true);
        const loaded = await nativeFrame.load(target, signal);
        if (!loaded) {
          if (!signal.aborted && location.href === startingUrl) {
            showFrameNotice(surface, target);
          }
          return;
        }
      }
      if (signal.aborted || location.href !== startingUrl) {
        return;
      }
      revealOriginal(target, surface, needsFrame);
      await Promise.all([animateCurtain(surface, false, true, signal), pull.show(true)]);
      if (!signal.aborted) {
        pull.focus();
      }
    } catch {
      if (!signal.aborted && !surface.hidden) {
        showFrameNotice(surface, target);
      }
    } finally {
      if (!signal.aborted) {
        currentApp.setOpeningNative(false);
      }
      finishTransition(current);
    }
  }

  // 先决定首个历史条目显示哪个界面，再监听浏览器的前进和后退。
  function showInitialView(): void {
    const reveal = initial.searchParams.has(revealFlag);
    const original =
      !reveal &&
      (initial.searchParams.has(nativeFlag) ||
        history.state?.[nativeFlag] === true ||
        (!history.state?.entryId && nativeMode()));
    const page = original ? undefined : readInitialPage(document, originalUrl);
    if (adapter && page) {
      const current = beginTransition();
      void showEnhanced(adapter, page, originalUrl, reveal, current.signal).finally(() => finishTransition(current));
    } else {
      rememberMode(original, originalUrl);
      void pull.show(false);
    }
  }

  async function restoreNative(target: URL, signal: AbortSignal): Promise<void> {
    if (target.href !== originalUrl.href && nativeFrame.current()?.url.href !== target.href) {
      const loaded = await nativeFrame.load(target, signal).catch(() => false);
      if (signal.aborted) {
        return;
      }
      if (!loaded) {
        location.replace(nativeLink(target.href));
        return;
      }
    }
    framed = target.href !== originalUrl.href;
    nativeFrame.setVisible(framed);
    lock.set(false, framed);
    document.title = (framed && nativeFrame.current()?.doc.title) || originalTitle;
    await pull.show(false);
    if (!signal.aborted) {
      pull.focus();
    }
  }

  showInitialView();
  window.addEventListener(
    "popstate",
    () => {
      const native = history.state?.[nativeFlag] === true;
      const current = beginTransition();
      const wasNative = framed || root?.inert;
      nativeMode(native);
      enhancedUrl = undefined;
      mounted?.setOpeningNative(false);
      mounted?.setActive(!native);
      if (root) {
        root.hidden = native;
        root.inert = native;
      }
      if (native) {
        history.scrollRestoration = originalScrollRestoration;
        void restoreNative(cleanUrl(new URL(location.href)), current.signal).finally(() => finishTransition(current));
      } else {
        lock.set(Boolean(root));
        nativeFrame.setVisible(false);
        framed = false;
        history.scrollRestoration = "manual";
        void pull.hide(false);
        if (wasNative) {
          focusEnhanced();
        }
        finishTransition(current);
      }
    },
    { capture: true },
  );
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      nativeMode(history.state?.[nativeFlag] === true);
    }
  });
}

async function animateCurtain(
  surface: HTMLElement,
  reveal: boolean,
  animate: boolean,
  signal: AbortSignal,
): Promise<void> {
  const closed = "inset(0 0 100% 0)";
  const open = "inset(0 0 0 0)";
  const motion =
    animate && !prefersReducedMotion()
      ? surface.animate(
          { clipPath: reveal ? [closed, open] : [open, closed] },
          {
            duration: reveal ? 360 : 300,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "forwards",
          },
        )
      : undefined;
  const cancel = () => motion?.cancel();
  if (motion) {
    signal.addEventListener("abort", cancel, { once: true });
    await motion.finished.catch(() => undefined);
    signal.removeEventListener("abort", cancel);
  }
  // 先隐藏增强界面再移除裁剪，拉环可以继续播放自己的动画。
  if (!reveal && !signal.aborted) {
    surface.hidden = true;
  }
  cancel();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", install, { once: true });
} else {
  install();
}
