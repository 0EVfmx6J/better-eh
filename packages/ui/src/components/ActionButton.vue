<script setup lang="ts">
defineProps<{
  /**
   * 指向这条记录对应的站内地址。
   */
  href?: string;
  /**
   * 按钮的视觉用途，影响强调程度和危险操作样式。
   */
  variant?: "primary" | "secondary" | "danger" | "danger-subtle";
}>();
</script>

<template>
  <component
    :is="href ? 'a' : 'button'"
    :href="href"
    :type="href ? undefined : 'button'"
    class="pill action-button"
    :class="variant && variant !== 'secondary' ? 'action-button-' + variant : undefined"
  >
    <slot />
  </component>
</template>
