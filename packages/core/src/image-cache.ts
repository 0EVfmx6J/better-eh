// 缓存接口的外层密文类型。
export const imageCacheContentType = "application/vnd.better-eh.image-cache";

// 单张图片字节上限，限制整个 HPKE 消息在内存中的大小。
export const maxCachedImageBytes = 32 * 1024 * 1024;

const imageTypes = {
  jpg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
} as const;

/**
 * 读取缓存文件扩展名对应的图片类型。
 *
 * @param extension 缓存文件扩展名。
 * @return 对应的图片类型，未知格式返回空值。
 */
export function cachedImageType(extension: string): string | undefined {
  return Object.hasOwn(imageTypes, extension) ? imageTypes[extension as keyof typeof imageTypes] : undefined;
}

/**
 * 根据文件头识别支持的图片格式。
 *
 * @param bytes 图片字节。
 * @return 对应的文件扩展名，未知格式返回空值。
 */
export function cachedImageExtension(bytes: Uint8Array): string | undefined {
  const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
  if (starts([255, 216, 255])) {
    return "jpg";
  }
  if (starts([137, 80, 78, 71, 13, 10, 26, 10])) {
    return "png";
  }
  const header = String.fromCharCode(...bytes.subarray(0, 16));
  if (/^GIF8[79]a/.test(header)) {
    return "gif";
  }
  if (header.startsWith("RIFF") && header.slice(8, 12) === "WEBP") {
    return "webp";
  }
  if (header.slice(4, 8) === "ftyp" && /^(avif|avis)$/.test(header.slice(8, 12))) {
    return "avif";
  }
}
