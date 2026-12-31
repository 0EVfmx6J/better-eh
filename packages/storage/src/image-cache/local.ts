const capacity = 32 * 1024 * 1024;

/**
 * 复用当前标签页已加载的图片字节。
 *
 * @return 有容量上限的内存缓存。
 */
export function createLocalImageCache() {
  const images = new Map<string, Blob>();
  let bytes = 0;
  return {
    read: (key: string) => images.get(key),
    clear(matches: (key: string) => boolean) {
      for (const [key, image] of images) {
        if (matches(key)) {
          images.delete(key);
          bytes -= image.size;
        }
      }
    },
    write(key: string, image: Blob): void {
      const previous = images.get(key);
      if (previous === image || image.size > capacity) {
        return;
      }
      bytes -= previous?.size ?? 0;
      images.delete(key);
      images.set(key, image);
      bytes += image.size;
      for (const [old, blob] of images) {
        if (bytes <= capacity) {
          break;
        }
        images.delete(old);
        bytes -= blob.size;
      }
    },
  };
}
