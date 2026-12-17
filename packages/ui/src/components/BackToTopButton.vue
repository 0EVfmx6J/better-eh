<script setup lang="ts">
import { ArrowUp } from "@lucide/vue";
import { t } from "../i18n";
import Button from "./base/Button.vue";

defineOptions({ inheritAttrs: false });
defineProps<{
  /**
   * 当前控件是否显示。
   */
  visible: boolean;
  /**
   * 显示给用户的文字。
   */
  label?: string;
  /**
   * 界面显示的标题。
   */
  title?: string;
  /**
   * 当前查询是否忽略了站点的默认过滤。
   */
  disabled?: boolean;
}>();
</script>

<template>
  <Transition name="back-to-top">
    <Button
      appearance="icon"
      v-if="visible"
      v-bind="$attrs"
      class="back-to-top"
      :label="label ?? t('common.scroll.top')"
      :title="title ?? label ?? t('common.scroll.top')"
      :disabled="disabled"
      :icon="ArrowUp"
      :icon-size="21"
    />
  </Transition>
</template>
