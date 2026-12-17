<script setup lang="ts">
import { History, Plus, X } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, nextTick, shallowRef, useId, useTemplateRef, watch } from "vue";
import type { CompleteTags, SearchHistoryEntry, TagCompletion } from "@better-eh/core";
import { useTagSuggestions } from "../composables/useTagSuggestions";
import { t, locale } from "../i18n";
import { useSearchHistoryStore } from "../stores/search-history";
import { useSearchOptionsStore } from "../stores/search-options";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import DeviceSourceIcon from "./DeviceSourceIcon.vue";

const searchOptions = useSearchOptionsStore();
const searchHistory = useSearchHistoryStore();
const { recent, error: historyError, clearing } = storeToRefs(searchHistory);
const props = defineProps<{
  /**
   * 异步补全标签，信号取消后可停止查询。
   */
  completeTags?: CompleteTags;
  /**
   * 搜索框在没有输入时显示的提示文字。
   */
  placeholder: string;
}>();
const emit = defineEmits<{
  /**
   * 将选中标签或当前草稿加入搜索条件。
   */
  add: [query: string];
  /**
   * 请求加载当前尚未取得的数据。
   */
  load: [];
  /**
   * 根据输入生成站点的搜索结果地址。
   */
  search: [];
  /**
   * 选中历史记录时恢复记录中的完整查询。
   */
  selectHistory: [query: string];
}>();
const query = defineModel<string>({ required: true });
const control = useTemplateRef("control");
const list = useTemplateRef("list");
const listId = useId();
const focused = shallowRef(false);
const composing = shallowRef(false);
const dismissed = shallowRef(false);
const confirmClearHistory = shallowRef(false);
const caret = shallowRef(0);
const activeIndex = shallowRef(-1);
defineExpose({
  focus: () => control.value?.focus({ preventScroll: true }),
});
const canSuggest = computed(() => focused.value && !composing.value && !dismissed.value);
const historyOptions = computed(() => (!query.value.trim() && !composing.value ? recent.value : []));
const { suggestions, pending, flushSuggestions, loading, failed } = useTagSuggestions(
  query,
  caret,
  computed(() => canSuggest.value && !historyOptions.value.length),
  () => props.completeTags,
);
const options = computed(() => (historyOptions.value.length ? historyOptions.value : suggestions.value));
const optionCount = computed(() => (pending.value ? 0 : options.value.length));
const activeId = computed(() =>
  activeIndex.value >= 0 && activeIndex.value < optionCount.value ? listId + "-" + activeIndex.value : undefined,
);
watch(
  [options, pending],
  () => {
    activeIndex.value = -1;
  },
  { flush: "sync" },
);

function readCaret(): void {
  caret.value = control.value?.selectionStart ?? query.value.length;
}

function onFocus(): void {
  focused.value = true;
  dismissed.value = false;
  readCaret();
  emit("load");
}

function retryTags(): void {
  control.value?.focus({ preventScroll: true });
  emit("load");
}

function onBlur(event: FocusEvent): void {
  if (event.currentTarget instanceof Element && event.relatedTarget instanceof Node) {
    if (event.currentTarget.contains(event.relatedTarget)) {
      return;
    }
  }
  focused.value = false;
}

function reopenOptions(): void {
  dismissed.value = false;
  readCaret();
}

function clearSearch(): void {
  query.value = "";
  control.value?.focus({ preventScroll: true });
  reopenOptions();
}

async function closeClearHistory(): Promise<void> {
  confirmClearHistory.value = false;
  await nextTick();
  control.value?.focus({ preventScroll: true });
}

async function clearHistory(): Promise<void> {
  if (await searchHistory.clear()) {
    await closeClearHistory();
  }
}

