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
const scopes = [
  { title: "搜索范围", choices: { title: "标题", tags: "标签", description: "描述" } },
  { title: "忽略过滤", choices: { language: "语言", excluded: "标签", uploader: "上传者" } },
] as const;
const flags = {
  torrent: "仅有种子",
  title: "搜索标题",
  tags: "搜索标签",
  description: "搜索描述",
  language: "忽略语言过滤",
  uploader: "忽略上传者过滤",
  excluded: "忽略标签过滤",
};
const rating = computed({
  get: () => filters.value?.rating ?? "",
  set: (value: string) => {
    filters.value = { ...filters.value, rating: value };
  },
});
const activeFilters = computed(() => {
  const data = filters.value ?? {};
  const labels = {
    ...flags,
    rating: data.rating + " 星以上",
    min: "至少 " + data.min + " 页",
    max: "至多 " + data.max + " 页",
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
        高级筛选<span v-if="activeFilters.length" class="muted">{{ activeFilters.length }} 项</span>
        <ChevronDown :size="16" aria-hidden="true" />
      </Button>
      <Button
        appearance="plain"
        :icon="Bookmark"
        :icon-size="17"
        aria-haspopup="dialog"
        :text="expression ? '保存为组合' : '管理常用搜索'"
        @click="edit()"
      />
    </div>
    <div v-if="filters" v-show="expanded" id="advanced-fields" class="advanced-fields">
      <div class="search-limits">
        <label
          >最低评分<Select v-model="rating">
            <option value="">不限</option>
            <option v-for="n in 5" :value="String(n)" :key="n">{{ n }} 星</option>
          </Select></label
        >
        <label
          >定位到日期<input class="form-field" type="date" :value="filters.date" @input="update('date', $event)"
        /></label>
        <label
          >最少页数<input
            class="form-field"
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="不限"
            :value="filters.min"
            @input="update('min', $event)"
            @keydown.enter.prevent=""
        /></label>
        <label
          >最多页数<input
            class="form-field"
            type="number"
            min="1"
            inputmode="numeric"
            placeholder="不限"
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
          >仅有种子<input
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
          text="重置筛选"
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
        :label="'移除筛选 ' + item.label"
        appearance="compact"
        @click="clearFilter(item.key)"
      >
        {{ item.label }} <X :size="15" aria-hidden="true" />
      </Button>
    </div>
    <Message as="div" v-if="saved.error && !editing" type="error" class="flex items-center justify-between gap-2">
      <span>{{ saved.error }}</span>
      <Button appearance="compact" :loading="saved.syncing" text="重试" @click="saved.refresh" />
    </Message>
    <div v-if="saved.groups.length" class="search-chips saved-searches" role="group" aria-label="常用搜索">
      <span class="muted">常用搜索</span>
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
    <Dialog class="confirmation-dialog" v-if="editing" aria-label="常用搜索" @dismiss="editing = false">
      <div class="confirmation-content search-groups" @keydown.enter="submitEditor">
        <h2>{{ original ? "编辑组合" : "常用搜索" }}</h2>
        <label
          >组合名称<input class="form-field" v-model="name" autofocus maxlength="40" placeholder="例如 中文长篇"
        /></label>
        <label>搜索条件<input class="form-field" v-model="query" placeholder="关键词或标签" /></label>
        <Message v-if="saved.error" type="error" :text="saved.error" />
        <Message v-if="changedElsewhere" type="error" text="该组合已在其他设备修改，请重新选择。" />
        <Message v-else-if="conflict" type="error" text="名称已被其他组合使用。" />
        <div class="flex justify-end gap-[8px]">
          <Button @click="editing = false" text="取消" /><Button
            variant="primary"
            @click="save"
            text="保存"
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
            label="上移"
            tooltip
            :disabled="index === 0"
            @click="move(index, -1)"
          />
          <Button
            appearance="icon"
            :icon="ArrowDown"
            label="下移"
            tooltip
            :disabled="index === saved.groups.length - 1"
            @click="move(index, 1)"
          />
          <Button appearance="icon" :icon="Pencil" label="编辑组合" tooltip @click="edit(group.name, group.query)" />
          <Button appearance="icon" :icon="Trash2" label="删除组合" tooltip @click="remove(index)" />
        </div>
      </div>
    </Dialog>
  </div>
</template>
