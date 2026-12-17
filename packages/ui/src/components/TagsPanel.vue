<script setup lang="ts">
import { Plus, Search } from "@lucide/vue";
import { computed, nextTick, ref, shallowRef, useId } from "vue";
import type { TagChange, TagsPage } from "@better-eh/core";
import { useTagChanges } from "../composables/useTagChanges";
import { t } from "../i18n";
import { useTagDirectoryStore } from "../stores/tag-directory";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import TagEditor from "./TagEditor.vue";

const props = defineProps<{
  /**
   * 解析后的页面数据。
   */
  page: TagsPage;
  /**
   * 提交变更并等待原站或上层确认。
   */
  commit: (change: TagChange) => Promise<void>;
}>();
const emit = defineEmits<{
  /**
   * 把用户点到的地址及原始事件交给站内导航。
   */
  navigate: [event: MouseEvent, url: string];
}>();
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
const { selected, target, confirmRemove, saving, feedback, apply, move, remove } = useTagChanges((change) =>
  props.commit(change),
);
const groups = computed(() => props.page.groups.filter((group) => group.id !== props.page.activeGroup));
const rows = computed(() => {
  const query = filter.value.trim().toLowerCase();
  const visible = props.page.tags.filter(
    (tag) => tag.name.toLowerCase().includes(query) || tags.translate?.(tag.name)?.toLowerCase().includes(query),
  );
  const editedId = editor.value?.tagId;
  const edited = editedId === undefined ? undefined : props.page.tags.find((tag) => tag.id === editedId);
  // 搜索暂时隐藏这行时继续保留编辑草稿。
  if (edited && !visible.includes(edited)) {
    return { tags: [...visible, edited], hiddenId: edited.id, count: visible.length };
  }
  return { tags: visible, hiddenId: undefined, count: visible.length };
});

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
        :disabled="saving"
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
        @click="emit('navigate', $event, group.href)"
        :text="group.label"
      />
    </nav>

    <div class="tags-tools flex flex-wrap items-center justify-between gap-3">
      <label class="tags-filter">
        <Search :size="17" aria-hidden="true" />
        <input
          v-model="filter"
          type="search"
          :aria-label="t('tags.list.filter')"
          :placeholder="t('tags.list.filter')"
        />
      </label>
      <span class="count"
        >{{ t("tags.list.count", { count: rows.count, total: page.tags.length })
        }}<span v-if="!page.groupEnabled"> · {{ t("tags.groups.disabled") }}</span></span
      >
    </div>

    <template v-if="feedback && feedback.tagId === undefined">
      <Message type="error" v-if="feedback.type === 'error'" variant="notice" :text="feedback.text" />
      <Message type="success" v-else class="tags-status my-3 text-muted" :text="feedback.text" />
    </template>

    <TagEditor
      v-if="editor && editor.tagId === undefined"
      :default-color="page.defaultColor"
      :saving="saving"
      @save="save"
      @cancel="closeEditor"
    />

    <div v-if="selected.length" class="tags-bulk flex flex-wrap items-center gap-2">
      <span class="count">{{ t("tags.list.selected", { count: selected.length }) }}</span>
      <template v-if="confirmRemove">
        <Button
          appearance="compact"
          variant="danger"
          :disabled="saving"
          @click="remove"
          :text="t('tags.list.delete')"
        />
        <Button
          appearance="compact"
          :disabled="saving"
          @click="confirmRemove = false"
          :text="t('common.action.cancel')"
        />
      </template>
      <template v-else>
        <select
          v-if="groups.length"
          v-model="target"
          class="tags-select"
          :aria-label="t('tags.groups.target')"
          :disabled="saving"
        >
          <option value="">{{ t("tags.groups.choose") }}</option>
          <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.label }}</option>
        </select>
        <Button
          appearance="compact"
          v-if="groups.length"
          :disabled="saving || !target"
          @click="move"
          :text="t('common.action.move')"
        />
        <Button
          appearance="compact"
          variant="danger-subtle"
          :disabled="saving"
          @click="confirmRemove = true"
          :text="t('common.action.delete')"
        />
        <Button appearance="compact" :disabled="saving" @click="selected = []" :text="t('common.selection.clear')" />
      </template>
    </div>

    <ul v-if="rows.tags.length" v-show="rows.count > 0" class="tags-list" :aria-label="t('tags.list.label')">
      <li
        v-for="tag in rows.tags"
        v-show="tag.id !== rows.hiddenId"
        :key="tag.id"
        class="tags-row [border-bottom:1px_solid_var(--line)]"
      >
        <div class="tags-row-header">
          <label class="tags-check">
            <input
              v-model="selected"
              type="checkbox"
              :value="tag.id"
              :aria-label="t('common.selection.item', { name: tag.name })"
              :disabled="saving"
            />
          </label>
          <div class="tag-info flex flex-wrap items-center gap-x-2.5 gap-y-1">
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
    <p v-if="!rows.count" class="empty">{{ filter.trim() ? t("tags.list.noMatch") : t("tags.list.empty") }}</p>
  </section>
</template>
