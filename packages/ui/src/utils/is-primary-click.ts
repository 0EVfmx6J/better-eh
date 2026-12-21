/**
 * 阅读器轻点时允许的指针位移，单位为 CSS 像素。
 */
export const readerTapTolerance = 9;

/**
 * 判断能否拦截点击做站内导航，同时保留中键和组合键的浏览器默认行为。
 *
 * @param event 浏览器发出的鼠标事件。
 * @return 没有组合键且允许站内接管的主键点击返回真。
 */
export function isPrimaryClick(event: MouseEvent): boolean {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}
