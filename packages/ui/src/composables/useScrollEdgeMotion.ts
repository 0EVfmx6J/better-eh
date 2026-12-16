import { onScopeDispose, reactive, type Ref } from "vue";

const restDelta = 0.15;
const restSpeed = 3;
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
  let animationFrame = 0;

  function stop(): void {
    cancelAnimationFrame(animationFrame);
  }

  function settle(target: number, velocity = 0): void {
    stop();
    const initial = position.y - target;
    if (reducedMotion.value || (initial === 0 && velocity === 0)) {
      position.y = target;
      return;
    }
    // 原弹簧的质量为 1、阻尼为 37、刚度为 340，特征根为 -17 和 -20。
    // 从释放时的实际位置和速度求解，丢帧或中途重新抓住时无需逐帧积分。
    const amplitude = (velocity + 20 * initial) / 3;
    const started = performance.now();
    function frame(now: number) {
      const seconds = Math.max(0, now - started) / 1000;
      const slow = amplitude * Math.exp(-17 * seconds);
      const fast = (initial - amplitude) * Math.exp(-20 * seconds);
      const distance = slow + fast;
      const speed = -17 * slow - 20 * fast;
      if (reducedMotion.value || (Math.abs(distance) <= restDelta && Math.abs(speed) <= restSpeed)) {
        position.y = target;
        return;
      }
      position.y = target + distance;
      animationFrame = requestAnimationFrame(frame);
    }
    animationFrame = requestAnimationFrame(frame);
  }

  function rebound(speed: number, impactAge = 0): boolean {
    if (reducedMotion.value || speed < minReboundSpeed) {
      return false;
    }
    stop();
    // 临界阻尼弹簧从零位移开始时，曲线初始斜率正好等于进入边缘的速度。
    // 惯性越快时提高阻尼，限制回弹的最大位移。
    const decay = Math.max(18.5, speed / (Math.E * maxReboundDistance));
    const started = performance.now() - Math.min(maxImpactAge, impactAge);
    const frame = (now: number) => {
      const seconds = Math.max(0, now - started) / 1000;
      const stretch = speed * seconds * Math.exp(-decay * seconds);
      if (reducedMotion.value || (seconds > 1 / decay && stretch < restDelta)) {
        position.y = 0;
        return;
      }
      position.y = stretch;
      animationFrame = requestAnimationFrame(frame);
    };
    frame(performance.now());
    return true;
  }

  onScopeDispose(stop);
  return { position, settle, rebound, stop };
}
