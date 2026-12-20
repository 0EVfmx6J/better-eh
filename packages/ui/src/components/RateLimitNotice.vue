<script setup lang="ts">
import { Clock3 } from "@lucide/vue";
import { useDocumentVisibility } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import type { RateLimit } from "@better-eh/core";
import { locale, t } from "../i18n";
import Button from "./base/Button.vue";

const props = defineProps<{
  /**
   * 本次限制及原站建议的重试时间。
   */
  limit: RateLimit;
  /**
   * 站内请求失败时保留当前页面的主标题。
   */
  inline?: boolean;
  /**
   * 正在重新加载页面。
   */
  busy?: boolean;
}>();
const emit = defineEmits<{
  /**
   * 等待结束后用户主动重试。
   */
  retry: [];
}>();
const visibility = useDocumentVisibility();
const remaining = shallowRef(0);
const deadline = computed(() => props.limit.retryAt);
const ready = computed(() => Boolean(deadline.value && !remaining.value));
const title = computed(() => {
  if (ready.value) {
    return t("navigation.limit.ready");
  }
  return props.limit.ipBanned ? t("navigation.limit.ipBan") : t("navigation.limit.title");
});
const estimate = computed(
  () =>
    deadline.value &&
    new Date(deadline.value).toLocaleString(locale.value, {
      dateStyle: "medium",
      timeStyle: "medium",
    }),
);
const countdown = computed(() => {
  const seconds = remaining.value;
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
});

watch(
  [deadline, visibility],
  ([until, state], _, cleanup) => {
    if (!until || state !== "visible") {
      return;
    }
    let timer: number;
    const tick = () => {
      const left = until - Date.now();
      remaining.value = Math.max(0, Math.ceil(left / 1000));
      if (left > 0) {
        timer = window.setTimeout(tick, left % 1000 || 1000);
      }
    };
    tick();
    cleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);
</script>

<template>
  <div class="flex grow flex-wrap items-center justify-between gap-3">
    <div class="grid min-w-0 gap-1">
      <component :is="inline ? 'strong' : 'h1'" class="text-[18px] leading-snug font-semibold text-ink">
        {{ title }}
      </component>
      <p v-if="deadline && !ready">{{ t("navigation.limit.estimate", { time: estimate }) }}</p>
    </div>
    <div
      v-if="deadline && !ready"
      role="timer"
      aria-live="off"
      class="flex items-center gap-2 rounded-lg bg-panel px-3 py-2"
    >
      <Clock3 :size="17" aria-hidden="true" />
      <span>{{ t("navigation.limit.remaining") }}</span>
      <strong class="text-[20px] font-semibold text-ink tabular-nums">{{ countdown }}</strong>
    </div>
    <Button
      v-else-if="ready"
      appearance="compact"
      variant="primary"
      :loading="busy"
      :text="t('common.action.retry')"
      @click="emit('retry')"
    />
  </div>
</template>
