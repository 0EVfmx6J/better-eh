import { onScopeDispose, type Ref } from "vue";
import { getFlightCenter } from "../utils/flight-geometry";

/**
 * 把反馈图标从触发位置移动到目标控件，并能取消未结束的动画。
 *
 * @param token 参与飞行动画、带有独立位置的图标节点。
 * @param reducedMotion 系统是否要求减少动画。
 * @return 开始或取消图标反馈动画的方法。
 */
export function useIconFlight(token: Readonly<Ref<HTMLElement | null>>, reducedMotion: Readonly<Ref<boolean>>) {
  let flight: Animation | undefined;
  let arrival: Animation | undefined;

  function cancel(): void {
    flight?.cancel();
    arrival?.cancel();
  }

  function fly(start: ReturnType<typeof getFlightCenter>, destination: Element | undefined): boolean {
    if (!start || !destination || !token.value || reducedMotion.value) {
      return false;
    }
    const end = getFlightCenter(destination);
    if (!end) {
      return false;
    }
    cancel();

    const arcHeight = Math.min(160, Math.hypot(end.x - start.x, end.y - start.y) * 0.35);
    const frames = Array.from({ length: 9 }, (_, step) => {
      const progress = step / 8;
      const x = start.x + (end.x - start.x) * progress;
      const y = start.y + (end.y - start.y) * progress - arcHeight * progress * (1 - progress);
      return {
        transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 - 0.45 * progress})`,
        opacity: 1 - 0.8 * progress ** 4,
      };
    });

    flight = token.value.animate(frames, { duration: 440, easing: "cubic-bezier(.25, .75, .35, 1)" });
    flight.onfinish = () => {
      if (!destination.isConnected || reducedMotion.value) {
        return;
      }
      arrival = destination.animate([{ scale: "1" }, { scale: "1.23", offset: 0.42 }, { scale: "1" }], {
        duration: 220,
        easing: "ease-out",
      });
    };
    return true;
  }

  onScopeDispose(cancel);
  return { cancel, fly };
}
