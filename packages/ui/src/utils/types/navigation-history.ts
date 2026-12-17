import type { InitialPage, ReadingGallery } from "@better-eh/core";
import type { LibraryPage } from "./reading-library-route";

/**
 * 当前站点的页面，或脚本提供的本地页面。
 */
export type Page =
  | InitialPage
  | LibraryPage
  | {
      /**
       * 标识脚本内的偏好或同步设置页面。
       */
      kind: "sync-settings";
      /**
       * 设置页面标题。
       */
      title: string;
    }
  | {
      /**
       * 脚本偏好设置。
       */
      kind: "preferences";
      /**
       * 设置页面的标题。
       */
      title: string;
    }
  | {
      /**
       * 本机缓存任务列表。
       */
      kind: "books";
      /**
       * 显示在页面和浏览器标签栏上的标题。
       */
      title: string;
    };

/**
 * 记录阅读队列包含的画廊和当前章节。
 */
export interface QueuePosition {
  /**
   * 阅读队列中的画廊，顺序就是章节播放顺序。
   */
  chapters: readonly ReadingGallery[];
  /**
   * 章节在当前阅读队列中的索引，从零开始。
   */
  chapter: number;
}

/**
 * Better EH 保存在浏览器历史条目里的导航信息。
 */
export interface NavigationState {
  /**
   * 脚本为浏览器历史条目分配的唯一标识。
   */
  entryId?: string;
  /**
   * 这个历史条目是否由 Better EH 的站内导航创建。
   */
  betterEh?: boolean;
  /**
   * 进入当前条目之前显示的页面地址。
   */
  previousUrl?: string;
  /**
   * 进入当前条目之前的页面类型。
   */
  previousKind?: Page["kind"];
  /**
   * 该条目携带的阅读队列和当前章节。
   */
  readingQueue?: QueuePosition;
}
