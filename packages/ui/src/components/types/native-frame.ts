/**
 * 原站嵌入失败时的备用地址和关闭提示后需要恢复焦点的入口。
 */
export interface FrameNotice {
  /**
   * 可在新标签页直接打开的地址。
   */
  href: string;
  /**
   * 用户点击的原站链接，可能来自导航栏或重试区域。
   */
  trigger: HTMLAnchorElement;
}
