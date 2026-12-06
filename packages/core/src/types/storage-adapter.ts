import type { ReadingLibraryRepository } from "./reading-library";
import type { SearchHistoryRepository } from "./search-history";

/**
 * 为应用提供关联的搜索历史与阅读库。
 */
export interface StorageAdapter {
  /**
   * 负责搜索历史的读写与变更通知。
   */
  readonly searchHistory: SearchHistoryRepository;
  /**
   * 负责浏览历史、阅读进度和稍后阅读。
   */
  readonly readingLibrary: ReadingLibraryRepository;
}
