<script setup lang="ts">
import { ArrowDown } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { useTemplateRef, watch } from "vue";
import { t } from "../i18n";
import LoadingSpinner from "./LoadingSpinner.vue";

defineProps<{
  /**
   * 锚点相对于滚动视口顶端的像素距离。
   */
  offset: number;
  /**
   * 下拉距离是否已经达到松手刷新所需的阈值。
   */
  ready?: boolean;
  /**
   * 刷新请求是否还在进行。
   */
  refreshing?: boolean;
  /**
   * 手指开始拉动边缘时的位置和当时的视口偏移。
   */
  edge?: "bottom";
}>();

const reveal = useTemplateRef("reveal");
const visual = window.visualViewport;

function positionChip(): void {
  const element = reveal.value;
  if (!element || !visual) {
    return;
  }
  if (visual.scale <= 1.01) {
    element.style.removeProperty("--scroll-edge-center");
    element.style.removeProperty("--scroll-edge-scale");
    return;
  }

  const bounds = element.getBoundingClientRect();
  const left = Math.max(bounds.left, visual.offsetLeft);
  const right = Math.min(bounds.right, visual.offsetLeft + visual.width);
  element.style.setProperty("--scroll-edge-center", (left + right) / 2 - bounds.left + "px");
  element.style.setProperty("--scroll-edge-scale", String(1 / visual.scale));
}

watch(reveal, positionChip, { flush: "post" });
useEventListener(() => (reveal.value ? visual : null), ["resize", "scroll"], positionChip, { passive: true });
</script>

<template>
  <div
    v-if="offset > 0"
    ref="reveal"
    class="scroll-edge-reveal"
    :style="{ height: offset + 'px' }"
    :aria-hidden="edge ? undefined : true"
    :role="edge ? 'status' : undefined"
  >
    <span v-if="edge === 'bottom'" class="scroll-edge-chip">{{ t("common.scroll.end") }}</span>
    <span v-else class="scroll-edge-chip pull-refresh-chip">
      <LoadingSpinner v-if="refreshing" :size="16" />
      <ArrowDown v-else :size="16" :class="{ 'pull-refresh-ready': ready }" />
      {{ refreshing ? t("common.status.refreshing") : ready ? t("common.scroll.release") : t("common.scroll.pull") }}
    </span>
  </div>
</template>
