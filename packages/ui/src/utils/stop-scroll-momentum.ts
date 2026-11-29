import { afterRenderedFrame } from "./after-rendered-frame";

/**
 * 先停止浏览器的惯性滚动，再执行需要精确定位的跳转。
 *
 * @param viewport 当前滚动容器或用于换算触点的可视视口。
 * @return 浏览器绘制过禁止滚动的一帧后完成的 Promise。
 */
export async function stopScrollMomentum(viewport: HTMLElement): Promise<void> {
  // 让 WebKit 在禁止滚动的状态下绘制一帧，停止惯性滚动。
  viewport.classList.add("stop-scroll");
  await afterRenderedFrame();
  viewport.classList.remove("stop-scroll");
}
