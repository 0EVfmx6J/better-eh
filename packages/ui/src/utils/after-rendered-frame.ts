/**
 * 等浏览器完成一帧布局，再继续读取元素位置。
 *
 * @return 布局有机会绘制下一帧后完成的 Promise。
 */
export function afterRenderedFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}
