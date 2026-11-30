import type { Ref } from "vue";
import type { PullEdgeOptions } from "../utils/scroll-edge-geometry";
import { useScrollEdgeGesture } from "./useScrollEdgeGesture";
import { useScrollEdgeHandoff } from "./useScrollEdgeHandoff";
import { useScrollEdgeStretch } from "./useScrollEdgeStretch";

/**
 * 接管单侧滚动边缘的手势、回弹和加载交接。
 *
 * @param surface 接收滚动和触摸事件的容器。
 * @param indicatorEnabled 当前是否允许显示这一端的刷新或结束提示。
 * @param bounceAtLoadingEdge 需要继续加载内容时是否启用边缘反馈。
 * @param reducedMotion 系统是否要求减少动画。
 * @param options 构造时所需的选项，字段含义见对应类型。
 * @return 当前边缘位移、提示状态和加载交接用的方法。
 */
export function useScrollEdgePull(
  surface: Readonly<Ref<HTMLElement | null>>,
  indicatorEnabled: Readonly<Ref<boolean>>,
  bounceAtLoadingEdge: Readonly<Ref<boolean>>,
  reducedMotion: Readonly<Ref<boolean>>,
  options: PullEdgeOptions,
) {
  const stretch = useScrollEdgeStretch(options.edge, indicatorEnabled, bounceAtLoadingEdge, reducedMotion);
  const handoff = useScrollEdgeHandoff(surface, stretch);
  const gesture = useScrollEdgeGesture(surface, indicatorEnabled, reducedMotion, options, stretch, handoff);
  return { ...stretch.feedback, ...gesture };
}
