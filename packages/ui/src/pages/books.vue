<script setup lang="ts">
import { HardDriveDownload, Trash2 } from "@lucide/vue";
import { computed, nextTick, shallowRef, useTemplateRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import Button from "../components/base/Button.vue";
import Message from "../components/base/Message.vue";
import BookCacheButton from "../components/BookCacheButton.vue";
import BookCacheProgress from "../components/BookCacheProgress.vue";
import ConfirmationDialog from "../components/ConfirmationDialog.vue";
import GalleryCover from "../components/GalleryCover.vue";
import GallerySelectionBar from "../components/GallerySelectionBar.vue";
import SelectionToggle from "../components/SelectionToggle.vue";
import { useGallerySelection } from "../composables/useGallerySelection";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { useMessageStore } from "../stores/message";
import { isBookBusy } from "../utils/book-cache-status";

const cache = useBookCacheStore();
const { props, openLink } = usePageContent();
const priority = { saving: 0, queued: 1, failed: 2, paused: 3, partial: 4, complete: 5 };
const entries = computed(() => [...cache.tasks.values()].sort((a, b) => priority[a.status] - priority[b.status]));
const heading = useTemplateRef("heading");
const selecting = shallowRef(false);
const selectionStart = useTemplateRef("selectionStart");
const { allItems, selectedItems, selectedHrefs, allSelected, changeSelection, toggleAll, deselect } =
  useGallerySelection(
    {
      get items() {
        return entries.value.filter((task) => !isBookBusy(task)).map((task) => task.gallery);
      },
    },
    selecting,
  );
const removal = shallowRef<readonly ReadingGallery[]>();
const removing = shallowRef(false);
const error = shallowRef("");
const messages = useMessageStore();

function requestRemoval(galleries: readonly ReadingGallery[]) {
  if (!galleries.length || removal.value || cache.removing) {
    return;
  }
  removal.value = galleries;
  error.value = "";
  messages.clear();
}

async function remove() {
  const targets = removal.value;
  if (!targets || removing.value) {
    return;
  }
  const url = props.navigation.currentUrl.value;
  removing.value = true;
  error.value = "";
  const failed: ReadingGallery[] = [];
  let failure = "";
  // 逐本获取缓存锁，其他标签页占用的画廊保留选中，重试时只处理失败项。
  for (const gallery of targets) {
    try {
      await cache.remove(gallery.href);
      deselect([gallery.href]);
    } catch (cause) {
      failed.push(gallery);
      failure ||= cause instanceof Error ? cause.message : t("cache.library.deleteError");
    }
  }
  removing.value = false;
  if (url !== props.navigation.currentUrl.value || removal.value !== targets) {
    return;
  }
  if (failed.length) {
    removal.value = failed;
    error.value = failure;
    return;
  }
  removal.value = undefined;
  selecting.value = false;
  messages.success(t("cache.library.deleted"), { duration: 2200 });
  await nextTick();
  heading.value?.focus({ preventScroll: true });
}
</script>

<template>
  <section class="books" aria-labelledby="books-title" @keydown.esc="!removal && selectionStart?.exit()">
    <div class="catalog-title mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 id="books-title" ref="heading" tabindex="-1">{{ t("cache.library.title") }}</h1>
      <div v-if="entries.length || selecting" class="catalog-controls">
        <span class="count">{{ t("cache.library.count", { count: entries.length }) }}</span>
        <SelectionToggle
          ref="selectionStart"
          v-model="selecting"
          :disabled="removing || (!selecting && !allItems.length)"
        />
      </div>
    </div>
    <GallerySelectionBar
      :open="selecting"
      :items="selectedItems"
      :empty="!allItems.length"
      :all-selected="allSelected"
      :busy="removing"
      removable
      @exit="selectionStart?.exit()"
      @toggle-all="toggleAll"
      @remove="requestRemoval(selectedItems)"
    />
    <Message
      as="div"
      type="error"
      v-if="cache.readError"
      variant="notice"
      class="flex flex-wrap items-center justify-between gap-2"
    >
      {{ cache.readError }}
      <Button @click="cache.refresh" :text="t('common.action.retry')" />
    </Message>
    <p v-else-if="!entries.length" class="empty">
      {{ t("cache.library.empty") }}
    </p>
    <article v-for="task in entries" :key="task.gallery.href" class="book-row">
      <label v-if="selecting" class="card-selector" :title="isBookBusy(task) ? t('cache.error.pauseFirst') : undefined">
        <input
          type="checkbox"
          :aria-label="t('common.selection.item', { name: task.gallery.title })"
          :checked="selectedHrefs.has(task.gallery.href)"
          :disabled="removing || isBookBusy(task)"
          @change="changeSelection(task.gallery.href, $event)"
        />
      </label>
      <a
        class="book-row-cover"
        :inert="selecting"
        :href="task.gallery.href"
        :aria-label="t('cache.library.openTitle', { title: task.gallery.title })"
        @click="openLink($event, task.gallery.href)"
      >
        <GalleryCover v-if="task.gallery.cover" :image="task.gallery.cover" lazy />
        <HardDriveDownload v-else :size="22" aria-hidden="true" />
      </a>
      <div class="min-w-0" :inert="selecting">
        <h2 class="text-base leading-snug font-semibold wrap-anywhere">
          <a :href="task.gallery.href" @click="openLink($event, task.gallery.href)">{{ task.gallery.title }}</a>
        </h2>
        <BookCacheProgress :href="task.gallery.href" />
      </div>
      <div v-if="!selecting" class="book-row-actions">
        <BookCacheButton
          v-if="task.status !== 'complete' || cache.serverScope"
          :gallery="task.gallery"
          placement="task"
        />
        <Button
          v-if="task.progress?.complete"
          :href="task.gallery.href"
          @click="openLink($event, task.gallery.href)"
          :text="t('cache.library.open')"
        />
        <Button
          appearance="icon"
          v-if="!isBookBusy(task)"
          class="muted"
          aria-haspopup="dialog"
          :label="t('cache.library.deleteTitle', { title: task.gallery.title })"
          :title="t('cache.library.delete')"
          @click="requestRemoval([task.gallery])"
          :icon="Trash2"
          :icon-size="17"
        />
      </div>
    </article>
    <ConfirmationDialog
      v-if="removal"
      :title="t('cache.library.confirmTitle')"
      :message="
        removal.length === 1 && removal[0]
          ? t('cache.library.confirmMessage', { title: removal[0].title })
          : t('cache.library.confirmBatch', { count: removal.length })
      "
      :confirm-label="t('cache.library.delete')"
      :busy="removing"
      :error="error"
      @confirm="remove"
      @cancel="removal = undefined"
    />
  </section>
</template>
