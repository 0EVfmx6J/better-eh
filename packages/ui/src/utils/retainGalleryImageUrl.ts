interface SharedImageUrl {
  /**
   * 临时图片地址。
   */
  url: string;
  /**
   * 正在使用该地址的组件数。
   */
  readers: number;
}

const urls = new WeakMap<Blob, SharedImageUrl>();

/**
 * 让同一批缩略图复用拼图地址，直到最后一格卸载。
 *
 * @param image 加载完成的图片字节。
 * @return 临时图片地址与释放方法。
 */
export function retainGalleryImageUrl(image: Blob) {
  const entry = urls.get(image) ?? { url: URL.createObjectURL(image), readers: 0 };
  urls.set(image, entry);
  entry.readers++;
  return {
    url: entry.url,
    release() {
      if (--entry.readers === 0) {
        URL.revokeObjectURL(entry.url);
        urls.delete(image);
      }
    },
  };
}
