<script setup lang="ts">
import { ArrowLeft, X } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef } from "vue";
import { searchTokens, type SearchFilters, type CompleteTags } from "@better-eh/core";
import { t } from "../i18n";
import { mergeTerms, searchSigns } from "../utils/search-terms";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import SearchExtras from "./SearchExtras.vue";
import TagSearchBox from "./TagSearchBox.vue";

const props = defineProps<{
  /**
   * 清空条件后仍可提交空查询，取消当前列表已应用的搜索。
   */
  hasAppliedQuery: boolean;
  /**
   * 站点支持的可选语法。
   */
  optional: boolean;
  /**
   * 本次查询的筛选初始值。
   */
  filters?: SearchFilters;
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
  search: [query: string, filters?: SearchFilters];
}>();
const panel = useTemplateRef("panel");
const searchBox = useTemplateRef("searchBox");
const draft = shallowRef("");
const conditions = defineModel<string[]>("conditions", { required: true });
const filters = shallowRef(props.filters && { ...props.filters });
const expression = computed(() => [...conditions.value, draft.value.trim()].filter(Boolean).join(" "));
function applyGroup(query: string) {
  const terms = draft.value.trim() ? mergeTerms(conditions.value, draft.value) : conditions.value;
  conditions.value = mergeTerms(terms, query, true);
  draft.value = "";
}
const invalid = computed(() => {
  const { min, max } = filters.value ?? {};
  if ([min, max].some((value) => value && (!Number.isSafeInteger(Number(value)) || Number(value) < 1))) {
    return t("search.filters.positivePages");
  }
  return min && max && Number(min) > Number(max) ? t("search.filters.pageOrder") : "";
});
const canSearch = computed(
  () =>
    !invalid.value &&
    Boolean(
      expression.value ||
      props.hasAppliedQuery ||
      (filters.value &&
        (Object.values(filters.value).some(Boolean) || Object.values(props.filters ?? {}).some(Boolean))),
    ),
);
const chips = computed(() =>
  conditions.value.map((term) => {
    const signs = searchSigns(term, props.optional);
    const sign = term.match(/^[-~]/)?.[0] ?? "";
    const current = signs.findIndex((item) => item.sign === sign);
    const next = signs[current + 1] ?? signs[0];
    const value = term.slice(sign.length);
    return {
      term,
      sign,
      label: signs[current]?.label ?? t("search.terms.optional"),
      text: value.replace(/^([\w-]+:)"([^"]+)\$"$/, "$1$2") || term,
      next: next.label,
      replacement: next.sign + value,
    };
  }),
);
function cycle(index: number, replacement: string) {
  conditions.value = conditions.value.map((value, i) => (index === i ? replacement : value));
}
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
  conditions.value = mergeTerms(conditions.value, query);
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
  emit("search", expression.value, filters.value);
}
</script>

<template>
  <Dialog
    id="better-eh-gallery-search"
    ref="panel"
    :class="desktop ? 'search-panel-desktop' : 'search-panel-mobile'"
    :aria-label="desktop ? t('search.panel.title') : undefined"
    :aria-labelledby="desktop ? undefined : 'better-eh-gallery-search-title'"
    :close-on-backdrop="desktop"
    @dismiss="emit('close')"
  >
    <div :class="{ 'search-panel-mobile-content': !desktop }">
      <div
        v-if="!desktop"
        class="sticky top-0 z-3 flex items-center gap-2 border-b border-line bg-surface py-1.5 pt-[max(6px,env(safe-area-inset-top))] pr-[max(16px,env(safe-area-inset-right))] pl-[max(12px,env(safe-area-inset-left))]"
      >
        <Button
          appearance="icon"
          :label="t('navigation.back.default')"
          @click="emit('close')"
          :icon="ArrowLeft"
          :icon-size="22"
        />
        <h2 id="better-eh-gallery-search-title" class="grow text-[17px] font-[650]">{{ t("search.panel.title") }}</h2>
        <Button variant="primary" :disabled="!canSearch" @click="search" :text="t('search.panel.submit')" />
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
        :placeholder="conditions.length ? t('search.panel.more') : t('search.panel.placeholder')"
        @load="emit('loadTags')"
        @add="addConditions"
        @search="search"
        @select-history="restoreHistory"
      >
        <template v-if="desktop" #actions>
          <Button variant="primary" :disabled="!canSearch" @click="search" :text="t('search.panel.submit')" />
          <Button appearance="icon" :label="t('search.panel.close')" tooltip @click="emit('close')" :icon="X" />
        </template>
        <div v-if="conditions.length">
          <div class="search-section-heading">
            <h3 id="better-eh-search-conditions" class="font-semibold">{{ t("search.terms.title") }}</h3>
            <Button
              appearance="plain"
              :label="t('search.terms.clear')"
              aria-haspopup="dialog"
              @mousedown.prevent
              @click="confirmClear = true"
              :text="t('search.terms.clearAll')"
            />
          </div>
          <ul class="search-chips m-0 list-none p-0" aria-labelledby="better-eh-search-conditions">
            <li v-for="(chip, index) in chips" :key="index" class="search-condition" :data-sign="chip.sign">
              <Button
                appearance="plain"
                class="search-condition-toggle"
                :label="t('search.terms.cycle', { mode: chip.label, term: chip.text, next: chip.next })"
                :title="t('search.terms.next', { term: chip.term, next: chip.next })"
                @click="cycle(index, chip.replacement)"
              >
                <span class="search-condition-label">{{ chip.label }}</span>
                <span class="min-w-0 wrap-anywhere">{{ chip.text }}</span>
              </Button>
              <Button
                appearance="plain"
                class="search-condition-remove"
                :label="t('search.terms.remove', { term: chip.text })"
                @click="removeCondition(index)"
                :icon="X"
                :icon-size="16"
              />
            </li>
          </ul>
        </div>
        <SearchExtras
          :conditions="conditions"
          @apply="applyGroup"
          v-model:filters="filters"
          :expression="expression"
          :invalid="invalid"
        />
      </TagSearchBox>
    </div>
    <ConfirmationDialog
      v-if="confirmClear"
      :title="t('search.terms.clearTitle')"
      :message="t('search.terms.clearHelp')"
      :confirm-label="t('common.action.clear')"
      :busy="false"
      error=""
      @cancel="confirmClear = false"
      @confirm="clearConditions"
    />
  </Dialog>
</template>
