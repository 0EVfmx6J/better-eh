<script setup lang="ts">
import { useElementVisibility } from "@vueuse/core";
import { useTemplateRef } from "vue";

const element = useTemplateRef("element");
const visible = useElementVisibility(element);
</script>

<template>
  <span ref="element" class="skeleton" :class="{ 'is-visible': visible }" aria-hidden="true" />
</template>
