<script setup lang="ts" generic="Value extends string | number | boolean">
import { ChevronDown } from "@lucide/vue";

defineOptions({ inheritAttrs: false });
const selected = defineModel<Value>({ required: true });
</script>

<template>
  <span class="select-field">
    <select v-bind="$attrs" v-model="selected" class="form-field">
      <slot />
    </select>
    <ChevronDown :size="16" aria-hidden="true" />
  </span>
</template>
