import { h, render } from "vue";
import { Button, themeStorageKey, t, locale } from "@better-eh/ui";
import { styles } from "./runtime-resources";

/**
 * 读取系统是否启用了减少动态效果。
 *
 * @return 系统偏好减少动态效果时返回真。
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pullTheme(): "light" | "dark" {
  try {
    const saved = localStorage.getItem(themeStorageKey);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // 原站页面可能无法读写浏览器存储。
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * 在原站界面提供切回 Better EH 的手势和按钮。
 *
 * @param id 画廊编号或要创建的界面元素 ID。
 * @param resume 重新显示增强界面时运行的异步操作。
 * @return 显示、隐藏或聚焦原站切换入口的方法。
 */
export function createNativePull(id: string, resume: () => Promise<void>) {
  const host = document.createElement("div");
  host.id = id;
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles.pull;
  shadow.append(style);
  render(
    h(Button, { appearance: "plain", label: t("navigation.native.return"), tooltip: true, onClick: activate }, () => [
      h("span", { class: "cord" }),
      h("span", { class: "handle" }),
    ]),
    shadow,
  );
  const button = shadow.querySelector("button")!;
  const cord = button.querySelector<HTMLElement>(".cord")!;
  const handle = button.querySelector<HTMLElement>(".handle")!;
  const stowed = "translateY(calc(-100% - 48px - env(safe-area-inset-top)))";
  const resting = "translateY(0)";

  let movement: Animation | undefined;
  let presentation = 0;

  async function activate() {
    const current = presentation;
    button.disabled = true;
    let pull: Animation[] = [];
    if (!prefersReducedMotion()) {
      const timing = { duration: 140, easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)", fill: "forwards" } as const;
      const stretch = 1 + 17 / cord.offsetHeight;
      pull = [
        cord.animate({ transform: ["scaleY(1)", `scaleY(${stretch})`] }, timing),
        handle.animate({ transform: ["translateY(0)", "translateY(17px)"] }, timing),
      ];
      await Promise.allSettled(pull.map((animation) => animation.finished));
    }
    try {
      if (current === presentation && host.isConnected) {
        await resume();
      }
    } finally {
      pull.forEach((animation) => animation.cancel());
      if (current === presentation) {
        button.disabled = false;
      }
    }
  }

  async function show(animate: boolean): Promise<void> {
    const current = ++presentation;
    button.dataset.theme = pullTheme();
    button.lang = locale.value;
    button.title = t("navigation.native.return");
    button.setAttribute("aria-label", button.title);
    button.disabled = true;
    document.body.append(host);
    await move(resting, animate, 70);
    if (current === presentation) {
      button.disabled = false;
    }
  }

  async function hide(animate: boolean): Promise<void> {
    const current = ++presentation;
    button.disabled = true;
    await move(stowed, animate);
    if (current === presentation) {
      host.remove();
    }
  }

  async function move(to: string, animate: boolean, delay = 0): Promise<void> {
    movement?.cancel();
    const from = to === stowed ? resting : stowed;
    host.style.transform = to;
    if (!animate || prefersReducedMotion()) {
      return;
    }
    const motion = host.animate(
      { transform: [from, to] },
      {
        duration: 260,
        delay,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "backwards",
      },
    );
    movement = motion;
    await motion.finished.catch(() => undefined);
    if (movement === motion) {
      movement = undefined;
    }
  }

  return { show, hide, focus: () => button.focus({ preventScroll: true }) };
}
