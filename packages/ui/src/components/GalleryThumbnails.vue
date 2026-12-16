<script setup lang="ts">
import { Cloud, CloudUpload, Download, HardDrive, ListChecks, RotateCw, X } from "@lucide/vue";
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from "vue";
import type { GalleryPage } from "@better-eh/core";
import { useThumbnailCache } from "../composables/useThumbnailCache";
import { useBookCacheStore } from "../stores/book-cache";
import { formatPageRanges, parsePageRanges } from "../utils/page-ranges";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import FloatingSelectionBar from "./FloatingSelectionBar.vue";
import GalleryRows from "./GalleryRows.vue";
import GalleryThumbnail from "./GalleryThumbnail.vue";
import ViewSwitch from "./ViewSwitch.vue";

const props = defineProps<{
  // 当前画廊及已加载的缩略图批次。
  page: GalleryPage;
  // 标注虚拟列表的标题元素。
  heading: string;
}>();
const emit = defineEmits<{
  // 通过图片进入阅读器。
  navigate: [event: MouseEvent, href: string];
}>();
const cache = useBookCacheStore();
const sources = [
  { value: false, label: "本机", icon: HardDrive, size: 14 },
  { value: true, label: "服务器", icon: Cloud, size: 14 },
];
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
    return `请输入 1 至 ${total.value} 之间的页码。`;
  }
  if (selected.value.size && !targets.value.length) {
    return "所选页已缓存或正在处理。";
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
    <ViewSwitch
      v-if="cache.serverScope"
      v-model="remote"
      :inert="selecting"
      :options="sources"
      aria-label="逐页缓存来源"
      class="thumbnail-sources"
    />
    <span v-if="remote && scope !== 'all'" class="muted">{{ scope === "pages" ? "仅阅读页" : "仅正文图片" }}</span>
    <div class="thumbnail-actions">
      <Button
        appearance="compact"
        :icon="RotateCw"
        :icon-size="14"
        v-if="failures.length && !busy"
        class="thumbnail-retry"
        :disabled="selecting"
        :label="`重试全部失败页，共 ${failures.length} 页`"
        @click="cache.savePages(page, failures)"
        :text="`重试 ${failures.length} 页`"
      />
      <span v-if="busy" class="muted">{{ task?.status === "queued" ? "整本已排队" : "整本任务进行中" }}</span>
      <Button
        appearance="compact"
        :icon="selecting ? X : ListChecks"
        :icon-size="16"
        v-else
        ref="start"
        :aria-expanded="selecting"
        @click="setSelecting(!selecting)"
        :text="selecting ? '退出选页' : remote ? '选页同步' : '选页缓存'"
      />
    </div>
  </div>
  <FloatingSelectionBar
    :open="selecting"
    as="form"
    class="thumbnail-selection"
    :aria-label="remote ? '选页同步' : '选页缓存'"
    exit-label="取消选页"
    @exit="setSelecting(false)"
    @submit.prevent="submit"
  >
    <Message v-if="error" :id="errorId" type="error" as="span" class="selection-error" :text="error" />
    <label class="thumbnail-input">
      <span>页码</span>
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
      :text="`${remote ? '同步' : '缓存'} ${targets.length} 页`"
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
