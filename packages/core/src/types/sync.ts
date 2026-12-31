import type { TagPreferences } from "../tag-picks";
import type { ReadingHistoryEntry, ReadLaterEntry, ReadingProgress } from "./reading-library";
import type { SavedSearch } from "./saved-searches";
import type { SyncDevice } from "./sync-device";

/**
 * 整组提交以保证改名、删除和排序原子生效。
 */
interface SavedSearchList {
  /**
   * 按显示顺序排列的组合。
   */
  groups: SavedSearch[];
}

/**
 * 同步接口接受的单条数据操作。
 */
export type SyncMutation =
  | {
      /**
       * 保存本站的选词偏好。
       */
      type: "put-tag-picks";
      /**
       * 合并所用的远程版本。
       */
      baseRevision: number;
      /**
       * 清除时间与选词记录。
       */
      entry: TagPreferences;
    }
  | {
      /**
       * 保存一次搜索。
       */
      type: "put-search";
      /**
       * 用户提交的搜索词。
       */
      term: string;
      /**
       * 操作实际发生的时间。
       */
      searchedAt: number;
      /**
       * 发起本次搜索的设备类型。
       */
      sourceDevice?: SyncDevice;
      /**
       * 本次操作是否来自首次导入。
       */
      initial?: boolean;
    }
  | {
      /**
       * 清空搜索历史。
       */
      type: "clear-search";
    }
  | {
      /**
       * 保存当前站点的有序常用搜索列表。
       */
      type: "put-saved-searches";
      /**
       * 生成列表时看见的远端版本，排队等待期间也不能改变。
       */
      baseRevision: number;
      /**
       * 完整列表，空列表表示删除了最后一个组合。
       */
      entry: SavedSearchList;
    }
  | {
      /**
       * 保存一次画廊访问及可选的续读进度。
       */
      type: "put-history";
      /**
       * 画廊、访问时间及续读页码。
       */
      entry: ReadingHistoryEntry;
      /**
       * 本次操作是否来自首次导入。
       */
      initial?: boolean;
    }
  | {
      /**
       * 从历史移除画廊及续读进度。
       */
      type: "delete-history";
      /**
       * 要移除的画廊地址。
       */
      href: string;
      /**
       * 只删除浏览历史，保留服务上已有的进度。
       */
      keepProgress?: boolean;
    }
  | {
      /**
       * 更新续读位置。
       */
      type: "put-progress";
      /**
       * 续读所属的画廊地址。
       */
      href: string;
      /**
       * 续读位置及更新时间。
       */
      entry: SyncProgressEntry;
    }
  | {
      /**
       * 删除续读位置。
       */
      type: "delete-progress";
      /**
       * 续读所属的画廊地址。
       */
      href: string;
    }
  | {
      /**
       * 将画廊加入稍后阅读。
       */
      type: "put-later";
      /**
       * 画廊及加入时间。
       */
      entry: ReadLaterEntry;
      /**
       * 本次操作是否来自首次导入。
       */
      initial?: boolean;
    }
  | {
      /**
       * 从稍后阅读移除画廊。
       */
      type: "delete-later";
      /**
       * 要移除的画廊地址。
       */
      href: string;
    };

/**
 * 带重试标识及客户端所见版本的操作。
 */
export type SyncChange = SyncMutation & {
  /**
   * 本次操作的 UUID。
   */
  id: string;
  /**
   * 发起操作时已应用的版本。
   */
  baseRevision: number;
};

/**
 * 同步数据在站点内所属的集合。
 */
export type SyncCollection = "search" | "tag-picks" | "saved-searches" | "history" | "progress" | "later";

/**
 * 同步请求需要读取的个人记录范围。
 */
export interface SyncScope {
  /**
   * 读取搜索历史。
   */
  searchHistory: boolean;
  /**
   * 旧客户端没有此项，只向显式启用的设备发送常用搜索。
   */
  savedSearches?: boolean;
  /**
   * 仅显式开启时同步选词偏好。
   */
  tagPicks?: boolean;
  /**
   * 读取浏览历史。
   */
  readingHistory: boolean;
  /**
   * 读取续读位置。
   */
  readingProgress: boolean;
  /**
   * 读取稍后阅读。
   */
  readLater: boolean;
}

/**
 * 单独同步的续读位置及最近更新时间。
 */
export interface SyncProgressEntry {
  /**
   * 续读位置。
   */
  progress: ReadingProgress;
  /**
   * 写入续读位置的时间。
   */
  progressAt: number;
}

interface SearchEntry {
  /**
   * 关键词最后一次搜索的时间。
   */
  searchedAt: number;
  /**
   * 最近一次搜索的设备类型。
   */
  sourceDevice?: SyncDevice;
}

/**
 * 同步记录的内容，空值表示删除或清空。
 */
export type SyncEntry =
  | TagPreferences
  | SearchEntry
  | SavedSearchList
  | ReadingHistoryEntry
  | ReadLaterEntry
  | SyncProgressEntry
  | null;

/**
 * 在当前站点内可以按版本重放的一条记录。
 */
export interface SyncRecord {
  /**
   * 搜索词、常用搜索列表键或画廊地址，空字符串表示清空搜索历史。
   */
  key: string;
  /**
   * 记录所属的数据集合。
   */
  collection: SyncCollection;
  /**
   * 记录内容，空值表示删除。
   */
  entry: SyncEntry;
  /**
   * 记录的最后一次变更在当前站点的版本。
   */
  revision: number;
}

/**
 * 上传变更的处理状态。
 */
export type SyncOutcome = "applied" | "conflict";

interface ChangeOutcome {
  /**
   * 客户端发送的操作编号。
   */
  id: string;
  /**
   * 该操作的处理结果。
   */
  status: SyncOutcome;
}

/**
 * 同步操作结果及从当前游标开始的一页变更。
 */
export interface SyncResponse {
  /**
   * 支持常用搜索的服务端在客户端请求此集合时返回确认。
   */
  supportsSavedSearches?: boolean;
  /**
   * 服务器支持选词偏好同步。
   */
  supportsTagPicks?: boolean;
  /**
   * 应用本页变更后可保存的游标。
   */
  cursor: number;
  /**
   * 是否还有下一页。
   */
  hasMore: boolean;
  /**
   * 按版本递增的变更记录。
   */
  records: SyncRecord[];
  /**
   * 按上传顺序返回各操作的结果。
   */
  outcomes: ChangeOutcome[];
}
