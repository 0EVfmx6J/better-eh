import { gunzipSync } from "fflate";

/**
 * 解开构建时内嵌的样式、词表或许可资源。
 *
 * @param packed 经过 gzip 压缩和 Base64 编码的文本。
 * @return 原始 UTF-8 文本。
 */
export function unpackText(packed: string): string {
  const bytes = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(gunzipSync(bytes));
}

/**
 * 可读版传入原始对象，单文件版传入同一份 JSON 的 gzip 和 Base64 编码。
 *
 * @param data 运行库中的对象或压缩版的内嵌字符串。
 * @return 还原后的资源对象。
 */
export function readResource<T>(data: T | string): T {
  return typeof data === "string" ? JSON.parse(unpackText(data)) : data;
}
