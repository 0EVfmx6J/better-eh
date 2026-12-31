<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, shallowRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import Button from "../../components/base/Button.vue";
import Message from "../../components/base/Message.vue";
import Select from "../../components/base/Select.vue";
import GalleryCardAction from "../../components/GalleryCardAction.vue";
import GalleryList from "../../components/GalleryList.vue";
import { usePageContent } from "../../composables/usePageContent";
import { t } from "../../i18n";
import { useReadingLibraryStore } from "../../stores/reading-library";
import { librarySections } from "../../utils/reading-library-route";
import type { LibrarySection } from "../../utils/types/reading-library-route";

const props = defineProps<{
  /**
   * 指明操作或当前页面所属的阅读库分组。
   */
  section: LibrarySection;
}>();
const { props: context, openLink } = usePageContent();
const { pending } = context.navigation;
const {
  selectingGalleries: selecting,
  cardActionSheet,
  openCardActionSheet,
  requestRemoval,
  saveSelectedForLater,
  readAll,
} = context.library;
const readingLibrary = useReadingLibraryStore();
const {
  library,
  historyByGalleryHref,
  progressByGalleryHref,
  sectionErrors,
  savingLibrary: saving,
} = storeToRefs(readingLibrary);
const loading = computed(() => readingLibrary.sectionBusy(props.section));
const applySelection = computed(() => (props.section === "history" ? saveSelectedForLater : readAll));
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
    const cover = entry.gallery.cover ?? readingLibrary.knownCover(entry.gallery.href);
    return {
      ...entry.gallery,
      cover,
      recoverCover: !cover,
      pages: history?.gallery.pages || entry.gallery.pages,
      recordedAt: entry.savedAt,
      progressIndex: progressByGalleryHref.value[entry.gallery.href]?.index,
      sourceDevice: entry.sourceDevice,
    };
  });
});
const status = shallowRef("");
const visibleRows = computed(() => {
  if (!status.value) {
    return rows.value;
  }
  return rows.value.filter(({ progressIndex, pages }) => {
    const state = !progressIndex ? "unread" : progressIndex === pages ? "finished" : "reading";
    return state === status.value;
  });
});
const removalType = computed(() => (props.section === "history" ? "remove-from-history" : "remove-from-later"));
const removalLabel = computed(() => t("library.removal.action", { section: t(librarySections[props.section]) }));

function removeSelected(items: readonly ReadingGallery[], event: MouseEvent): void {
  requestRemoval(
    { type: "remove-many", section: props.section, hrefs: items.map((item) => item.href) },
    event.currentTarget,
  );
}
</script>

<template>
  <GalleryList
    v-model:selecting="selecting"
    :desktop="context.desktop"
    :open-action-href="cardActionSheet?.gallery.href"
    @open-actions="(event, item) => openCardActionSheet(event, item, section)"
    :title="t(librarySections[section])"
    :items="visibleRows"
    :list-key="section"
    :bulk-action="section === 'history' ? 'save' : 'read'"
    removable
    :selection-busy="loading || readingLibrary.bookmarksBusy || Boolean(pending)"
    @navigate="openLink"
    @apply-selection="applySelection"
    @remove-selection="removeSelected"
  >
    <template #controls>
      <Select v-if="rows.length" v-model="status" :disabled="selecting" :aria-label="t('library.filter.label')">
        <option value="">{{ t("library.filter.all") }}</option>
        <option value="unread">{{ t("library.filter.unread") }}</option>
        <option value="reading">{{ t("library.filter.reading") }}</option>
        <option value="finished">{{ t("library.filter.finished") }}</option>
      </Select>
      <Button
        v-if="section === 'later' && visibleRows.length"
        variant="primary"
        :disabled="selecting || loading || saving || Boolean(pending)"
        @click="readAll(visibleRows)"
        :text="pending ? t('common.status.opening') : t('library.list.readAll')"
      />
    </template>
    <template #notice>
      <Message as="div" v-if="error" variant="notice" class="library-notice">
        <p>{{ error }}</p>
        <Button :disabled="loading" @click="readingLibrary.readLibrary" :text="t('library.list.reload')" />
      </Message>
    </template>
    <template #empty>
      <Message v-if="loading" class="empty" :text="t('library.list.loading')" />
      <p v-else-if="rows.length" class="empty">{{ t("library.filter.empty") }}</p>
      <p v-else-if="!error" class="empty">
        {{ section === "history" ? t("library.list.emptyHistory") : t("library.list.emptyLater") }}
      </p>
    </template>
    <template #quickAction="{ item }">
      <GalleryCardAction
        destructive
        :label="removalLabel"
        :title="item.title"
        :busy="loading || saving"
        @click="requestRemoval({ type: removalType, href: item.href }, $event.currentTarget, item.title)"
      />
    </template>
  </GalleryList>
</template>
