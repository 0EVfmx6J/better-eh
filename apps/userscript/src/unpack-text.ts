import { gunzipSync } from "fflate";

/**
 * 解开构建时内嵌到用户脚本中的样式和语言资源。
 *
 * @param packed 经过 gzip 压缩和 Base64 编码的文本。
 * @return 原始 UTF-8 文本。
 */
export function unpackText(packed: string): string {
  const bytes = Uint8Array.from(atob(packed), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(gunzipSync(bytes));
}
