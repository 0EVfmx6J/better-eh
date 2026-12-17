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
import { computed, onMounted, shallowRef } from "vue";
import { searchTokens, type SearchFilters } from "@better-eh/core";
import { t } from "../i18n";
import { useSavedSearchesStore } from "../stores/saved-searches";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import Message from "./base/Message.vue";
import Select from "./base/Select.vue";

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
const editing = shallowRef(false);
const original = shallowRef("");
const originalQuery = shallowRef("");
const changedElsewhere = computed(
  () =>
    Boolean(original.value) &&
    !saved.groups.some((group) => group.name === original.value && group.query === originalQuery.value),
);
const name = shallowRef("");
const query = shallowRef("");
const conflict = computed(() =>
  saved.groups.some((group) => group.name !== original.value && group.name === name.value.trim()),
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
function edit(label = "", text = props.expression) {
  original.value = label;
  originalQuery.value = text;
  name.value = label;
  query.value = text;
  editing.value = true;
}
function submitEditor(event: KeyboardEvent) {
  if (!event.isComposing && event.target instanceof HTMLInputElement) {
    event.preventDefault();
    save();
  }
}
function save() {
  if (!name.value.trim() || !query.value.trim() || conflict.value || changedElsewhere.value) {
    return;
  }
  const index = saved.groups.findIndex((group) => group.name === original.value);
  const value = { name: name.value.trim(), query: query.value.trim() };
  const next = [...saved.groups];
  if (index < 0) {
    next.push(value);
  } else {
    next[index] = value;
  }
  if (saved.save(next)) {
    editing.value = false;
  }
}
function remove(index: number) {
  const next = saved.groups.filter((_, position) => position !== index);
  const clearEditor = saved.groups[index]?.name === original.value;
  if (saved.save(next) && clearEditor) {
    edit("", "");
  }
}
function move(index: number, by: number) {
  const next = [...saved.groups];
  const [item] = next.splice(index, 1);
  if (item) {
    next.splice(index + by, 0, item);
    saved.save(next);
  }
}
function update(key: "min" | "max" | "date", event: Event) {
  const input = event.target;
  if (input instanceof HTMLInputElement) {
    filters.value = { ...filters.value, [key]: input.value };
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
          }}<input class="form-field" type="date" :value="filters.date" @input="update('date', $event)"
        /></label>
        <label
          >{{ t("search.filters.minPages")
          }}<input
            class="form-field"
            type="number"
            min="1"
            inputmode="numeric"
            :placeholder="t('search.filters.any')"
            :value="filters.min"
            @input="update('min', $event)"
            @keydown.enter.prevent=""
        /></label>
        <label
          >{{ t("search.filters.maxPages")
          }}<input
            class="form-field"
            type="number"
            min="1"
            inputmode="numeric"
            :placeholder="t('search.filters.any')"
            :value="filters.max"
            @input="update('max', $event)"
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
          }}<input
            class="settings-switch"
            type="checkbox"
            role="switch"
            :checked="filters.torrent"
            @change="filters = { ...filters, torrent: !filters.torrent }"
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
    <Message as="div" v-if="saved.error && !editing" type="error" class="flex items-center justify-between gap-2">
      <span>{{ saved.error }}</span>
      <Button appearance="compact" :loading="saved.syncing" :text="t('common.action.retry')" @click="saved.refresh" />
    </Message>
    <div
      v-if="saved.groups.length"
      class="search-chips saved-searches"
      role="group"
      :aria-label="t('search.saved.title')"
    >
      <span class="muted">{{ t("search.saved.title") }}</span>
      <Button
        v-for="group in saved.groups"
        :key="group.name"
        appearance="compact"
        :text="group.name"
        :title="group.query"
        :aria-pressed="searchTokens(group.query).every((item) => conditions.includes(item.text))"
        @click="emit('apply', group.query)"
      />
    </div>
    <Dialog class="confirmation-dialog" v-if="editing" :aria-label="t('search.saved.title')" @dismiss="editing = false">
      <div class="confirmation-content search-groups" @keydown.enter="submitEditor">
        <h2>{{ original ? t("search.saved.edit") : t("search.saved.title") }}</h2>
        <label
          >{{ t("search.saved.name")
          }}<input class="form-field" v-model="name" autofocus maxlength="40" :placeholder="t('search.saved.example')"
        /></label>
        <label
          >{{ t("search.terms.title")
          }}<input class="form-field" v-model="query" :placeholder="t('search.saved.query')"
        /></label>
        <Message v-if="saved.error" type="error" :text="saved.error" />
        <Message v-if="changedElsewhere" type="error" :text="t('search.saved.changed')" />
        <Message v-else-if="conflict" type="error" :text="t('search.saved.nameTaken')" />
        <div class="flex justify-end gap-[8px]">
          <Button @click="editing = false" :text="t('common.action.cancel')" /><Button
            variant="primary"
            @click="save"
            :text="t('common.action.save')"
            :disabled="!query.trim() || !name.trim() || conflict || changedElsewhere"
          />
        </div>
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
          <Button
            appearance="icon"
            :icon="Pencil"
            :label="t('search.saved.edit')"
            tooltip
            @click="edit(group.name, group.query)"
          />
          <Button appearance="icon" :icon="Trash2" :label="t('search.saved.delete')" tooltip @click="remove(index)" />
        </div>
      </div>
    </Dialog>
  </div>
</template>
