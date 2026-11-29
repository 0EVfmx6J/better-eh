<script setup lang="ts">
import { Bookmark } from "@lucide/vue";
import ActionButton from "./ActionButton.vue";
import GalleryCardAction from "./GalleryCardAction.vue";

defineProps<{
  /**
   * 原站确认的收藏状态。
   */
  saved: boolean;
  /**
   * 相关操作进行中，界面暂时阻止重复触发。
   */
  busy: boolean;
  /**
   * 是否使用适合工具栏或卡片的紧凑按钮。
   */
  compact?: boolean;
  /**
   * 卡片操作所对应的画廊名，用于访问性描述。
   */
  catalogTitle?: string;
}>();
const emit = defineEmits<{
  /**
   * 用户要求切换当前控件对应的状态。
   */
  toggle: [event: MouseEvent];
}>();
</script>

<template>
  <GalleryCardAction
    v-if="catalogTitle !== undefined"
    :title="catalogTitle"
    :label="saved ? '从稍后阅读移除' : '稍后阅读'"
    :pressed="saved"
    :destructive="saved"
    :busy="busy"
    @click="emit('toggle', $event)"
  >
    {{ saved ? "从稍后阅读移除" : "添加到稍后阅读" }}
  </GalleryCardAction>
  <button
    v-else-if="compact"
    type="button"
    class="icon-button"
    :class="{ 'action-button-danger-subtle': saved }"
    :aria-label="saved ? '从稍后阅读移除' : '稍后阅读'"
    :title="saved ? '从稍后阅读移除' : '稍后阅读'"
    :aria-pressed="saved"
    :aria-haspopup="saved ? 'dialog' : undefined"
    :disabled="busy"
    @click="emit('toggle', $event)"
  >
    <Bookmark :size="18" aria-hidden="true" />
  </button>
  <ActionButton
    v-else
    :variant="saved ? 'danger-subtle' : 'secondary'"
    :aria-pressed="saved"
    :aria-haspopup="saved ? 'dialog' : undefined"
    :disabled="busy"
    @click="emit('toggle', $event)"
  >
    <Bookmark :size="17" aria-hidden="true" /> {{ saved ? "从稍后阅读移除" : "稍后阅读" }}
  </ActionButton>
</template>
