<script setup lang="ts">
import { Bookmark, Trash2, X } from "@lucide/vue";
import { useId, useTemplateRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { librarySections } from "../utils/reading-library-route";
import type { LibrarySection } from "../utils/types/reading-library-route";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import BookCacheButton from "./BookCacheButton.vue";
import BookCacheProgress from "./BookCacheProgress.vue";

defineProps<{
  /**
   * 所选画廊的基本信息。
   */
  gallery: ReadingGallery;
  /**
   * 相关操作进行中，界面暂时阻止重复触发。
   */
  busy: boolean;
  /**
   * 操作里可移除条目所属的本地阅读分组。
   */
  removalSection?: LibrarySection;
}>();
const emit = defineEmits<{
  /**
   * 关闭对话框或操作部件时通知上层。
   */
  close: [];
  /**
   * 提交变更，并返回站点确认的结果。
   */
  submit: [event: MouseEvent];
}>();
const dialog = useTemplateRef("dialog");
const titleId = useId();

defineExpose({ closeDialog: () => dialog.value?.close() });
</script>

<template>
  <Dialog ref="dialog" class="card-action-sheet" :aria-labelledby="titleId" transition @dismiss="emit('close')">
    <div class="card-action-sheet-panel">
      <header class="card-action-sheet-header">
        <h2 :id="titleId">{{ gallery.title }}</h2>
        <Button appearance="icon" label="关闭画廊操作" @click="emit('close')" :icon="X" />
      </header>
      <Button
        appearance="plain"
        :icon="removalSection ? Trash2 : Bookmark"
        :icon-size="19"
        class="card-action-sheet-button"
        :variant="removalSection ? 'danger-subtle' : 'secondary'"
        autofocus
        :disabled="busy"
        @click="emit('submit', $event)"
        :text="removalSection ? `从${librarySections[removalSection]}移除` : '添加到稍后阅读'"
      />
      <BookCacheButton :gallery="gallery" placement="sheet" />
      <BookCacheProgress :href="gallery.href" />
    </div>
  </Dialog>
</template>
