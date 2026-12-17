import type { SyncDevice } from "./sync-device";

/**
 * 最近搜索的一条词条及来源设备。
 */
export interface SearchHistoryEntry {
  /**
   * 用户提交的查询词。
   */
  term: string;
  /**
   * 最近一次同步搜索发生的设备类型。
   */
  sourceDevice?: SyncDevice;
}

/**
 * 读取和修改最近搜索词的存储接口。
 */
export interface SearchHistoryRepository {
  /**
   * 读取最近搜索词。
   *
   * @return 按从新到旧排列的词条。
   */
  read(): Promise<SearchHistoryEntry[]>;
  /**
   * 保存一次搜索。
   *
   * @param term 用户提交的搜索词。
   * @param searchedAt 搜索发生的时间。
   * @return 保存后最新的搜索词。
   */
  remember(term: string, searchedAt: number): Promise<SearchHistoryEntry[]>;
  /**
   * 清空搜索历史。
   *
   * @return 操作完成后的词条。
   */
  clear(): Promise<SearchHistoryEntry[]>;
  /**
   * 接收其他标签页或同步操作更新的搜索历史。
   *
   * @param onChange 收到新数据时运行的回调。
   * @return 解除订阅的方法。
   */
  subscribe?(onChange: (entries: SearchHistoryEntry[]) => void): () => void;
}
