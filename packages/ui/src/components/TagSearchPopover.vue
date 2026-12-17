<script setup lang="ts">
import { Check, Search, SlidersHorizontal, Tag, Upload, X } from "@lucide/vue";
import { onClickOutside, useEventListener, useResizeObserver } from "@vueuse/core";
import { computed, onMounted, toRef, useTemplateRef, shallowRef, onScopeDispose } from "vue";
import type { TagChange } from "@better-eh/core";
import type { useNavigation } from "../composables/useNavigation";
import { t } from "../i18n";
import { useMessageStore } from "../stores/message";
import { searchSigns } from "../utils/search-terms";
import Button from "./base/Button.vue";
import Dialog from "./base/Dialog.vue";
import Message from "./base/Message.vue";
import Select from "./base/Select.vue";
import TagEditor from "./TagEditor.vue";

const props = defineProps<{
  /**
   * 恢复位置时要对齐的画廊卡片或阅读页。
   */
  anchor: HTMLElement;
  /**
   * 显示给用户的文字。
   */
  label: string;
  /**
   * 指向这条记录对应的站内地址。
   */
  href: string;
  /**
   * 搜索框中与当前标签匹配的完整条件，含包含、排除或可选标记。
   */
  inSearch?: string;
  /**
   * 搜索表达式。
   */
  term: string;
  /**
   * 站点支持可选标签。
   */
  optional: boolean;
  /**
   * 原站标签标识。
   */
  tagKey?: string;
  /**
   * 我的标签入口。
   */
  tagsHref?: string;
  /**
   * 获取当前分组及其保存操作。
   */
  loadTagGroup: ReturnType<typeof useNavigation>["loadTagGroup"];
}>();
const emit = defineEmits<{
  /**
   * 用户要求切换当前控件对应的状态。
   */
  toggle: [sign: string];
  /**
   * 根据输入生成站点的搜索结果地址。
   */
  search: [event: MouseEvent];
  /**
   * 关闭当前提示或弹层，可指定是否恢复焦点。
   */
  dismiss: [restoreFocus: boolean];
}>();
const uploader = computed(() => /^uploader:/i.test(props.term));
const selectedSign = computed(() => props.inSearch?.match(/^[-~]?/)?.[0]);
const editor = shallowRef(false);
const loaded = shallowRef<Awaited<ReturnType<typeof props.loadTagGroup>>>();
const error = shallowRef("");
const busy = shallowRef(false);
const messages = useMessageStore();
const existing = computed(() =>
  loaded.value?.group.tags.find((item) => item.name.toLowerCase() === props.tagKey?.toLowerCase()),
);
const writable = computed(() => (existing.value ? loaded.value?.group.canEdit : loaded.value?.group.canAdd));
let request: AbortController | undefined;
onScopeDispose(() => request?.abort());
async function manage(href: string) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  editor.value = true;
  error.value = "";
  loaded.value = undefined;
  try {
    const group = await props.loadTagGroup(href, controller.signal);
    if (!controller.signal.aborted) {
      loaded.value = group;
    }
  } catch {
    if (!controller.signal.aborted) {
      error.value = t("tags.list.loadError");
    }
  }
}
async function save(change: TagChange) {
  if (!loaded.value || busy.value) {
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    await loaded.value.save(change);
    messages.success(t("tags.editor.preferencesSaved"));
    emit("dismiss", true);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t("common.error.save");
  } finally {
    busy.value = false;
  }
}
const dialog = useTemplateRef("dialog");
const panel = computed(() => dialog.value?.element);
function selectGroup(id: string) {
  const href = loaded.value?.group.groups.find((group) => group.id === id)?.href;
  if (href) {
    void manage(href);
  }
}

function place(): void {
  const popup = panel.value;
  if (!popup) {
    return;
  }
  const anchor = props.anchor.getBoundingClientRect();
  const header = props.anchor.closest(".eh-app")?.querySelector(".masthead");
  const { width, height } = popup.getBoundingClientRect();
  const gutter = 12;
  const gap = 8;
  const topEdge = Math.max(gutter, header?.getBoundingClientRect().bottom ?? 0);
  const bottomEdge = window.innerHeight - gutter;
  if (!props.anchor.isConnected || anchor.bottom <= topEdge || anchor.top >= bottomEdge) {
    if (!editor.value) {
      emit("dismiss", false);
    }
    return;
  }
  const below = anchor.bottom + gap;
  const spaceBelow = bottomEdge - below;
  const spaceAbove = anchor.top - gap - topEdge;
  const top = height <= spaceBelow || spaceBelow >= spaceAbove ? below : anchor.top - gap - height;
  popup.style.left = Math.max(gutter, Math.min(anchor.left, window.innerWidth - width - gutter)) + "px";
  popup.style.top = Math.max(topEdge, Math.min(top, bottomEdge - height)) + "px";
}

