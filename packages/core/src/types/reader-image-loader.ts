import type { ReaderFrame } from "./reader";

/**
 * 从原站读取图片数据。
 *
 * @param source 要请求的图片地址，以及可选的原图和重试信息。
 * @param signal 图片加载的取消信号。
 * @return 原站图片字节或空值。
 */
export type OriginImageLoader = (
  source: Pick<ReaderFrame, "image" | "originalHref" | "recovering">,
  signal: AbortSignal,
) => Promise<OriginImage | undefined>;

interface OriginImage {
  /**
   * 原站返回的图片。
   */
  image: Blob;
  /**
   * 跟随重定向后的图片地址。
   */
  url: string;
}

/**
 * 可用于显示的正文图片及可选的缓存写入操作。
 */
interface CachedImageResult {
  /**
   * 图片在内存和本地整本缓存中共用的键。
   */
  key: string;
  /**
   * 下载或从同步缓存读取的图片。
   */
  image: Blob;
  /**
   * 浏览器成功显示这张图片后写入缓存。
   *
   * @return 触发后台写入，无需等待。
   */
  cache?: () => void;
}

/**
 * 可选的正文图片读取能力。
 *
 * @param frame 需要读取的正文帧。
 * @param signal 图片加载的取消信号。
 * @param onOrigin 即将请求原站时调用。
 * @param priority 根据当前阅读位置动态确定请求顺序。
 * @return 图片数据和显示成功后可调用的回填方法，或回退到原站直连的空值。
 */
export type ReaderImageLoader = (
  frame: ReaderFrame,
  signal: AbortSignal,
  onOrigin?: () => void,
  priority?: () => number,
) => Promise<CachedImageResult | undefined>;

/**
 * 按原站资源地址读取封面或缩略图。
 *
 * @param url 图片资源地址。
 * @param signal 图片加载的取消信号。
 * @param galleryPageHref 缩略图所属批次的详情地址，封面可省略。
 * @param coverHref 详情页封面所属画廊，列表封面可省略。
 * @return 图片和可选的回填方法，或回退到原站直连的空值。
 */
export type GalleryImageLoader = (
  url: string,
  signal: AbortSignal,
  galleryPageHref?: string,
  coverHref?: string,
) => Promise<CachedImageResult | undefined>;
