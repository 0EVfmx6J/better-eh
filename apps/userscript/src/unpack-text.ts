import { gunzipSync } from "fflate";

/**
 * 解开构建时内嵌到用户脚本中的样式、语言和许可资源。
 *
 * @param packed 经过 gzip 压缩和 Base64 编码的文本。
 * @return 原始 UTF-8 文本。
 */
export function unpackText(packed: string): string {
  const bytes = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(gunzipSync(bytes));
}

/**
 * 按共用键表还原各语言的预编译消息。
 *
 * @param packed 打包后的键表和译文。
 * @return Vue I18n 的语言资源。
 */
export function unpackMessages(packed: string) {
  const [keys, locales]: [string[], [string, unknown[]][]] = JSON.parse(unpackText(packed));
  return Object.fromEntries(
    locales.map(([language, values]) => [language, Object.fromEntries(keys.map((key, index) => [key, values[index]]))]),
  );
}
