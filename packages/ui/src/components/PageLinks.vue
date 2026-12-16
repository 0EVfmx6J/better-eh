<script setup lang="ts">
import { ArrowLeft, ArrowRight } from "@lucide/vue";
import Button from "./base/Button.vue";

defineProps<{
  /**
   * 加载前一页使用的地址。
   */
  previous?: string;
  /**
   * 加载后一页使用的地址。
   */
  next?: string;
}>();
const emit = defineEmits<{
  /**
   * 把用户点到的地址及原始事件交给站内导航。
   */
  navigate: [event: MouseEvent, href: string];
}>();
</script>

<template>
  <nav class="pagination" aria-label="分页">
    <Button
      appearance="compact"
      :icon="ArrowLeft"
      :icon-size="16"
      v-if="previous"
      :href="previous"
      @click="emit('navigate', $event, previous)"
      text="上一页"
    />
    <Button appearance="compact" v-if="next" class="next" :href="next" @click="emit('navigate', $event, next)">
      下一页 <ArrowRight :size="16" aria-hidden="true" />
    </Button>
  </nav>
</template>
