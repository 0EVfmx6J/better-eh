import type { Thumbnail } from "./gallery";
import type { ReadingGallery } from "./reading-library";

/**
 * 本机和服务器按同一份画廊清单统计的资源数。
 */
export interface BookCounts {
  /**
   * 已写入的详情分页数。
   */
  details: number;
  /**
   * 已缓存的缩略图页数，同一张拼图可以覆盖多页。
   */
  thumbnails: number;
  /**
   * 已写入的阅读页数。
   */
  readers: number;
  /**
   * 已校验并写入的正文图片数。
   */
  images: number;
}

/**
 * 已写入当前站点本地数据库的整本缓存进度。
 */
export interface BookProgress extends BookCounts {
  /**
   * 画廊基本信息，包含规范地址和总页数。
   */
  gallery: ReadingGallery;
  /**
   * 按原站每批大小推算的分页数，取完后为实际值。
   */
  batches: number;
  /**
   * 已成功保存封面。
   */
  cover: boolean;
  /**
   * 用户已主动发起整本缓存，可与普通阅读产生的部分缓存区分。
   */
  manual: boolean;
  /**
   * 整本任务已开始但尚未遍历完毕，刷新后可继续。
   */
  unfinished?: boolean;
  /**
   * 普通阅读或整本任务遇到的失败资源，成功补回后移除对应页码。
   */
  skipped?: {
    /**
     * 阅读页或正文图片失败的页码。
     */
    pages: number[];
    /**
     * 缺失缩略图的页码，拼图按覆盖页码展开。
     */
    thumbnails: number[];
    /**
     * 封面下载或解码失败。
     */
    cover: boolean;
  };
  /**
   * 每次资源写入后递增，避免旧的校验结果覆盖新进度。
   */
  revision: number;
  /**
   * 已保存的图片总字节数。
   */
  bytes: number;
  /**
   * 已成功保存整本内容。
   */
  complete: boolean;
}

/**
 * 由当前设备的页面和图片缓存开关决定的服务器校验范围。
 */
export type BookScope = "all" | "pages" | "images";

/**
 * 同一同步服务中按画廊汇总的资源清单，页码和批次均从一开始。
 */
export interface BookInventory {
  /**
   * 能从服务端快照确定的总页数，未知时为零。
   */
  pages: number;
  /**
   * 服务端已知的详情分页总数，未知时为零。
   */
  batches: number;
  /**
   * 快照或图片关联表中是否有封面记录。
   */
  hasCover: boolean;
  /**
   * 封面文件是否有效。
   */
  cover: boolean;
  /**
   * 有效详情批次。
   */
  details: number[];
  /**
   * 拼图展开并去重后的缩略图页码。
   */
  thumbnails: number[];
  /**
   * 已缓存的阅读页码。
   */
  readers: number[];
  /**
   * 已缓存的正文图片页码。
   */
  images: number[];
}

/**
 * 详情页按页码区分可用的阅读快照与正文图片。
 */
export type BookPageIndex = Pick<BookInventory, "readers" | "images">;

/**
 * 服务器确认的资源和当前操作阶段，仅对本次连接有效。
 */
export interface ServerBookProgress extends BookCounts {
  /**
   * 封面是否已写入服务器。
   */
  cover: boolean;
  /**
   * 全部设备的资源目标，旧服务只能核对本机清单。
   */
  inventory?: Pick<BookInventory, "pages" | "batches" | "hasCover">;
  /**
   * 旧版核对记录可能只有数量，不足以判断具体哪一页已缓存。
   */
  pageIndex?: BookPageIndex;
  /**
   * 通过复核确认未能写入的阅读页和图片，可单独补传。
   */
  failedPages?: number[];
  /**
   * 只有在启用范围内全部核对成功后才标记已校验。
   */
  phase: "checking" | "uploading" | "verifying" | "partial" | "verified" | "failed";
  /**
   * 补传阶段显示已收到写入回执的文件数，复核后才计入缓存。
   */
  upload?: {
    /**
     * 已收到写入回执的文件数。
     */
    sent: number;
    /**
     * 本轮需要补传的文件数。
     */
    total: number;
  };
  /**
   * 最近一次完成核对的本机时间。
   */
  checkedAt?: number;
}

interface SavedBook extends BookProgress {
  /**
   * 当前连接最后一次成功核对的结果。
   */
  lastCheck?: ServerBookProgress;
}

/**
 * 提供整本缓存的读取、续传和清除操作。
 */
export interface BookCache {
  /**
   * 未开启远程缓存时仅保存本机内容。
   */
  serverScope?: BookScope;
  /**
   * 读取本机当前站点保存的画廊。
   *
   * @return 每本画廊的持久化进度。
   */
  list(): Promise<SavedBook[]>;
  /**
   * 按画廊读取本机已保存的阅读页和正文图片页码。
   *
   * @param href 画廊的规范地址。
   * @param thumbnails 已加载的缩略图，包含阅读页地址。
   * @return 实际持久化的页码清单。
   */
  pageIndex(href: string, thumbnails: readonly Thumbnail[]): Promise<BookPageIndex>;
  /**
   * 订阅单页资源提交，普通阅读和整本缓存均在本机事务成功后通知。
   *
   * @param listener 接收画廊、资源类型及页码的回调。
   * @return 停止接收更新的方法。
   */
  onPageSaved(listener: (href: string, kind: keyof BookPageIndex, index: number) => void): () => void;
  /**
   * 阅读器回退到原图地址后仍无法显示时，记录这一页的失败状态。
   *
   * @param href 失败的阅读页地址。
   * @return 将失败记录排在已提交的写入之后。
   */
  readerFailed(href: string): void;
  /**
   * 只查询服务器当前已有的全设备资源。
   *
   * @param progress 本机画廊和已知目标数。
   * @param signal 离开页面时取消查询。
   * @return 按启用范围统计的服务器进度。
   */
  inspect?: (progress: BookProgress, signal: AbortSignal) => Promise<ServerBookProgress | undefined>;
  /**
   * 订阅浏览时产生的本机和服务器缓存进度。
   *
   * @param listener 收到资源写入或校验结果时的回调。
   * @return 取消订阅的方法。
   */
  subscribe(listener: (progress: BookProgress, server?: ServerBookProgress, error?: string) => void): () => void;
  /**
   * 继续保存整本画廊，分别报告本机落盘与服务器校验进度。
   *
   * @param gallery 已规范化地址的画廊信息。
   * @param signal 用户暂停任务的信号。
   * @param report 接收本机和服务器进度，限流后补传时同时告知下载中断原因。
   * @param selection 指定的页码，省略时才按整本清单补齐。
   * @param rebuild 重新缓存整本时先清除已启用的远端缓存以及本机缓存。
   * @return 处理完可下载的资源后完成，跳过的页码通过进度回调返回。
   */
  save(
    gallery: ReadingGallery,
    signal: AbortSignal,
    report: (progress: BookProgress, server?: ServerBookProgress, activePage?: number, interruption?: string) => void,
    selection?: readonly number[],
    rebuild?: boolean,
  ): Promise<void>;
  /**
   * 删除指定画廊的整本缓存。
   *
   * @param href 画廊的规范地址。
   * @return 删除事务完成后返回。
   */
  remove(href: string): Promise<void>;
}
