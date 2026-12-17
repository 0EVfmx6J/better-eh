<script setup lang="ts">
import { HardDriveDownload, Trash2 } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import Button from "../components/base/Button.vue";
import Message from "../components/base/Message.vue";
import BookCacheButton from "../components/BookCacheButton.vue";
import BookCacheProgress from "../components/BookCacheProgress.vue";
import ConfirmationDialog from "../components/ConfirmationDialog.vue";
import GalleryCover from "../components/GalleryCover.vue";
import { usePageContent } from "../composables/usePageContent";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { useMessageStore } from "../stores/message";
import type { BookTask } from "../stores/types/book-cache";
import { isBookBusy } from "../utils/book-cache-status";

const cache = useBookCacheStore();
const { props, openLink } = usePageContent();
const priority = { saving: 0, queued: 1, failed: 2, paused: 3, partial: 4, complete: 5 };
const entries = computed(() => [...cache.tasks.values()].sort((a, b) => priority[a.status] - priority[b.status]));
const removal = shallowRef<BookTask>();
const error = shallowRef("");
const messages = useMessageStore();

function requestRemoval(task: BookTask) {
  removal.value = task;
  error.value = "";
  messages.clear();
}

async function remove() {
  const target = removal.value;
  if (!target) {
    return;
  }
  try {
    const url = props.navigation.currentUrl.value;
    await cache.remove(target.gallery.href);
    if (url !== props.navigation.currentUrl.value || removal.value !== target) {
      return;
    }
    removal.value = undefined;
    messages.success(t("cache.library.deleted"), { duration: 2200 });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t("cache.library.deleteError");
  }
}
</script>

<template>
  <section class="books" aria-labelledby="books-title">
    <div class="catalog-title mb-6 flex flex-wrap items-end justify-between gap-3">
      <h1 id="books-title">{{ t("cache.library.title") }}</h1>
      <span v-if="entries.length" class="count">{{ t("cache.library.count", { count: entries.length }) }}</span>
    </div>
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
      <a
        class="book-row-cover"
        :href="task.gallery.href"
        :aria-label="t('cache.library.openTitle', { title: task.gallery.title })"
        @click="openLink($event, task.gallery.href)"
      >
        <GalleryCover v-if="task.gallery.cover" :image="task.gallery.cover" lazy />
        <HardDriveDownload v-else :size="22" aria-hidden="true" />
      </a>
      <div class="min-w-0">
        <h2 class="text-base leading-snug font-semibold wrap-anywhere">
          <a :href="task.gallery.href" @click="openLink($event, task.gallery.href)">{{ task.gallery.title }}</a>
        </h2>
        <BookCacheProgress :href="task.gallery.href" />
      </div>
      <div class="book-row-actions">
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
          @click="requestRemoval(task)"
          :icon="Trash2"
          :icon-size="17"
        />
      </div>
    </article>
    <ConfirmationDialog
      v-if="removal"
      :title="t('cache.library.confirmTitle')"
      :message="t('cache.library.confirmMessage', { title: removal.gallery.title })"
      :confirm-label="t('cache.library.delete')"
      :busy="Boolean(cache.removing)"
      :error="error"
      @confirm="remove"
      @cancel="removal = undefined"
    />
  </section>
</template>
