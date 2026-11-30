/**
 * 取得图标在当前视口上的中心坐标。
 *
 * @param element 要读取或检查的 DOM 元素。
 * @return 元素中心相对于当前视口的像素坐标。
 */
export function getFlightCenter(element: Element) {
  const bounds = element.getBoundingClientRect();
  if (!bounds.width || !bounds.height) {
    return undefined;
  }
  const x = bounds.left + bounds.width / 2;
  const y = bounds.top + bounds.height / 2;
  return x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight ? { x, y } : undefined;
}

/**
 * 取书签按钮图标的位置，作为稍后阅读反馈动画的起点。
 *
 * @param source 用户操作的书签控件，可能为空。
 * @return 能取到图标位置时返回中心坐标，否则返回空值。
 */
export function getBookmarkOrigin(source: EventTarget | null) {
  if (source instanceof HTMLElement) {
    return getFlightCenter(source.querySelector("svg") ?? source);
  }
}
