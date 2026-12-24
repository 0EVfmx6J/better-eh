<script setup lang="ts">
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  ChevronDown,
  Pencil,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "@lucide/vue";
import { computed, onMounted, ref, shallowRef } from "vue";
import { searchTokens, type SavedSearch, type SearchFilters } from "@better-eh/core";
import { useToast } from "../composables/useToast";
import { t } from "../i18n";
import { useSavedSearchesStore } from "../stores/saved-searches";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import DialogActions from "./base/DialogActions.vue";
import Message from "./base/Message.vue";
import NumberField from "./base/NumberField.vue";
import RetryMessage from "./base/RetryMessage.vue";
import Select from "./base/Select.vue";
import Switch from "./base/Switch.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";

const props = defineProps<{
  /**
   * 包含输入草稿的完整查询。
   */
  expression: string;
  /**
   * 当前选中的搜索条件。
   */
  conditions: readonly string[];
  /**
   * 最小页数大于最大页数。
   */
  invalid: string;
}>();
const emit = defineEmits<{
  /**
   * 将常用组合并入当前输入。
   */
  apply: [query: string];
}>();
const filters = defineModel<SearchFilters | undefined>("filters");
const saved = useSavedSearchesStore();
onMounted(() => void saved.refresh());
const expanded = shallowRef(false);
const editor = ref<{
  /**
   * 编辑前的组合，供跨标签页更新时检查冲突。
   */
  original?: SavedSearch;
  /**
   * 当前名称与查询草稿。
   */
  draft: SavedSearch;
}>();
const removal = shallowRef<SavedSearch>();
const removalError = shallowRef("");
const notice = useToast();
const { current } = notice;
const groups = computed(() => saved.groups.map((group) => ({ ...group, terms: searchTokens(group.query) })));
const choices = computed(() => {
  const selected = new Set(props.conditions);
  return groups.value.map(({ name, query, terms }) => ({
    name,
    query,
    active: terms.every(({ text }) => selected.has(text)),
  }));
});
const conflict = computed(() => {
  const state = editor.value;
  if (!state) {
    return "";
  }
  const { original, draft } = state;
  if (original && findGroup(original) < 0) {
    return t("search.saved.changed");
  }
  if (saved.groups.some((item) => item.name !== original?.name && item.name === draft.name.trim())) {
    return t("search.saved.nameTaken");
  }
  return "";
});
const canSave = computed(() =>
  Boolean(editor.value?.draft.name.trim() && editor.value.draft.query.trim() && !conflict.value),
);
const scopes = computed(
  () =>
    [
      {
        title: t("search.scope.label"),
        choices: {
          title: t("search.scope.title"),
          tags: t("gallery.metadata.tags"),
          description: t("search.scope.description"),
        },
      },
      {
        title: t("search.scope.ignoreFilters"),
        choices: {
          language: t("gallery.metadata.language"),
          excluded: t("gallery.metadata.tags"),
          uploader: t("gallery.metadata.uploader"),
        },
      },
    ] as const,
);
const flags = computed(() => ({
  torrent: t("search.filters.torrentOnly"),
  title: t("search.scope.searchTitle"),
  tags: t("search.scope.searchTags"),
  description: t("search.scope.searchDescription"),
  language: t("search.scope.ignoreLanguage"),
  uploader: t("search.scope.ignoreUploader"),
  excluded: t("search.scope.ignoreTags"),
}));
const limits = computed(() => ({ min: t("search.filters.minPages"), max: t("search.filters.maxPages") }));
const rating = computed({
  get: () => filters.value?.rating ?? "",
  set: (value: string) => {
    filters.value = { ...filters.value, rating: value };
  },
});
const activeFilters = computed(() => {
  const data = filters.value ?? {};
  const labels = {
    ...flags.value,
    rating: t("search.filters.starsAbove", { n: data.rating }),
    min: t("search.filters.atLeast", { count: Number(data.min) }),
    max: t("search.filters.atMost", { count: Number(data.max) }),
    date: data.date,
  };
  return (Object.keys(labels) as (keyof SearchFilters)[])
    .filter((key) => data[key])
    .map((key) => ({ key, label: labels[key] }));
});
function clearFilter(key: keyof SearchFilters) {
  const next = { ...filters.value };
  delete next[key];
  filters.value = next;
}
function edit(original?: SavedSearch) {
  notice.clear();
  editor.value = { original, draft: original ? { ...original } : { name: "", query: props.expression } };
}
function findGroup(target: SavedSearch) {
  return saved.groups.findIndex((group) => group.name === target.name && group.query === target.query);
}
function submitEditor(event: KeyboardEvent) {
  if (!event.isComposing && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    save();
  }
}
function save() {
  if (!editor.value || !canSave.value) {
    return;
  }
  const { original, draft } = editor.value;
  const index = saved.groups.findIndex((group) => group.name === original?.name);
  const value = { name: draft.name.trim(), query: draft.query.trim() };
  const next = [...saved.groups];
  if (index < 0) {
    next.push(value);
  } else {
    next[index] = value;
  }
  if (saved.save(next)) {
    editor.value = undefined;
  }
}
function requestRemoval(group: SavedSearch) {
  notice.clear();
  removalError.value = "";
  removal.value = group;
}
function confirmRemoval() {
  const target = removal.value;
  if (!target) {
    return;
  }
  // 等待确认期间，其他标签页可能已经修改组合或调整顺序。
  const index = findGroup(target);
  if (index < 0) {
    removalError.value = t("search.saved.changed");
    return;
  }
  const next = saved.groups.filter((_, position) => position !== index);
  if (!saved.save(next)) {
    removalError.value = saved.error;
    return;
  }
  if (target.name === editor.value?.original?.name) {
    editor.value = { draft: { name: "", query: "" } };
  }
  removal.value = undefined;
  notice.success(t("search.saved.deleted"), { duration: 2200 });
}
function move(index: number, by: number) {
  const next = [...saved.groups];
  const [item] = next.splice(index, 1);
  if (item) {
    next.splice(index + by, 0, item);
    saved.save(next);
  }
}
</script>

