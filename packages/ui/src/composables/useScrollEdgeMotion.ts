import { useSpring } from "@vueuse/motion";
import { onScopeDispose, reactive, type Ref } from "vue";

const minReboundSpeed = 60;
const maxReboundDistance = 40;
const maxImpactAge = 1000 / 60;

/**
 * 控制拉伸回弹动画，按最后的位移和速度延续手势。
 *
 * @param reducedMotion 系统是否要求减少动画。
 * @return 弹簧位移以及回弹、收起和停止动画的方法。
 */
export function useScrollEdgeMotion(reducedMotion: Readonly<Ref<boolean>>) {
  const position = reactive({ y: 0 });
  const spring = { stiffness: 340, damping: 37, restDelta: 0.15, restSpeed: 3, velocity: 0 };
  const { set, stop: stopSpring } = useSpring(position, spring);
  let reboundFrame = 0;

  function stop(): void {
    cancelAnimationFrame(reboundFrame);
    stopSpring();
  }

  function settle(target: number, velocity = 0): void {
    stop();
    if (reducedMotion.value) {
      position.y = target;
    } else {
      spring.velocity = velocity;
      set({ y: target });
    }
  }

  function rebound(speed: number, impactAge = 0): boolean {
    if (reducedMotion.value || speed < minReboundSpeed) {
      return false;
    }
    stop();
    // 临界阻尼弹簧从零位移开始时，曲线初始斜率正好等于进入边缘的速度。
    // 惯性越快时提高阻尼，限制回弹的最大位移。
    const decay = Math.max(spring.damping / 2, speed / (Math.E * maxReboundDistance));
    const started = performance.now() - Math.min(maxImpactAge, impactAge);
    const frame = (now: number) => {
      const seconds = Math.max(0, now - started) / 1000;
      const stretch = speed * seconds * Math.exp(-decay * seconds);
      if (seconds > 1 / decay && stretch < spring.restDelta) {
        position.y = 0;
        return;
      }
      position.y = stretch;
      reboundFrame = requestAnimationFrame(frame);
    };
    frame(performance.now());
    return true;
  }

  onScopeDispose(stop);
  return { position, settle, rebound, stop };
}
