<script setup lang="ts">
import { Cloud, Download, HardDrive, ListChecks, RotateCw, X } from "@lucide/vue";
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from "vue";
import type { GalleryPage } from "@better-eh/core";
import { useThumbnailCache } from "../composables/useThumbnailCache";
import { useBookCacheStore } from "../stores/book-cache";
import { formatPageRanges, parsePageRanges } from "../utils/page-ranges";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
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
const cancel = useTemplateRef("cancel");
const errorId = useId();
const total = computed(() => props.page.pages || task.value?.gallery.pages || props.page.thumbnails.at(-1)?.index || 0);
const selected = computed(() => parsePageRanges(input.value, total.value));
const targets = computed(() =>
  selected.value ? [...selected.value].filter((index) => pageState(index).actionable) : [],
);
const error = computed(() => {
  if (!selected.value) {
    return `请输入 1 至 ${total.value} 之间的页码，连续页用短横线连接。`;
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
  await nextTick();
  const control = value ? cancel.value : start.value;
  control?.focus({ preventScroll: true });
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
  if (targets.value.length && !busy.value) {
    cache.savePages(props.page, targets.value);
    void setSelecting(false);
  }
}
</script>

<template>
  <div v-if="cache.available && !selecting" class="thumbnail-toolbar">
    <ViewSwitch
      v-if="cache.serverScope"
      v-model="remote"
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
        :label="`重试全部失败页，共 ${failures.length} 页`"
        @click="cache.savePages(page, failures)"
        :text="`重试 ${failures.length} 页`"
      />
      <span v-if="busy" class="muted">{{ task?.status === "queued" ? "整本已排队" : "整本任务进行中" }}</span>
      <Button
        appearance="compact"
        :icon="ListChecks"
        :icon-size="16"
        v-else
        ref="start"
        @click="setSelecting(true)"
        :text="remote ? '选页同步' : '选页缓存'"
      />
    </div>
  </div>
  <form
    v-if="selecting"
    class="thumbnail-selection"
    aria-label="选页缓存"
    @submit.prevent="submit"
    @keydown.esc.prevent="setSelecting(false)"
  >
    <label class="thumbnail-input">
      <span>{{ remote ? "同步页码" : "页码" }}</span>
      <input
        v-model="input"
        type="text"
        :aria-invalid="!selected"
        :aria-describedby="error ? errorId : undefined"
        placeholder="勾选或输入 1,3-5"
        autocomplete="off"
        spellcheck="false"
      />
    </label>
    <Button
      variant="primary"
      :icon="Download"
      :icon-size="15"
      type="submit"
      :disabled="!targets.length"
      :text="`${remote ? '同步' : '缓存'} ${targets.length} 页`"
    />
    <Button appearance="icon" ref="cancel" label="取消选页" @click="setSelecting(false)" :icon="X" :icon-size="18" />
    <Message as="span" v-if="error" :id="errorId" class="basis-full" :text="error" />
  </form>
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
