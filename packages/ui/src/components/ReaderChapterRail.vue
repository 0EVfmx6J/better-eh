<script setup lang="ts">
import { BookOpen, LocateFixed } from "@lucide/vue";
import { computed, nextTick, useTemplateRef } from "vue";
import type { ReadingGallery } from "@better-eh/core";
import { useReaderRail } from "../composables/useReaderRail";
import { t } from "../i18n";
import { usePreferencesStore } from "../stores/preferences";
import Button from "./base/Button.vue";
import GalleryCover from "./GalleryCover.vue";
import ReadLaterCover from "./ReadLaterCover.vue";

const props = defineProps<{
  /**
   * 本次连读的画廊快照，按阅读顺序排列。
   */
  chapters: readonly ReadingGallery[];
  /**
   * 正文当前所在的章节，从 0 开始。
   */
  activeChapter: number;
  /**
   * 切换期间不重复发起跳转。
   */
  pending: boolean;
}>();
const emit = defineEmits<{
  /**
   * 跳到选中画廊的第一页。
   */
  choose: [chapter: number];
}>();
const strip = useTemplateRef("strip");
const prefs = usePreferencesStore();
const { numbers, trackStyle, centerOn, onWheel } = useReaderRail(
  strip,
  () => props.activeChapter + 1,
  () => props.chapters.length,
  104,
);
const items = computed(() =>
  numbers.value.flatMap((number) => {
    const gallery = props.chapters[number - 1];
    return gallery ? [{ number, gallery }] : [];
  }),
);
const current = computed(() => props.chapters[props.activeChapter]);

async function focusBook(number: number) {
  const target = Math.max(1, Math.min(number, props.chapters.length));
  centerOn(target);
  await nextTick();
  strip.value?.querySelector<HTMLButtonElement>(`[data-book="${target}"]`)?.focus({ preventScroll: true });
}
defineExpose({ focusBook });
</script>

<template>
  <section id="better-eh-reader-chapters" class="rail reader-chapters" :aria-label="t('reader.chapters.title')">
    <header class="reader-chapters-header">
      <h2 class="shrink-0 font-semibold">{{ t("reader.chapters.title") }}</h2>
      <span class="shrink-0 text-muted tabular-nums">{{ activeChapter + 1 }} / {{ chapters.length }}</span>
      <Button
        v-if="current"
        appearance="plain"
        class="chapter-locate"
        :label="t('reader.chapters.locate', { title: current.title })"
        tooltip
        @click="focusBook(activeChapter + 1)"
      >
        <span class="truncate">{{ current.title }}</span>
        <LocateFixed class="shrink-0" :size="16" aria-hidden="true" />
      </Button>
    </header>
    <div ref="strip" class="rail-window overflow-x-auto overscroll-contain" @wheel="onWheel">
      <ol class="rail-pages m-0 list-none p-0" :style="trackStyle">
        <li
          v-for="{ number, gallery } in items"
          :key="gallery.href"
          class="rail-item"
          :aria-posinset="number"
          :aria-setsize="chapters.length"
        >
          <Button
            appearance="plain"
            class="chapter-book"
            :data-book="number"
            :title="gallery.title"
            :aria-current="number === activeChapter + 1 ? 'true' : undefined"
            :disabled="pending"
            @click="emit('choose', number - 1)"
            @keydown.left.stop.prevent="focusBook(number + (prefs.readerRtl ? 1 : -1))"
            @keydown.right.stop.prevent="focusBook(number + (prefs.readerRtl ? -1 : 1))"
            @keydown.home.stop.prevent="focusBook(1)"
            @keydown.end.stop.prevent="focusBook(chapters.length)"
          >
            <span class="chapter-cover">
              <GalleryCover v-if="gallery.cover" :image="gallery.cover" lazy />
              <ReadLaterCover v-else :href="gallery.href" />
              <span class="chapter-number">
                <BookOpen v-if="number === activeChapter + 1" :size="13" aria-hidden="true" />
                {{ number }}
              </span>
            </span>
            <span class="chapter-title">{{ gallery.title }}</span>
          </Button>
        </li>
      </ol>
    </div>
  </section>
</template>
