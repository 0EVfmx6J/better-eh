<script setup lang="ts">
import { Bookmark } from "@lucide/vue";
import Button from "./base/Button.vue";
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
  <Button
    appearance="icon"
    v-else-if="compact"
    :variant="saved ? 'danger-subtle' : 'secondary'"
    :label="saved ? '从稍后阅读移除' : '稍后阅读'"
    tooltip
    :aria-pressed="saved"
    :aria-haspopup="saved ? 'dialog' : undefined"
    :disabled="busy"
    @click="emit('toggle', $event)"
    :icon="Bookmark"
    :icon-size="18"
  />
  <Button
    :icon="Bookmark"
    :icon-size="17"
    v-else
    :variant="saved ? 'danger-subtle' : 'secondary'"
    :label="saved ? '从稍后阅读移除' : undefined"
    :aria-pressed="saved"
    :aria-haspopup="saved ? 'dialog' : undefined"
    :disabled="busy"
    @click="emit('toggle', $event)"
    ><template v-if="saved">
      <span class="max-[650px]:hidden">从稍后阅读移除</span>
      <span class="hidden max-[650px]:inline">移出稍后阅读</span>
    </template>
    <template v-else>稍后阅读</template>
  </Button>
</template>