function onFocusout(event: FocusEvent): void {
  if (!editor.value && event.relatedTarget instanceof Node && !panel.value?.contains(event.relatedTarget)) {
    emit("dismiss", false);
  }
}

onMounted(place);
onClickOutside(panel, () => !editor.value && emit("dismiss", false), { ignore: [toRef(props, "anchor")] });
useEventListener(() => props.anchor.closest(".eh-app"), "scroll", place, { passive: true });
useEventListener(window, "resize", place);
useResizeObserver(() => [props.anchor, panel.value], place);
</script>

<template>
  <Dialog
    id="gallery-tag-search"
    ref="dialog"
    class="tag-search-popover"
    :modal="false"
    aria-labelledby="gallery-tag-search-label"
    @dismiss="emit('dismiss', true)"
    @focusout="onFocusout"
  >
    <div class="tag-actions" @mousedown.prevent>
      <div class="tag-actions-heading">
        <component :is="uploader ? Upload : Tag" :size="17" aria-hidden="true" />
        <h2
          id="gallery-tag-search-label"
          tabindex="-1"
          autofocus
          class="min-w-0 flex-1 text-[16px] font-[650] wrap-anywhere"
        >
          {{ label }}
        </h2>
        <Button
          v-if="tagKey && tagsHref"
          appearance="plain"
          :icon="SlidersHorizontal"
          :icon-size="15"
          aria-haspopup="dialog"
          @click="manage(tagsHref)"
          :text="t('tags.editor.manage')"
        />
      </div>
      <Button
        class="tag-direct-search"
        variant="primary"
        :icon="Search"
        :icon-size="17"
        :href="href"
        @click="emit('search', $event)"
        :text="uploader ? t('tags.search.uploader') : t('tags.search.direct')"
      />
      <div class="tag-actions-heading">
        <h3 id="tag-search-conditions" class="flex-1 font-semibold">
          {{ inSearch ? t("tags.search.added") : t("tags.search.add") }}
        </h3>
        <Button
          v-if="inSearch"
          appearance="plain"
          :icon="X"
          :icon-size="15"
          :label="t('tags.search.remove')"
          :text="t('common.action.remove')"
          @click="emit('toggle', 'remove')"
        />
      </div>
      <div class="tag-conditions" role="group" aria-labelledby="tag-search-conditions">
        <Button
          v-for="item in searchSigns(term, optional)"
          :key="item.sign"
          class="tag-condition"
          appearance="plain"
          :label="item.label"
          :aria-describedby="'tag-hint-' + item.sign"
          :aria-pressed="selectedSign === item.sign"
          @click="emit('toggle', item.sign)"
        >
          <span class="tag-condition-sign" aria-hidden="true">{{ item.sign === "-" ? "−" : item.sign || "+" }}</span>
          <span class="font-semibold">{{ item.label }}</span>
          <span :id="'tag-hint-' + item.sign" class="text-[14px] text-muted">{{ item.hint }}</span>
          <Check v-if="selectedSign === item.sign" :size="17" aria-hidden="true" />
        </Button>
      </div>
    </div>
  </Dialog>
  <Dialog
    v-if="editor && tagKey && tagsHref"
    class="confirmation-dialog"
    :busy="busy"
    :aria-label="t('tags.editor.manage')"
    @dismiss="editor = false"
  >
    <div class="tag-preferences confirmation-content">
      <h2 class="wrap-anywhere">{{ tagKey }}</h2>
      <Select
        v-if="loaded?.group.groups.length"
        :aria-label="t('tags.groups.title')"
        :disabled="busy"
        :model-value="loaded.group.activeGroup"
        @update:model-value="selectGroup"
      >
        <option v-for="group in loaded.group.groups" :key="group.id" :value="group.id">{{ group.label }}</option>
      </Select>
      <TagEditor
        v-if="loaded && writable"
        :tag="existing"
        :initial-name="tagKey"
        :default-color="loaded.group.defaultColor"
        :saving="busy"
        :error="error"
        @save="save"
        @cancel="editor = false"
      />
      <template v-else>
        <Message :text="error || (loaded ? t('tags.groups.locked') : t('tags.list.loading'))" />
        <Button v-if="error" :text="t('common.action.retry')" @click="manage(tagsHref)" /><Button
          :text="t('common.action.close')"
          @click="editor = false"
        />
      </template>
    </div>
  </Dialog>
</template>
