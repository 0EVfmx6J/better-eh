<script setup lang="ts">
import { computed, useTemplateRef, type Component } from "vue";
import LoadingSpinner from "../LoadingSpinner.vue";

// 动态标签中的 button 始终解析为原生元素。
defineOptions({ name: "BaseButton" });
const props = withDefaults(
  defineProps<{
    /**
     * 有目标地址时保留原生链接行为，包括新标签页打开。
     */
    href?: string;
    /**
     * 默认不提交所在表单。
     */
    type?: "button" | "submit" | "reset";
    /**
     * 默认是标准操作按钮，紧凑、纯图标和自定义布局共用交互。
     */
    appearance?: "action" | "compact" | "icon" | "plain";
    /**
     * 强调程度与按钮布局相互独立。
     */
    variant?: "primary" | "secondary" | "danger" | "danger-subtle";
    /**
     * 可选的前置图标。
     */
    icon?: Component;
    /**
     * 图标像素尺寸。
     */
    iconSize?: number;
    /**
     * 纯文字内容，复杂按钮可改用默认插槽。
     */
    text?: string;
    /**
     * 图标按钮或需要补充上下文的操作使用的无障碍名称。
     */
    label?: string;
    /**
     * 复用操作名称作为悬停提示。
     */
    tooltip?: boolean;
    /**
     * 同时支持禁用按钮和链接。
     */
    disabled?: boolean;
    /**
     * 等待时拦截重复提交并显示加载指示器。
     */
    loading?: boolean;
  }>(),
  { appearance: "action", loading: undefined },
);
const emit = defineEmits<{
  /**
   * 保留原始事件，调用者可检查修饰键、阻止导航或定位触发元素。
   */
  click: [event: MouseEvent];
}>();
const element = useTemplateRef<HTMLButtonElement | HTMLAnchorElement>("element");
const blocked = computed(() => props.disabled || props.loading);

function activate(event: MouseEvent) {
  if (blocked.value) {
    event.preventDefault();
    return;
  }
  emit("click", event);
}

defineExpose({ element, focus: (options?: FocusOptions) => element.value?.focus(options) });
</script>

<template>
  <component
    :is="href ? 'a' : 'button'"
    ref="element"
    :href="disabled ? undefined : href"
    :type="href ? undefined : (type ?? 'button')"
    :disabled="!href && blocked ? true : undefined"
    :role="href && disabled ? 'link' : undefined"
    :aria-disabled="href && blocked ? true : undefined"
    :aria-busy="loading"
    :aria-label="label"
    :title="tooltip ? label : undefined"
    :class="[
      {
        pill: appearance === 'action' || appearance === 'compact',
        'action-button': appearance === 'action',
        'icon-button': appearance === 'icon',
      },
      variant && variant !== 'secondary' && 'action-button-' + variant,
    ]"
    @click="activate"
  >
    <component v-if="loading || icon" :is="loading ? LoadingSpinner : icon" :size="iconSize ?? 20" aria-hidden="true" />
    <slot>{{ text }}</slot>
  </component>
</template>
