/**
 * 选择要接管的滚动边缘。只有顶部支持下拉刷新。
 */
export type PullEdgeOptions =
  | {
      /**
       * 当前监听的是滚动容器的哪一端。
       */
      edge: "top";
      /**
       * 请求刷新当前可见的内容。
       *
       * @return 内容刷新完成时结束的 Promise。
       * @throws 刷新操作失败时向调用者传递错误。
       */
      refresh: () => Promise<void>;
    }
  | {
      /**
       * 当前监听的是滚动容器的哪一端。
       */
      edge: "bottom";
    };
