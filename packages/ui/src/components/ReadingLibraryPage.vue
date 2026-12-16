<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed } from "vue";
import type { ReadingGallery, ReadingLibraryRemoval } from "@better-eh/core";
import { useReadingLibraryStore } from "../stores/reading-library";
import { librarySections } from "../utils/reading-library-route";
import type { LibrarySection } from "../utils/types/reading-library-route";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import GalleryCardAction from "./GalleryCardAction.vue";
import GalleryList from "./GalleryList.vue";

const props = defineProps<{
  /**
   * 指明操作或当前页面所属的阅读库分组。
   */
  section: LibrarySection;
  /**
   * 正在启动稍后阅读队列，暂时不能重复点击。
   */
  startingReading: boolean;
  /**
   * 当前窗口是否采用桌面布局。
   */
  desktop: boolean;
  /**
   * 当前已经打开操作面板的画廊地址。
   */
  openActionHref?: string;
}>();
const emit = defineEmits<{
  /**
   * 把用户点到的地址及原始事件交给站内导航。
   */
  navigate: [event: MouseEvent, href: string];
  /**
   * 请求从指定的本地阅读记录列表移除条目。
   */
  remove: [change: ReadingLibraryRemoval, event: MouseEvent, title?: string];
  /**
   * 请求打开当前画廊的操作菜单。
   */
  openActions: [event: MouseEvent, gallery: ReadingGallery, section: LibrarySection];
  /**
   * 按稍后阅读的顺序启动阅读队列。
   */
  readAll: [];
}>();
const readingLibrary = useReadingLibraryStore();
const {
  library,
  historyByGalleryHref,
  progressByGalleryHref,
  sectionErrors,
  savingLibrary: saving,
} = storeToRefs(readingLibrary);
const selecting = defineModel<boolean>("selecting", { required: true });
const loading = computed(() => readingLibrary.sectionBusy(props.section));
const error = computed(() => sectionErrors.value[props.section] ?? sectionErrors.value.progress);
const rows = computed(() => {
  if (props.section === "history") {
    return library.value.history.map((entry) => ({
      ...entry.gallery,
      recordedAt: entry.visitedAt,
      progressIndex: entry.progress?.index,
      sourceDevice: entry.sourceDevice,
    }));
  }
  return library.value.later.map((entry) => {
    const history = historyByGalleryHref.value.get(entry.gallery.href);
    return {
      ...entry.gallery,
      pages: history?.gallery.pages || entry.gallery.pages,
      recordedAt: entry.savedAt,
      progressIndex: progressByGalleryHref.value[entry.gallery.href]?.index,
      sourceDevice: entry.sourceDevice,
    };
  });
});
const removalType = computed(() => (props.section === "history" ? "remove-from-history" : "remove-from-later"));
const removalLabel = computed(() => `从${librarySections[props.section]}移除`);

function removeSelected(items: readonly ReadingGallery[], event: MouseEvent): void {
  emit("remove", { type: "remove-many", section: props.section, hrefs: items.map((item) => item.href) }, event);
}
</script>

<template>
  <GalleryList
    v-model:selecting="selecting"
    :desktop="desktop"
    :open-action-href="openActionHref"
    @open-actions="(event, item) => emit('openActions', event, item, section)"
    :title="librarySections[section]"
    :items="rows"
    :list-key="section"
    bulk-action="delete"
    :selection-busy="loading || saving"
    @navigate="(event, href) => emit('navigate', event, href)"
    @apply-selection="removeSelected"
  >
    <template #controls>
      <Button
        v-if="section === 'later' && rows.length && !selecting"
        variant="primary"
        :disabled="loading || saving || startingReading"
        @click="emit('readAll')"
        :text="startingReading ? '正在打开…' : '全部阅读'"
      />
    </template>
    <template #notice>
      <Message as="div" v-if="error" variant="notice" class="library-notice">
        <p>{{ error }}</p>
        <Button :disabled="loading" @click="readingLibrary.readLibrary" text="重新读取" />
      </Message>
    </template>
    <template #empty>
      <Message v-if="loading" class="empty" text="正在读取阅读记录…" />
      <p v-else-if="!error" class="empty">
        {{ section === "history" ? "浏览过的画廊会出现在这里。" : "可从画廊详情或阅读页添加稍后阅读。" }}
      </p>
    </template>
    <template #quickAction="{ item }">
      <GalleryCardAction
        destructive
        :label="removalLabel"
        :title="item.title"
        :busy="loading || saving"
        @click="emit('remove', { type: removalType, href: item.href }, $event, item.title)"
      />
    </template>
  </GalleryList>
</template>
