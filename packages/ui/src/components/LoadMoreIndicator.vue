<script setup lang="ts">
import { t } from "../i18n";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import LoadingSpinner from "./LoadingSpinner.vue";

defineProps<{
  /**
   * 正在等待加载请求返回。
   */
  loading: boolean;
  /**
   * 最近失败的原因，用来给用户显示重试提示。
   */
  error?: string;
  /**
   * 是否在控件上显示可执行操作的提示。
   */
  showHint: boolean;
}>();
const emit = defineEmits<{
  /**
   * 请求加载当前尚未取得的数据。
   */
  load: [];
  /**
   * 用户请求再次执行最近失败的操作。
   */
  retry: [];
}>();
</script>

<template>
  <div class="infinite-sentinel grid min-h-[94px] place-items-center pt-6 pb-[38px]" aria-live="polite">
    <div class="infinite-sentinel-inner" :class="{ 'is-loading': loading }">
      <LoadingSpinner v-if="loading" :size="18" />
      <Message v-else-if="error" as="span" class="infinite-error">
        <span>{{ error }}</span>
        <Button appearance="compact" @click="emit('retry')" :text="t('common.action.retry')" />
      </Message>
      <Button
        appearance="plain"
        v-else-if="showHint"
        class="infinite-hint min-h-9 rounded-[9px] px-3 py-1.5 text-[12px] text-muted [border:1px_solid_var(--line)] active:[transform:scale(.97)]"
        @click="emit('load')"
        :text="t('common.scroll.loadMore')"
      />
    </div>
  </div>
</template>
