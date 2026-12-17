import { t } from "@better-eh/ui";

const lockStyles = `
  html { overscroll-behavior-y: none !important; }
  html, body {
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
    width: auto !important;
    min-width: 0 !important;
    max-width: none !important;
  }
`;

/**
 * 增强界面显示时，隐藏原站内容并暂停原站的滚动。
 *
 * @param interfaceIds 锁定原站时仍须保持可见的界面节点 ID 集合。
 * @return 用于切换锁定状态的接口。
 */
export function createDocumentLock(interfaceIds: ReadonlySet<string>) {
  const style = document.createElement("style");
  const interfaces = Array.from(interfaceIds, (id) => "#" + CSS.escape(id)).join(", ");
  // inert 只禁用交互。暂停原站布局，避免它在增强界面底下继续加载背景图和懒加载图片。
  style.textContent = `${lockStyles}\nbody > :not(:is(${interfaces})) { display: none !important; }`;
  const originalViewport = document.querySelector<HTMLMetaElement>("meta[name='viewport']");
  const originalContent = originalViewport?.getAttribute("content");
  const viewport = originalViewport ?? document.createElement("meta");
  const disabled = new Set<Element>();
  let previousScroll: [number, number] | undefined;

  function disableOriginal(): void {
    for (const element of document.body.children) {
      if (interfaceIds.has(element.id) || element.hasAttribute("inert")) {
        continue;
      }
      element.setAttribute("inert", "");
      disabled.add(element);
    }
  }

  function set(locked: boolean, framed = false): void {
    if (locked || framed) {
      disableOriginal();
    } else {
      for (const element of disabled) {
        element.removeAttribute("inert");
      }
      disabled.clear();
    }
    if (locked || framed) {
      if (!style.isConnected) {
        previousScroll = [window.scrollX, window.scrollY];
        document.head.append(style);
      }
      viewport.name = "viewport";
      viewport.content = "width=device-width, initial-scale=1, viewport-fit=cover";
      if (!viewport.isConnected) {
        document.head.append(viewport);
      }
    } else {
      style.remove();
      if (!originalViewport) {
        viewport.remove();
      } else if (originalContent === null || originalContent === undefined) {
        viewport.removeAttribute("content");
      } else {
        viewport.content = originalContent;
      }
      if (previousScroll) {
        window.scrollTo(...previousScroll);
      }
      previousScroll = undefined;
    }
  }

  return { set };
}

/**
 * 管理显示原站页面的 iframe，按需加载并读取同源页面。
 *
 * @param id 画廊编号或要创建的界面元素 ID。
 * @return 原站 iframe 的加载、显隐和当前页面读取接口。
 */
export function createNativeFrame(id: string) {
  let frame: HTMLIFrameElement | undefined;

  function current() {
    try {
      const doc = frame?.contentDocument;
      if (!doc || doc.URL === "about:blank") {
        return undefined;
      }
      return { doc, url: new URL(doc.URL) };
    } catch {
      return undefined;
    }
  }

  function setVisible(visible: boolean): void {
    if (!frame) {
      return;
    }
    frame.style.visibility = visible ? "visible" : "hidden";
    frame.inert = !visible;
  }

  async function load(url: URL, signal: AbortSignal): Promise<boolean> {
    signal.throwIfAborted();
    if (current()?.url.href === url.href) {
      return true;
    }
    frame?.remove();
    const next = document.createElement("iframe");
    next.id = id;
    next.title = t("navigation.native.title");
    next.style.cssText =
      "position:fixed;inset:0;z-index:2147483645;width:100%;height:100%;border:0;background:white;visibility:hidden";
    next.inert = true;
    frame = next;
    const loaded = await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => finish(false), 8000);
      function finish(success: boolean): void {
        clearTimeout(timer);
        next.removeEventListener("load", onLoad);
        signal.removeEventListener("abort", cancel);
        resolve(success);
      }
      function cancel(): void {
        finish(false);
      }
      function onLoad(): void {
        if (frame === next && current()) {
          finish(true);
        }
      }
      signal.addEventListener("abort", cancel, { once: true });
      next.addEventListener("load", onLoad);
      document.body.append(next);
      // 替换空白 iframe 的历史记录，打开原站时就不会多出一步后退。
      next.contentWindow?.location.replace(url.href);
    });
    if (!loaded) {
      next.remove();
      if (frame === next) {
        frame = undefined;
      }
    }
    return loaded;
  }

  return { current, setVisible, load };
}
