<script setup lang="ts">
import { Bookmark } from "@lucide/vue";
import { t } from "../i18n";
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
    :label="saved ? t('library.bookmark.remove') : t('library.section.later')"
    :pressed="saved"
    :destructive="saved"
    :busy="busy"
    @click="emit('toggle', $event)"
  >
    {{ saved ? t("library.bookmark.remove") : t("library.bookmark.add") }}
  </GalleryCardAction>
  <Button
    appearance="icon"
    v-else-if="compact"
    :variant="saved ? 'danger-subtle' : 'secondary'"
    :label="saved ? t('library.bookmark.remove') : t('library.section.later')"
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
    :label="saved ? t('library.bookmark.remove') : undefined"
    :aria-pressed="saved"
    :aria-haspopup="saved ? 'dialog' : undefined"
    :disabled="busy"
    @click="emit('toggle', $event)"
    ><template v-if="saved">
      <span class="max-[650px]:hidden">{{ t("library.bookmark.remove") }}</span>
      <span class="hidden max-[650px]:inline">{{ t("library.bookmark.removeShort") }}</span>
    </template>
    <template v-else>{{ t("library.section.later") }}</template>
  </Button>
</template>
