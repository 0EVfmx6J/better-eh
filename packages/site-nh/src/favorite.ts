import { readText, type GalleryFavorite, type SiteDocument } from "@better-eh/core";
import { t } from "@better-eh/core/messages";

function accessToken(): string | undefined {
  const cookie = document.cookie.match(/(?:^|;\s*)access_token=([^;]+)/)?.[1];
  if (cookie) {
    return decodeURIComponent(cookie);
  }
}

async function submitFavorite(url: URL, saved: boolean): Promise<boolean> {
  if (url.origin !== location.origin) {
    throw new Error(t("site.favorite.editOnSite"));
  }
  const method = saved ? "POST" : "DELETE";
  const options = { credentials: "same-origin", redirect: "error" } as const;
  const send = (token: string) => fetch(url, { ...options, method, headers: { Authorization: "User " + token } });
  const token = accessToken();
  let response = token ? await send(token) : undefined;
  // 仅在凭据缺失或过期时刷新登录态并重试一次。其他错误留给用户决定是否重试。
  if (!response || response.status === 401) {
    const refresh = await fetch(new URL("/auth/refresh", url), { ...options, method: "POST" });
    const refreshedToken = refresh.ok && accessToken();
    if (!refreshedToken) {
      throw new Error(t("site.access.signInRetry"));
    }
    response = await send(refreshedToken);
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error(t("site.access.signInRetry"));
  }
  if (!response.ok) {
    throw new Error(t("site.favorite.http", { code: response.status }));
  }

  const result: unknown = await response.json();
  if (!result || typeof result !== "object" || !("favorited" in result) || typeof result.favorited !== "boolean") {
    throw new Error(t("site.favorite.check"));
  }
  return result.favorited;
}

/**
 * 读取 nHentai 收藏按钮的真实状态，并在已登录时提供提交入口。
 *
 * @param doc 当前原站文档或从同源请求得到的 DOM 片段。
 * @param base 用于解析相对地址的当前页 URL。
 * @param id 画廊编号或要创建的界面元素 ID。
 * @return 可用的站点收藏状态和提交方法，按钮不可用时返回空值。
 */
export function galleryFavorite(doc: SiteDocument, base: URL, id: string): GalleryFavorite | undefined {
  const control = doc.querySelector("button#favorite:not([disabled])");
  const label = readText(control?.querySelector(".text"));
  if (label !== "Favorite" && label !== "Unfavorite") {
    return undefined;
  }
  return galleryFavoriteAction(base, id, label === "Unfavorite");
}

/**
 * 按画廊编号构造收藏操作，在点击时读取当前浏览器的登录状态。
 *
 * @param base 画廊详情地址。
 * @param id 原站画廊编号。
 * @param saved 已确认的收藏状态。
 * @return 收藏状态及使用当前登录状态提交变更的方法。
 */
export function galleryFavoriteAction(base: URL, id: string, saved: boolean): GalleryFavorite {
  const url = new URL(`/api/v2/galleries/${id}/favorite`, base);
  return { saved, submit: (enabled) => submitFavorite(url, enabled) };
}
