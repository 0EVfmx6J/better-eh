<script setup lang="ts">
import { CloudUpload, Download, ListChecks, RotateCw, X } from "@lucide/vue";
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from "vue";
import type { GalleryPage } from "@better-eh/core";
import { useThumbnailCache } from "../composables/useThumbnailCache";
import { t } from "../i18n";
import { useBookCacheStore } from "../stores/book-cache";
import { formatPageRanges, parsePageRanges } from "../utils/page-ranges";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import FloatingSelectionBar from "./FloatingSelectionBar.vue";
import GalleryRows from "./GalleryRows.vue";
import GalleryThumbnail from "./GalleryThumbnail.vue";
import ThumbnailSources from "./ThumbnailSources.vue";

const props = defineProps<{
  /**
   * 当前画廊及已加载的缩略图批次。
   */
  page: GalleryPage;
  /**
   * 标注虚拟列表的标题元素。
   */
  heading: string;
}>();
const emit = defineEmits<{
  /**
   * 通过图片进入阅读器。
   */
  navigate: [event: MouseEvent, href: string];
}>();
const cache = useBookCacheStore();
const { remote, scope, failedThumbs, pageState, busy, failures, task } = useThumbnailCache(() => props.page);
const selecting = shallowRef(false);
const input = shallowRef("");
const start = useTemplateRef("start");
const errorId = useId();
const total = computed(() => props.page.pages || task.value?.gallery.pages || props.page.thumbnails.at(-1)?.index || 0);
const selected = computed(() => parsePageRanges(input.value, total.value));
const targets = computed(() =>
  selected.value ? [...selected.value].filter((index) => pageState(index).actionable) : [],
);
const error = computed(() => {
  if (!selected.value) {
    return t("cache.selection.invalidRange", { total: total.value });
  }
  if (selected.value.size && !targets.value.length) {
    return t("cache.selection.alreadyCached");
  }
  return "";
});

function estimateThumbnailRowSize(_items: readonly unknown[], width: number): number {
  // 4:5 图片，操作栏和边框在所有状态下等高。
  return Math.max(0, width - 2) * 1.25 + 46;
}

async function setSelecting(value: boolean) {
  selecting.value = value;
  input.value = "";
  if (!value) {
    await nextTick();
    start.value?.focus({ preventScroll: true });
  }
}

watch(busy, (value) => {
  if (value && selecting.value) {
    void setSelecting(false);
  }
});

function choose(index: number) {
  if (!pageState(index).actionable) {
    return;
  }
  if (!selecting.value) {
    cache.savePages(props.page, [index]);
    return;
  }
  const pages = new Set(selected.value);
  if (!pages.delete(index)) {
    pages.add(index);
  }
  input.value = formatPageRanges(pages);
}

function submit() {
  if (selecting.value && targets.value.length && !busy.value) {
    cache.savePages(props.page, targets.value);
    void setSelecting(false);
  }
}
</script>

<template>
  <div v-if="cache.available" class="thumbnail-toolbar">
    <ThumbnailSources v-if="cache.serverScope" v-model="remote" :inert="selecting" />
    <span v-if="remote && scope !== 'all'" class="muted">{{
      scope === "pages" ? t("cache.source.readersOnly") : t("cache.source.fullImagesOnly")
    }}</span>
    <div class="thumbnail-actions">
      <Button
        appearance="compact"
        :icon="RotateCw"
        :icon-size="14"
        v-if="failures.length && !busy"
        class="thumbnail-retry"
        :disabled="selecting"
        :label="t('cache.selection.retryAll', { count: failures.length })"
        @click="cache.savePages(page, failures)"
        :text="t('cache.selection.retry', { count: failures.length })"
      />
      <span v-if="busy" class="muted">{{
        task?.status === "queued" ? t("cache.selection.queued") : t("cache.selection.busy")
      }}</span>
      <Button
        appearance="compact"
        :icon="selecting ? X : ListChecks"
        :icon-size="16"
        v-else
        ref="start"
        :aria-expanded="selecting"
        @click="setSelecting(!selecting)"
        :text="
          selecting
            ? t('cache.selection.exit')
            : remote
              ? t('cache.selection.selectSync')
              : t('cache.selection.selectCache')
        "
      />
    </div>
  </div>
  <FloatingSelectionBar
    :open="selecting"
    as="form"
    class="thumbnail-selection"
    :aria-label="remote ? t('cache.selection.selectSync') : t('cache.selection.selectCache')"
    :exit-label="t('cache.selection.cancel')"
    @exit="setSelecting(false)"
    @submit.prevent="submit"
  >
    <Message v-if="error" :id="errorId" type="error" as="span" class="selection-error" :text="error" />
    <label class="thumbnail-input">
      <span>{{ t("cache.selection.numbers") }}</span>
      <input
        v-model="input"
        type="text"
        :aria-invalid="!selected"
        :aria-describedby="error ? errorId : undefined"
        placeholder="1, 3-5"
        autocomplete="off"
        spellcheck="false"
      />
    </label>
    <Button
      class="selection-apply"
      variant="primary"
      :icon="remote ? CloudUpload : Download"
      :icon-size="17"
      type="submit"
      :disabled="!targets.length || busy"
      :text="t(remote ? 'cache.selection.sync' : 'cache.selection.save', { count: targets.length })"
    />
  </FloatingSelectionBar>
  <GalleryRows
    v-slot="{ item: thumb, position }"
    class="thumbnails"
    group="thumbnails"
    :aria-labelledby="heading"
    :items="page.thumbnails"
    :estimate-row-size="estimateThumbnailRowSize"
    @keydown.esc="selecting && setSelecting(false)"
  >
    <div
      role="listitem"
      :aria-posinset="position"
      :aria-setsize="page.thumbnails.length"
      :data-gallery-href="thumb.href"
      :data-scroll-item="thumb.href"
    >
      <GalleryThumbnail
        :thumb="thumb"
        v-bind="pageState(thumb.index)"
        :preview-failed="failedThumbs.has(thumb.index)"
        :remote="remote"
        :selecting="selecting"
        :selected="Boolean(selected?.has(thumb.index))"
        @navigate="emit('navigate', $event, thumb.href)"
        @choose="choose(thumb.index)"
      />
    </div>
  </GalleryRows>
</template>
