import { inject } from "vue";
import { pageContentKey } from "../routing/pageContentKey";

/**
 * 读取文件路由组件所需的页面状态和站内链接处理方法。
 *
 * @return 当前增强视图提供的页面上下文。
 * @throws 路由组件未挂载在页面内容容器内时抛出。
 */
export function usePageContent() {
  const content = inject(pageContentKey);
  if (!content) {
    throw new Error("缺少页面上下文。");
  }
  return content;
}
