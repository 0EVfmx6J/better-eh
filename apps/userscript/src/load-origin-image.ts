import type { OriginImageLoader } from "@better-eh/core";
import { maxCachedImageBytes } from "@better-eh/core/image-cache";

// 原站图片可能由不同的 CDN 提供。
export const originImageHosts = ["e-hentai.org", "exhentai.org", "ehgt.org", "hath.network", "nhentai.net"];

function canRequestImage(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    originImageHosts.some((host) => url.hostname === host || url.hostname.endsWith("." + host)) &&
    !url.username &&
    !url.password
  );
}

/**
 * 获取原站图片，用于给同步缓存回填。
 *
 * @param source 需要回填的图片地址与重试信息。
 * @param signal 当前图片加载的取消信号。
 * @return 原站图片数据，无法读取时返回空值。
 */
export const loadOriginImage: OriginImageLoader = async (source, signal) => {
  const url = new URL(source.image);
  if (!canRequestImage(url) || signal.aborted) {
    return undefined;
  }
  const sameOrigin = url.origin === location.origin;
  // 原图入口需要站点登录状态，也可能跳转到图片 CDN。
  if (
    (sameOrigin && source.image !== source.originalHref) ||
    typeof GM === "undefined" ||
    typeof GM.xmlHttpRequest !== "function"
  ) {
    const response = await fetch(url, {
      credentials: "same-origin",
      signal,
      cache: source.recovering ? "reload" : "default",
    });
    return response.ok ? { image: await response.blob(), url: response.url || url.href } : undefined;
  }

  return requestImage(url, sameOrigin, source.recovering, signal);
};

const imageTimeout = 10_000;

/**
 * 部分脚本管理器在 abort 后不会结算请求 Promise，必须让等待图片的队列也能退出。
 */
async function requestImage(url: URL, sameOrigin: boolean, recovering: boolean | undefined, signal: AbortSignal) {
  let finish!: () => void;
  const stopped = new Promise<undefined>((resolve) => {
    finish = () => resolve(undefined);
  });
  // 复用 ExHentai 页面直接加载封面时的来源，避免 CDN 拒绝无来源的下载。
  const headers =
    location.origin === "https://exhentai.org" && url.hostname === "s.exhentai.org"
      ? { Referer: "https://exhentai.org/" }
      : undefined;
  const request = GM.xmlHttpRequest({
    method: "GET",
    url: url.href,
    responseType: "blob",
    headers,
    anonymous: !sameOrigin,
    nocache: recovering,
    timeout: imageTimeout,
    onabort: finish,
    ontimeout: finish,
    onprogress: (event) => {
      if (event.loaded > maxCachedImageBytes) {
        abort();
      }
    },
  });
  function abort() {
    finish();
    request.abort();
  }
  const timeout = setTimeout(abort, imageTimeout);
  signal.addEventListener("abort", abort, { once: true });
  try {
    const result = await Promise.race([request, stopped]);
    return result?.status === 200 ? { image: result.response, url: result.finalUrl || url.href } : undefined;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
