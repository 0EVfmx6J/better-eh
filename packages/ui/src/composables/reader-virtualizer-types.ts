import type { ReaderFrame } from "@better-eh/core";

/**
 * 阅读器虚拟列表布局、预加载和滚动跟踪需要的数据。
 */
export interface ReaderVirtualizerProps {
  /**
   * 承载阅读内容或列表的滚动元素。
   */
  viewport: HTMLElement | null;
  /**
   * 插入内容或测量图片时保持滚动边缘位置。
   *
   * @return 找到可用锚点并保持了它的位置时返回真。
   */
  preserveEdgePosition: () => Promise<boolean>;
  /**
   * 当前已经加载的正文帧。
   */
  frames: readonly (ReaderFrame & {
    /**
     * 帧所属章节在阅读队列中的索引。
     */
    chapter: number;
  })[];
  /**
   * 阅读位置之后应保留或预加载的页数。
   */
  pagesAhead: number;
  /**
   * 阅读位置之前应保留或预加载的页数。
   */
  pagesBehind: number;
  /**
   * 拖动进度条等交互期间是否暂停邻页预加载。
   */
  preloadPaused: boolean;
  /**
   * 阅读器两端为尚未加载内容保留的占位记录。
   */
  buffer: {
    /**
     * 阅读位置之前的缓冲占位键。
     */
    head: readonly string[];
    /**
     * 阅读位置之后的缓冲占位键。
     */
    tail: readonly string[];
  };
  /**
   * 容器记录的纵向滚动位置，单位为像素。
   */
  scrollTop: number;
  /**
   * 是否根据当前视口位置更新阅读页码。
   */
  trackPosition: boolean;
  /**
   * 是否正在执行返回顶部操作。
   */
  returningToTop: boolean;
  /**
   * 当前加载失败、等待重试的图片地址。
   */
  brokenImages: ReadonlySet<string>;
  /**
   * 加载前一页或上一章失败时显示的说明。
   */
  loadPreviousFailure?: string;
}

/**
 * 虚拟列表中的一行，可以是正文页或等待加载的占位。
 */
export type ReaderSlot =
  | {
      /**
       * 用于查词或标记这条记录的稳定键。
       */
      key: string;
      /**
       * 正文图片所在的阅读帧。
       */
      frame: ReaderVirtualizerProps["frames"][number];
      /**
       * 条目在列表中的零起始序号。
       */
      position: number;
    }
  | {
      /**
       * 用于查词或标记这条记录的稳定键。
       */
      key: string;
    };