function choose(option: SearchHistoryEntry | TagCompletion) {
  if (pending.value) {
    return;
  }
  if ("term" in option) {
    emit("selectHistory", option.term);
  } else {
    searchOptions.choose(query.value, caret.value, option.key);
    emit("add", option.query);
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (composing.value || event.isComposing) {
    return;
  }
  // 快速按方向键时先算完当前输入，只允许选择最新一轮候选。
  const arrow = event.key === "ArrowDown" || event.key === "ArrowUp";
  if (arrow) {
    flushSuggestions();
  }
  const count = optionCount.value;
  const canDismiss = pending.value || suggestions.value.length;
  if (event.key === "Escape" && canDismiss) {
    event.preventDefault();
    dismissed.value = true;
  } else if (count && arrow) {
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const current = activeIndex.value;
    activeIndex.value = current < 0 && step < 0 ? count - 1 : (current + step + count) % count;
    void nextTick(() => list.value?.children[activeIndex.value]?.scrollIntoView({ block: "nearest" }));
  } else if (event.key === "Enter") {
    const option = options.value[activeIndex.value];
    if (option) {
      event.preventDefault();
      choose(option);
    } else if (!query.value.trim()) {
      event.preventDefault();
      emit("search");
    }
  }
}

function submit(): void {
  if (!composing.value && query.value.trim()) {
    emit("add", query.value);
  }
}
</script>

<template>
  <form class="search-form relative min-w-0" role="search" @focusout="onBlur" @submit.prevent="submit">
    <div class="search-editor-row flex items-center gap-2">
      <div class="search-box flex flex-1 items-center">
        <input
          ref="control"
          v-model="query"
          type="search"
          role="combobox"
          :placeholder="placeholder"
          :aria-label="t('navigation.header.search')"
          aria-autocomplete="list"
          :aria-expanded="optionCount > 0"
          :aria-controls="optionCount ? listId : undefined"
          :aria-activedescendant="activeId"
          autofocus
          autocomplete="off"
          enterkeyhint="enter"
          @focus="onFocus"
          @input="reopenOptions"
          @click="reopenOptions"
          @select="readCaret"
          @keyup="readCaret"
          @keydown="onKeydown"
          @compositionstart="composing = true"
          @compositionend="composing = false"
        />
        <Button
          appearance="icon"
          v-if="query"
          class="search-clear"
          :label="t('search.panel.clearInput')"
          tooltip
          @click="clearSearch"
          :icon="X"
          :icon-size="16"
        />
        <Button
          appearance="icon"
          type="submit"
          :label="t('search.panel.add')"
          tooltip
          :disabled="!query.trim()"
          @mousedown.prevent
          :icon="Plus"
        />
      </div>
      <slot name="actions" />
    </div>
    <slot />
    <div
      v-if="options.length"
      class="tag-suggestions"
      :class="{ 'search-completion': !historyOptions.length }"
      :inert="pending"
    >
      <div v-if="historyOptions.length" class="search-section-heading">
        <span>{{ t("search.history.recent") }}</span>
        <Button
          appearance="plain"
          aria-haspopup="dialog"
          @mousedown.prevent
          @click="confirmClearHistory = true"
          :text="t('search.history.clear')"
        />
      </div>
      <ul
        :id="listId"
        ref="list"
        class="m-0 list-none p-0"
        role="listbox"
        :aria-label="historyOptions.length ? t('search.history.recent') : t('search.suggestions.title')"
      >
        <li
          v-for="(option, index) in options"
          :id="listId + '-' + index"
          :key="'term' in option ? option.term : option.key"
          role="option"
          :aria-selected="index === activeIndex"
          @mousedown.prevent
          @click="choose(option)"
        >
          <span v-if="'term' in option" class="flex items-center gap-2.5">
            <DeviceSourceIcon v-if="option.sourceDevice" class="shrink-0 text-muted" :device="option.sourceDevice" />
            <History v-else :size="16" class="shrink-0 text-muted" aria-hidden="true" />
            <span>{{ option.term }}</span>
          </span>
          <template v-else-if="locale === 'zh-CN'">
            <span>{{ option.label }}</span>
            <small>{{ option.key }}</small>
          </template>
          <span v-else>{{ option.key }}</span>
        </li>
      </ul>
    </div>
    <div
      v-else-if="canSuggest && query.trim() && (loading || failed)"
      class="tag-suggestions tag-suggestion-status search-completion"
    >
      <Message :text="loading ? t('search.suggestions.loading') : t('search.suggestions.loadError')" />
      <Button
        appearance="compact"
        v-if="failed && !loading"
        @mousedown.prevent
        @click="retryTags"
        :text="t('common.action.retry')"
      />
    </div>
    <p v-else-if="!query.trim() && !recent.length && !historyError" class="pt-[16px] text-[15px] text-muted">
      {{ t("search.history.empty") }}
    </p>
    <Message v-if="historyError && !confirmClearHistory" class="px-2.5 pt-2 text-muted" :text="historyError" />
    <ConfirmationDialog
      v-if="confirmClearHistory"
      :title="t('search.history.clearTitle')"
      :message="t('search.history.clearHelp')"
      :confirm-label="t('common.action.clear')"
      :busy="clearing"
      :error="historyError"
      @cancel="closeClearHistory"
      @confirm="clearHistory"
    />
  </form>
</template>
