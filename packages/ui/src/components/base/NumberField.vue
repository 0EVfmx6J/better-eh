<script setup lang="ts">
import { useTemplateRef } from "vue";

const input = useTemplateRef("input");
const value = defineModel<string>();
defineExpose({ select: () => input.value?.select() });
</script>

<template>
  <input
    ref="input"
    type="number"
    inputmode="numeric"
    min="1"
    class="form-field"
    :value="value"
    @input="value = ($event.target as HTMLInputElement).value"
  />
</template>
