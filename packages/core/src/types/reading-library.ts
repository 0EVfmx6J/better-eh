import type { GallerySummary } from "./gallery";
import type { SyncDevice } from "./sync-device";

/**
 * 本地阅读库用于显示画廊的最小信息。
 */
export type ReadingGallery = Pick<GallerySummary, "href" | "title" | "cover" | "pages">;

/**
 * 可以恢复阅读的具体页码和地址。
 */
export interface ReadingProgress {
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 从 1 开始的正文页码。
   */
  index: number;
}

/**
 * 画廊的一条浏览记录，可能已有阅读进度。
 */
export interface ReadingHistoryEntry {
  /**
   * 对应的画廊信息或返回详情页的地址。
   */
  gallery: ReadingGallery;
  /**
   * 最后一次浏览这条记录的时间戳，单位为毫秒。
   */
  visitedAt: number;
  /**
   * 最近一次同步浏览发生的设备类型。
   */
  sourceDevice?: SyncDevice;
  /**
   * 上次阅读进度或在当前图片内的相对位置。
   */
  progress?: ReadingProgress;
}

/**
 * 用户主动存入稍后阅读的一项画廊。
 */
export interface ReadLaterEntry {
  /**
   * 对应的画廊信息或返回详情页的地址。
   */
  gallery: ReadingGallery;
  /**
   * 加入稍后阅读的时间戳，单位为毫秒。
   */
  savedAt: number;
  /**
   * 将记录加入稍后阅读的设备类型。
   */
  sourceDevice?: SyncDevice;
}

/**
 * 当前存储中的浏览历史和稍后阅读列表。
 */
export interface ReadingLibrary {
  /**
   * 按最近浏览维护的历史记录。
   */
  history: ReadingHistoryEntry[];
  /**
   * 用户保存的稍后阅读列表。
   */
  later: ReadLaterEntry[];
  /**
   * 按画廊地址保存的续读位置，可以独立于浏览历史。
   */
  progress?: Record<string, ReadingProgress>;
}

/**
 * 描述从阅读库里移除一项或多项的操作。
 */
export type ReadingLibraryRemoval =
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "remove-from-later";
      /**
       * 指向这条记录对应的站内地址。
       */
      href: string;
    }
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "remove-from-history";
      /**
       * 指向这条记录对应的站内地址。
       */
      href: string;
    }
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "remove-many";
      /**
       * 指明操作或当前页面所属的阅读库分组。
       */
      section: "history" | "later";
      /**
       * 本次批量操作涉及的画廊地址。
       */
      hrefs: readonly string[];
    };

/**
 * 描述可以持久化到阅读库的操作。
 */
export type ReadingLibraryChange =
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "visit";
      /**
       * 对应的画廊信息或返回详情页的地址。
       */
      gallery: ReadingGallery;
      /**
       * 上次阅读进度或在当前图片内的相对位置。
       */
      progress?: ReadingProgress;
    }
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "save-for-later";
      /**
       * 对应的画廊信息或返回详情页的地址。
       */
      gallery: ReadingGallery;
    }
  | {
      /**
       * 区分具体的阅读库变更操作。
       */
      type: "save-many-for-later";
      /**
       * 本次要批量加入稍后阅读的画廊。
       */
      galleries: readonly ReadingGallery[];
    }
  | ReadingLibraryRemoval;

/**
 * 读写阅读库的接口，分别负责读取、变更和监听。
 */
export interface ReadingLibraryRepository {
  /**
   * 异步读取当前持久化的阅读库。
   *
   * @return 当前持久化的阅读库。
   * @throws 浏览器存储无法访问或数据无法读取时抛出。
   */
  read(): Promise<ReadingLibrary>;
  /**
   * 执行指定变更并返回写入后的阅读库。
   *
   * @param change 要按顺序写入的阅读库变更。
   * @param changedAt 操作发生的时间戳，单位为毫秒。
   * @return 完成写入后的阅读库。
   * @throws 无法读取现有记录或持久化变更时抛出。
   */
  apply(change: ReadingLibraryChange, changedAt?: number): Promise<ReadingLibrary>;
  /**
   * 订阅其他界面发来的存储变更，并返回解除订阅方法。
   *
   * @param onChange 其他窗口写入记录时运行的回调。
   * @return 用于解除订阅的函数。
   */
  subscribe?(onChange: (library?: ReadingLibrary) => void): () => void;
}
