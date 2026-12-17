import { gunzipSync } from "fflate";
import { ehTagCountUrl } from "./metadata";

const maxCompressedBytes = 4 * 1024 * 1024;
const maxUncompressedBytes = 16 * 1024 * 1024;

/**
 * 优先流式解压，避免首次输入时在主线程一次性展开整张频次表。
 */
async function decompress(buffer: ArrayBuffer, size: number) {
  const bytes = new Uint8Array(size);
  if (typeof DecompressionStream === "undefined") {
    return gunzipSync(new Uint8Array(buffer), { out: bytes });
  }
  const reader = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      return offset === size ? bytes : undefined;
    }
    if (offset + value.length > size) {
      await reader.cancel();
      return undefined;
    }
    bytes.set(value, offset);
    offset += value.length;
  }
}

/**
 * 从上游发布页读取 E-Hentai 标签频次。
 *
 * @return 解压后的统计表，加载或校验失败时返回空值。
 */
export async function loadEhTagCounts(): Promise<string | undefined> {
  if (typeof GM === "undefined" || typeof GM.xmlHttpRequest !== "function") {
    return undefined;
  }

  try {
    const request = GM.xmlHttpRequest({
      method: "GET",
      url: ehTagCountUrl,
      responseType: "blob",
      anonymous: true,
      timeout: 8_000,
      onprogress(event) {
        if (event.loaded > maxCompressedBytes) {
          request.abort();
        }
      },
    });
    const { status, response } = await request;
    if (status !== 200 || !response || response.size < 18 || response.size > maxCompressedBytes) {
      return undefined;
    }
    const buffer = await response.arrayBuffer();
    const size = new DataView(buffer).getUint32(buffer.byteLength - 4, true);
    if (!size || size > maxUncompressedBytes) {
      return undefined;
    }
    const bytes = await decompress(buffer, size);
    return bytes && new TextDecoder().decode(bytes);
  } catch {
    return undefined;
  }
}
