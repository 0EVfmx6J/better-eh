<script setup lang="ts">
import { FolderInput, Plus, Search, Tags, Trash2 } from "@lucide/vue";
import { computed, nextTick, ref, shallowRef, useId, useTemplateRef } from "vue";
import type { TagChange, TagsPage } from "@better-eh/core";
import Button from "../components/base/Button.vue";
import Dialog from "../components/base/Dialog.vue";
import DialogActions from "../components/base/DialogActions.vue";
import Message from "../components/base/Message.vue";
import Select from "../components/base/Select.vue";
import ConfirmationDialog from "../components/ConfirmationDialog.vue";
import FloatingSelectionBar from "../components/FloatingSelectionBar.vue";
import SelectionToggle from "../components/SelectionToggle.vue";
import TagEditor from "../components/TagEditor.vue";
import { usePageContent } from "../composables/usePageContent";
import { useTagChanges } from "../composables/useTagChanges";
import { t } from "../i18n";
import { useTagDirectoryStore } from "../stores/tag-directory";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: TagsPage;
}>();
const {
  props: { navigation },
  openLink,
} = usePageContent();
const tags = useTagDirectoryStore();
const filter = ref("");
const editor = shallowRef<{
  /**
   * 触发当前操作的元素，关闭后可归还焦点。
   */
  trigger: HTMLButtonElement;
  /**
   * 这次编辑或确认操作对应的站点标签编号。
   */
  tagId?: string;
}>();
const editorId = useId();
const selectionStart = useTemplateRef("selectionStart");
const groups = computed(() => props.page.groups.filter((group) => group.id !== props.page.activeGroup));
const visible = computed(() => {
  const query = filter.value.trim().toLowerCase();
  return props.page.tags.filter(
    (tag) => tag.name.toLowerCase().includes(query) || tags.translate?.(tag.name)?.toLowerCase().includes(query),
  );
});
const {
  selecting,
  selected,
  allSelected,
  toggleAll,
  action,
  setAction,
  target,
  actionError,
  submitSelection,
  saving,
  feedback,
  apply,
} = useTagChanges(navigation.commitTagChange, () => visible.value);
const rows = computed(() => {
  const editedId = editor.value?.tagId;
  const edited = editedId === undefined ? undefined : props.page.tags.find((tag) => tag.id === editedId);
  // 搜索暂时隐藏这行时继续保留编辑草稿。
  if (edited && !visible.value.includes(edited)) {
    return { tags: [...visible.value, edited], hiddenId: edited.id };
  }
  return { tags: visible.value, hiddenId: undefined };
});

function changeSelection(event: Event, id: string): void {
  const checkbox = event.currentTarget;
  if (!(checkbox instanceof HTMLInputElement)) {
    return;
  }
  if (checkbox.checked) {
    selected.add(id);
  } else {
    selected.delete(id);
  }
}

async function closeEditor(): Promise<void> {
  const trigger = editor.value?.trigger;
  editor.value = undefined;
  await nextTick();
  trigger?.focus({ preventScroll: true });
}

function toggleEditor(event: MouseEvent, tagId?: string): void {
  const trigger = event.currentTarget;
  if (!(trigger instanceof HTMLButtonElement)) {
    return;
  }
  if (feedback.value?.type === "error") {
    feedback.value = undefined;
  }
  if (editor.value?.trigger === trigger) {
    void closeEditor();
  } else {
    editor.value = { trigger, tagId };
  }
}

function makeInert(element: Element): void {
  element.setAttribute("inert", "");
}

async function save(change: TagChange): Promise<void> {
  if (await apply(change, change.kind === "edit" ? t("tags.editor.saved") : t("tags.editor.added"))) {
    await closeEditor();
  }
}
</script>

