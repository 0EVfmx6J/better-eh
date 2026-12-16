<script setup lang="ts">
import { ArrowLeft, X } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef } from "vue";
import { searchTokens, type CompleteTags } from "@better-eh/core";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import TagSearchBox from "./TagSearchBox.vue";

const props = defineProps<{
  /**
   * 当前搜索条件的原始文本。
   */
  query: string;
  /**
   * 当前窗口是否采用桌面布局。
   */
  desktop: boolean;
  /**
   * 异步补全标签，信号取消后可停止查询。
   */
  completeTags?: CompleteTags;
}>();
const emit = defineEmits<{
  /**
   * 关闭对话框或操作部件时通知上层。
   */
  close: [];
  /**
   * 请求加载供当前搜索使用的标签词库。
   */
  loadTags: [];
  /**
   * 根据输入生成站点的搜索结果地址。
   */
  search: [query: string];
}>();
const panel = useTemplateRef("panel");
const searchBox = useTemplateRef("searchBox");
const draft = shallowRef("");
const conditions = shallowRef(searchTokens(props.query).map(({ text }) => text));
const canSearch = computed(() => Boolean(conditions.value.length || draft.value.trim() || props.query));
const confirmClear = shallowRef(false);
const viewport = window.visualViewport;
useEventListener(viewport, ["resize", "scroll"], fitViewport);
onMounted(fitViewport);

function fitViewport(): void {
  const element = panel.value?.element;
  if (props.desktop || !element || !viewport) {
    return;
  }
  const scale = viewport.scale;
  element.style.setProperty("--search-height", `${viewport.height * scale}px`);
  element.style.setProperty("--search-top", scale <= 1.01 ? `${viewport.offsetTop}px` : "0px");
}

function addConditions(query: string): void {
  const added = searchTokens(query).map(({ text }) => text);
  conditions.value = [...conditions.value, ...added];
  draft.value = "";
}

function restoreHistory(query: string): void {
  conditions.value = searchTokens(query).map(({ text }) => text);
  draft.value = "";
}

function removeCondition(index: number): void {
  conditions.value = conditions.value.filter((_, position) => position !== index);
}

async function clearConditions(): Promise<void> {
  confirmClear.value = false;
  conditions.value = [];
  await nextTick();
  searchBox.value?.focus();
}

function search(): void {
  if (!canSearch.value) {
    return;
  }
  emit("search", [...conditions.value, draft.value.trim()].filter(Boolean).join(" "));
}
</script>

<template>
  <Dialog
    id="better-eh-gallery-search"
    ref="panel"
    :class="desktop ? 'search-panel-desktop' : 'search-panel-mobile'"
    :aria-label="desktop ? '搜索画廊' : undefined"
    :aria-labelledby="desktop ? undefined : 'better-eh-gallery-search-title'"
    :close-on-backdrop="desktop"
    @dismiss="emit('close')"
  >
    <div :class="{ 'search-panel-mobile-content': !desktop }">
      <div
        v-if="!desktop"
        class="sticky top-0 z-3 flex items-center gap-2 border-b border-line bg-surface py-1.5 pt-[max(6px,env(safe-area-inset-top))] pr-[max(16px,env(safe-area-inset-right))] pl-[max(12px,env(safe-area-inset-left))]"
      >
        <Button appearance="icon" label="返回" @click="emit('close')" :icon="ArrowLeft" :icon-size="22" />
        <h2 id="better-eh-gallery-search-title" class="grow text-[17px] font-[650]">搜索画廊</h2>
        <Button class="min-h-11 px-4" variant="primary" :disabled="!canSearch" @click="search" text="搜索" />
      </div>
      <TagSearchBox
        ref="searchBox"
        v-model="draft"
        :class="
          desktop
            ? 'shell pb-4'
            : 'pt-3 pr-[max(16px,env(safe-area-inset-right))] pb-[max(16px,env(safe-area-inset-bottom))] pl-[max(16px,env(safe-area-inset-left))]'
        "
        :complete-tags="completeTags"
        :placeholder="conditions.length ? '添加更多条件' : '输入关键词或标签'"
        @load="emit('loadTags')"
        @add="addConditions"
        @search="search"
        @select-history="restoreHistory"
      >
        <template v-if="desktop" #actions>
          <Button variant="primary" :disabled="!canSearch" @click="search" text="搜索" />
          <Button appearance="icon" label="关闭搜索" tooltip @click="emit('close')" :icon="X" />
        </template>
        <div v-if="conditions.length" class="my-3">
          <div class="mb-2 flex items-center justify-between gap-2 px-2.5 text-xs text-muted">
            <h3 id="better-eh-search-conditions" class="font-medium">搜索条件</h3>
            <Button
              appearance="plain"
              class="min-h-11 rounded-md px-2 hover:bg-panel"
              label="清空全部搜索条件"
              aria-haspopup="dialog"
              @mousedown.prevent
              @click="confirmClear = true"
              text="清空全部"
            />
          </div>
          <ul class="m-0 flex list-none flex-wrap gap-2 p-0" aria-labelledby="better-eh-search-conditions">
            <li v-for="(term, index) in conditions" :key="index" class="max-w-full min-w-0">
              <Button
                appearance="plain"
                class="search-condition flex min-h-11 max-w-full touch-manipulation items-center gap-2 rounded-xl text-left text-[13px] font-[550]"
                :label="'移除 ' + term"
                @click="removeCondition(index)"
              >
                <span class="min-w-0 wrap-anywhere">{{ term }}</span>
                <X :size="16" class="shrink-0 text-muted" aria-hidden="true" />
              </Button>
            </li>
          </ul>
        </div>
      </TagSearchBox>
    </div>
    <ConfirmationDialog
      v-if="confirmClear"
      title="清空全部搜索条件？"
      message="将移除所有已添加的标签。"
      confirm-label="清空"
      :busy="false"
      error=""
      @cancel="confirmClear = false"
      @confirm="clearConditions"
    />
  </Dialog>
</template>