<template>
  <div class="search-extra">
    <div class="search-section-heading">
      <Button
        v-if="filters"
        appearance="plain"
        :icon="SlidersHorizontal"
        :icon-size="18"
        :aria-expanded="expanded"
        aria-controls="advanced-fields"
        @click="expanded = !expanded"
      >
        {{ t("search.filters.title")
        }}<span v-if="activeFilters.length" class="muted">{{
          t("search.filters.count", { count: activeFilters.length })
        }}</span>
        <ChevronDown :size="16" aria-hidden="true" />
      </Button>
      <Button
        appearance="plain"
        :icon="Bookmark"
        :icon-size="17"
        aria-haspopup="dialog"
        :text="expression ? t('search.saved.save') : t('search.saved.manage')"
        @click="edit()"
      />
    </div>
    <div v-if="filters" v-show="expanded" id="advanced-fields" class="advanced-fields">
      <div class="search-limits">
        <label
          >{{ t("search.filters.minRating")
          }}<Select v-model="rating">
            <option value="">{{ t("search.filters.any") }}</option>
            <option v-for="n in 5" :value="String(n)" :key="n">{{ t("search.filters.stars", { n }) }}</option>
          </Select></label
        >
        <label
          >{{ t("search.filters.jumpDate")
          }}<input
            class="form-field"
            type="date"
            :value="filters.date"
            @input="filters = { ...filters, date: ($event.target as HTMLInputElement).value }"
        /></label>
        <label v-for="(label, key) in limits" :key="key"
          >{{ label
          }}<NumberField
            :placeholder="t('search.filters.any')"
            :model-value="filters[key]"
            @update:model-value="filters = { ...filters, [key]: $event }"
            @keydown.enter.prevent=""
        /></label>
      </div>
      <div v-for="scope in scopes" :key="scope.title" class="search-scope" role="group" :aria-label="scope.title">
        <span>{{ scope.title }}</span>
        <Button
          v-for="(label, key) in scope.choices"
          :key="key"
          appearance="compact"
          :text="label"
          :aria-pressed="Boolean(filters[key])"
          @click="filters = { ...filters, [key]: !filters[key] }"
        />
      </div>
      <div class="search-section-heading">
        <label
          >{{ t("search.filters.torrentOnly")
          }}<Switch :model-value="filters.torrent" @update:model-value="filters = { ...filters, torrent: $event }"
        /></label>
        <Button
          appearance="plain"
          :icon="RotateCcw"
          :icon-size="16"
          :text="t('search.filters.reset')"
          :disabled="!activeFilters.length"
          @click="filters = {}"
        />
      </div>
    </div>
    <Message v-if="invalid" type="error" :text="invalid" />
    <div v-if="!expanded && activeFilters.length" class="search-chips">
      <Button
        v-for="item in activeFilters"
        :key="item.key"
        :label="t('search.filters.remove', { filter: item.label })"
        appearance="compact"
        @click="clearFilter(item.key)"
      >
        {{ item.label }} <X :size="15" aria-hidden="true" />
      </Button>
    </div>
    <RetryMessage
      v-if="saved.error && !editor"
      :text="saved.error"
      :loading="saved.syncing"
      class="flex items-center justify-between gap-2"
      @retry="saved.refresh"
    />
    <div
      v-if="saved.groups.length"
      class="search-chips saved-searches"
      role="group"
      :aria-label="t('search.saved.title')"
    >
      <span class="muted">{{ t("search.saved.title") }}</span>
      <Button
        v-for="group in choices"
        :key="group.name"
        appearance="compact"
        :text="group.name"
        :title="group.query"
        :aria-pressed="group.active"
        @click="emit('apply', group.query)"
      />
    </div>
    <Dialog
      class="confirmation-dialog"
      v-if="editor"
      :aria-label="t('search.saved.title')"
      @dismiss="editor = undefined"
    >
      <div class="confirmation-content search-groups" @keydown.enter="submitEditor">
        <h2>{{ editor.original ? t("search.saved.edit") : t("search.saved.title") }}</h2>
        <label
          >{{ t("search.saved.name")
          }}<input
            class="form-field"
            v-model="editor.draft.name"
            autofocus
            maxlength="40"
            :placeholder="t('search.saved.example')"
        /></label>
        <label
          >{{ t("search.terms.title")
          }}<input class="form-field" v-model="editor.draft.query" :placeholder="t('search.saved.query')"
        /></label>
        <Message v-if="saved.error" type="error" :text="saved.error" />
        <Message v-if="conflict" type="error" :text="conflict" />
        <DialogActions
          :confirm="t('common.action.save')"
          :disabled="!canSave"
          @cancel="editor = undefined"
          @confirm="save"
        />
        <div v-for="(group, index) in saved.groups" :key="group.name" class="search-group-row">
          <div class="min-w-0 flex-1 wrap-anywhere">
            <strong>{{ group.name }}</strong><span class="block text-[14px] text-muted">{{ group.query }}</span>
          </div>
          <Button
            appearance="icon"
            :icon="ArrowUp"
            :label="t('common.action.moveUp')"
            tooltip
            :disabled="index === 0"
            @click="move(index, -1)"
          />
          <Button
            appearance="icon"
            :icon="ArrowDown"
            :label="t('common.action.moveDown')"
            tooltip
            :disabled="index === saved.groups.length - 1"
            @click="move(index, 1)"
          />
          <Button appearance="icon" :icon="Pencil" :label="t('search.saved.edit')" tooltip @click="edit(group)" />
          <Button
            appearance="icon"
            :icon="Trash2"
            :label="t('search.saved.delete')"
            aria-haspopup="dialog"
            tooltip
            @click="requestRemoval(group)"
          />
        </div>
      </div>
      <Transition name="message-toast">
        <Message v-if="current" variant="toast" :type="current.type" :text="current.text" v-on="notice.events" />
      </Transition>
    </Dialog>
    <ConfirmationDialog
      v-if="removal"
      :title="t('search.saved.confirmTitle')"
      :message="t('search.saved.confirmMessage', { name: removal.name })"
      :confirm-label="t('common.action.delete')"
      :error="removalError"
      @cancel="removal = undefined"
      @confirm="confirmRemoval"
    />
  </div>
</template>
