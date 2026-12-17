<script setup lang="ts">
import { onMounted, reactive, ref, useTemplateRef } from "vue";
import type { ManagedTag, TagChange, TagPreferences } from "@better-eh/core";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import TagColorPicker from "./TagColorPicker.vue";

const props = defineProps<{
  /**
   * 当前选中或正在编辑的站点标签。
   */
  tag?: ManagedTag;
  /**
   * 详情页传入的标签名称。
   */
  initialName?: string;
  /**
   * 未单独指定标签颜色时使用的分组颜色。
   */
  defaultColor: string;
  /**
   * 是否正在等待保存请求完成。
   */
  saving: boolean;
  /**
   * 最近失败的原因，用来给用户显示重试提示。
   */
  error?: string;
}>();
const emit = defineEmits<{
  /**
   * 用户确认保存时向上层提交变更。
   */
  save: [change: TagChange];
  /**
   * 用户放弃这次操作时通知上层。
   */
  cancel: [];
}>();
const form = useTemplateRef("form");
const name = ref(props.initialName ?? "");
const preferences = reactive<TagPreferences>({
  color: props.tag?.color ?? "",
  weight: props.tag?.weight ?? 10,
  watched: props.tag?.watched ?? false,
  hidden: props.tag?.hidden ?? false,
});

onMounted(() => {
  if (!props.tag) {
    form.value?.focus();
  }
});

function submit(): void {
  if (props.saving || typeof preferences.weight !== "number" || !Number.isInteger(preferences.weight)) {
    return;
  }
  if (props.tag) {
    emit("save", { kind: "edit", id: props.tag.id, ...preferences });
  } else if (name.value.trim()) {
    emit("save", { kind: "add", name: name.value.trim(), ...preferences });
  }
}
</script>

<template>
  <form
    ref="form"
    class="tags-editor"
    :aria-label="tag ? '编辑标签 ' + tag.name : '添加标签'"
    tabindex="-1"
    @submit.prevent="submit"
  >
    <h2 v-if="!tag && !initialName">添加标签</h2>
    <fieldset class="tags-fields" :disabled="saving">
      <label v-if="!tag && !initialName" class="tags-field">
        标签名称
        <input v-model="name" placeholder="namespace:tag" required />
      </label>
      <TagColorPicker v-model="preferences.color" :default-color="defaultColor" />
      <label class="tags-field">
        权重
        <input v-model.number="preferences.weight" type="number" min="-99" max="99" step="1" required />
      </label>
      <label class="tags-check"><input v-model="preferences.watched" type="checkbox" /> 关注</label>
      <label class="tags-check"><input v-model="preferences.hidden" type="checkbox" /> 隐藏</label>
    </fieldset>
    <Message type="error" v-if="error" variant="notice" :text="error" />
    <div class="flex flex-wrap gap-2">
      <Button
        appearance="compact"
        variant="primary"
        type="submit"
        :disabled="saving"
        :text="saving ? '保存中…' : '保存'"
      />
      <Button appearance="compact" :disabled="saving" @click="emit('cancel')" text="取消" />
    </div>
  </form>
</template>
