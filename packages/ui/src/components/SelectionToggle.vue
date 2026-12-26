<script setup lang="ts">
import { nextTick, useTemplateRef } from "vue";
import { t } from "../i18n";
import Button from "./base/Button.vue";

const props = defineProps<{
  /**
   * 保存期间禁止切换多选状态。
   */
  disabled?: boolean;
}>();
const selecting = defineModel<boolean>({ required: true });
const button = useTemplateRef("button");

async function exit() {
  if (!selecting.value || props.disabled) {
    return;
  }
  selecting.value = false;
  await nextTick();
  button.value?.focus({ preventScroll: true });
}

defineExpose({ exit });
</script>

<template>
  <Button
    ref="button"
    :disabled="disabled"
    :aria-expanded="selecting"
    :variant="selecting ? 'primary' : 'secondary'"
    :label="selecting ? t('catalog.selection.cancel') : undefined"
    :text="selecting ? t('common.action.cancel') : t('catalog.selection.enter')"
    @click="selecting = !selecting"
  />
</template>