<template>
  <section aria-labelledby="tags-title" :aria-busy="saving">
    <div class="tags-heading flex flex-wrap items-center justify-between gap-3">
      <h1 id="tags-title">{{ t("site.menu.myTags") }}</h1>
      <Button
        appearance="compact"
        variant="primary"
        :icon="Plus"
        :icon-size="17"
        v-if="page.canAdd"
        :aria-expanded="Boolean(editor && editor.tagId === undefined)"
        :disabled="saving || selecting"
        @click="toggleEditor"
        :text="t('tags.editor.add')"
      />
    </div>

    <nav v-if="page.groups.length" class="tags-groups my-5 flex flex-wrap gap-2" :aria-label="t('tags.groups.title')">
      <Button
        appearance="compact"
        v-for="group in page.groups"
        :key="group.id"
        :aria-current="group.id === page.activeGroup ? 'true' : undefined"
        :href="group.href"
        @click="openLink($event, group.href)"
        :text="group.label"
      />
    </nav>

    <div class="tags-tools flex flex-wrap items-center gap-x-3 gap-y-2" @keydown.esc="selectionStart?.exit()">
      <label class="tags-filter">
        <Search :size="17" aria-hidden="true" />
        <input
          v-model="filter"
          type="search"
          :aria-label="t('tags.list.filter')"
          :placeholder="t('tags.list.filter')"
        />
      </label>
      <div class="ms-auto flex items-center gap-3">
        <span class="count">
          {{ t("tags.list.count", { count: visible.length, total: page.tags.length }) }}
          <span v-if="!page.groupEnabled"> · {{ t("tags.groups.disabled") }}</span>
        </span>
        <SelectionToggle
          v-if="page.tags.length || selecting"
          ref="selectionStart"
          v-model="selecting"
          :disabled="saving || (!selecting && !visible.length)"
        />
      </div>
    </div>

    <template v-if="feedback && feedback.tagId === undefined">
      <Message type="error" v-if="feedback.type === 'error'" variant="notice" :text="feedback.text" />
      <Message type="success" v-else class="tags-status my-3 text-muted" :text="feedback.text" />
    </template>

    <TagEditor
      v-if="editor && editor.tagId === undefined"
      v-show="!selecting"
      :default-color="page.defaultColor"
      :saving="saving"
      @save="save"
      @cancel="closeEditor"
    />

    <FloatingSelectionBar
      :open="selecting"
      class="tag-selection"
      role="group"
      :aria-label="t('catalog.selection.label')"
      :exit-label="t('catalog.selection.exit')"
      :selection="{ summary: t('tags.list.selected', { count: selected.size }), allSelected, empty: !visible.length }"
      :busy="saving"
      @exit="selectionStart?.exit()"
      @toggle-all="toggleAll"
    >
      <template #preview><Tags :size="22" /></template>
      <Button
        v-if="groups.length"
        class="selection-apply"
        variant="primary"
        :icon="FolderInput"
        :icon-size="17"
        :label="t('common.action.move')"
        aria-haspopup="dialog"
        tooltip
        :disabled="saving || !selected.size"
        @click="setAction('move')"
      >
        <span>{{ t("common.action.move") }}</span>
      </Button>
      <Button
        class="selection-apply"
        variant="danger-subtle"
        :icon="Trash2"
        :icon-size="17"
        :label="t('common.action.delete')"
        aria-haspopup="dialog"
        tooltip
        :disabled="saving || !selected.size"
        @click="setAction('remove')"
      >
        <span>{{ t("common.action.delete") }}</span>
      </Button>
    </FloatingSelectionBar>
    <Dialog
      v-if="action === 'move'"
      class="confirmation-dialog"
      :aria-label="t('tags.groups.target')"
      :busy="saving"
      @dismiss="setAction()"
    >
      <div class="confirmation-content grid gap-4 p-5">
        <h2>{{ t("tags.groups.move", { count: selected.size }) }}</h2>
        <Select v-model="target" :aria-label="t('tags.groups.target')" :disabled="saving" autofocus>
          <option value="">{{ t("tags.groups.choose") }}</option>
          <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.label }}</option>
        </Select>
        <Message v-if="actionError" type="error" class="wrap-anywhere" :text="actionError" />
        <DialogActions
          :confirm="t('common.action.move')"
          :disabled="!target"
          :busy="saving"
          @confirm="submitSelection"
          @cancel="setAction()"
        />
      </div>
    </Dialog>
    <ConfirmationDialog
      v-if="action === 'remove'"
      :title="t('tags.list.delete')"
      :message="t('tags.list.deleteMessage', { count: selected.size })"
      :confirm-label="t('common.action.confirmDelete')"
      :busy="saving"
      :error="actionError"
      @confirm="submitSelection"
      @cancel="setAction()"
    />

    <ul
      v-if="rows.tags.length"
      v-show="visible.length > 0"
      class="tags-list"
      :class="{ 'is-selecting': selecting }"
      :aria-label="t('tags.list.label')"
    >
      <li
        v-for="tag in rows.tags"
        v-show="tag.id !== rows.hiddenId"
        :key="tag.id"
        class="tags-row [border-bottom:1px_solid_var(--line)]"
      >
        <div class="tags-row-header" @keydown.esc="selectionStart?.exit()">
          <label v-if="selecting" class="tags-check">
            <input
              :checked="selected.has(tag.id)"
              type="checkbox"
              :value="tag.id"
              :aria-label="t('common.selection.item', { name: tag.name })"
              :disabled="saving"
              @change="changeSelection($event, tag.id)"
            />
          </label>
          <div class="tag-info flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
            <span class="tag-color" :style="{ backgroundColor: tag.color || page.defaultColor }" aria-hidden="true" />
            <strong class="tag-name wrap-anywhere" :title="tag.name">
              {{ tags.translate?.(tag.name) || tag.name }}
            </strong>
            <span v-if="tag.watched" class="tag-state">{{ t("tags.editor.watch") }}</span>
            <span v-if="tag.hidden" class="tag-state">{{ t("tags.editor.hide") }}</span>
            <span class="tag-weight">{{ t("tags.list.weight", { weight: tag.weight }) }}</span>
          </div>
          <Button
            appearance="compact"
            v-if="page.canEdit"
            :label="t(editor?.tagId === tag.id ? 'tags.list.collapseName' : 'tags.list.editName', { name: tag.name })"
            :aria-expanded="editor?.tagId === tag.id"
            :aria-controls="editor?.tagId === tag.id ? editorId + '-' + tag.id : undefined"
            :disabled="saving"
            @click="toggleEditor($event, tag.id)"
            :text="editor?.tagId === tag.id ? t('common.action.collapse') : t('common.action.edit')"
          />
        </div>
        <Transition name="tag-expand" @before-leave="makeInert">
          <div v-if="editor?.tagId === tag.id" :id="editorId + '-' + tag.id" class="tags-row-editor">
            <div>
              <TagEditor
                :tag="tag"
                :default-color="page.defaultColor"
                :saving="saving"
                :error="feedback?.type === 'error' && feedback.tagId === tag.id ? feedback.text : undefined"
                @save="save"
                @cancel="closeEditor"
              />
            </div>
          </div>
        </Transition>
        <Message
          type="success"
          v-if="feedback?.type === 'status' && feedback.tagId === tag.id"
          class="tag-edit-status"
          :text="feedback.text"
        />
      </li>
    </ul>
    <p v-if="!visible.length" class="empty">{{ filter.trim() ? t("tags.list.noMatch") : t("tags.list.empty") }}</p>
  </section>
</template>
