<script setup lang="ts">
import { ChevronDown, Cloud, HardDrive, RefreshCw } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
import { useBookCacheInspection } from "../composables/useBookCacheInspection";
import { useBookCacheStore } from "../stores/book-cache";
import { bookCacheCounts } from "../utils/book-cache-counts";
import { bookStatus, serverStatus, skippedResources, summaryWarning } from "../utils/book-cache-status";
import { bookPercent } from "../utils/book-percent";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";

const props = defineProps<{
  /**
   * 关联任务的画廊地址。
   */
  href: string;
}>();
const cache = useBookCacheStore();
const task = computed(() => cache.lookup(props.href));
const progress = computed(() => task.value?.progress);
const server = computed(() => task.value?.server);
const panel = useTemplateRef<HTMLElement>("panel");
const { busy, pending, refreshError, refresh } = useBookCacheInspection(panel, task);
const warning = computed(() => task.value && summaryWarning(task.value, refreshError.value));
const skipped = computed(() => skippedResources(progress.value?.skipped));
const counts = computed(() => (task.value ? bookCacheCounts(task.value, cache.serverScope) : []));
const sources = computed(() => {
  const current = task.value;
  if (!current) {
    return [];
  }
  const scope = cache.serverScope;
  const local = {
    icon: HardDrive,
    remote: false,
    label: "本机整本缓存进度",
    summary: scope || current.error ? "本机" : bookStatus[current.status],
    status: (scope ? "本机" : "") + (current.progress?.complete ? "已缓存" : bookStatus[current.status]),
    percent: bookPercent(current),
    showBar: true,
  };
  if (!scope) {
    return [local];
  }
  const remote = current.server;
  const checking = remote?.phase === "checking" && !remote.checkedAt;
  const status = "服务器" + serverStatus(current);
  return [
    local,
    {
      icon: Cloud,
      remote: true,
      label: "服务器缓存进度",
      summary: remote && !checking ? "服务器" : status,
      status,
      percent: remote && !checking ? bookPercent(current, scope) : undefined,
      showBar: remote && (!checking || current.status === "saving"),
    },
  ];
});
const imageSize = computed(() => {
  const bytes = progress.value?.bytes ?? 0;
  return bytes < 1048576 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
});
</script>

<template>
  <div v-if="task" ref="panel" class="book-progress">
    <details :key="task.gallery.href" class="book-cache-details">
      <summary class="book-progress-summary">
        <span class="book-progress-brief">
          <span v-for="source in sources" :key="source.label" class="book-progress-heading">
            <component :is="source.icon" :size="15" aria-hidden="true" />
            {{ source.summary }}{{ source.percent === undefined ? "" : ` ${source.percent}%` }}
          </span>
          <Message as="span" v-if="warning" class="book-progress-warning" :text="warning" />
        </span>
        <span class="book-progress-title">缓存详情</span>
        <ChevronDown :size="16" class="book-progress-chevron" aria-hidden="true" />
      </summary>
      <template v-for="source in sources" :key="source.label">
        <div class="book-progress-heading">
          <component v-if="cache.serverScope" :is="source.icon" :size="15" aria-hidden="true" />
          <Message as="span" :text="source.status" />
          <span v-if="source.percent !== undefined">{{ source.percent }}%</span>
          <template v-if="source.remote">
            <span v-if="cache.serverScope !== 'all'" class="muted">{{
              cache.serverScope === "pages" ? "仅页面" : "仅图片"
            }}</span>
            <Button
              appearance="plain"
              class="muted ms-auto grid size-7 place-items-center rounded-full hover:bg-line"
              label="刷新服务器进度"
              tooltip
              :disabled="busy"
              :loading="pending"
              :icon="RefreshCw"
              :icon-size="14"
              @click="refresh"
            />
          </template>
          <span v-else-if="progress?.bytes" class="muted ms-auto">{{ imageSize }}</span>
        </div>
        <progress v-if="source.showBar" max="100" :value="source.percent" :aria-label="source.label"></progress>
      </template>
      <template v-if="cache.serverScope">
        <table class="book-check-table">
          <thead>
            <tr>
              <th scope="col">内容</th>
              <th scope="col">本机</th>
              <th scope="col">服务器</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in counts" :key="row.label">
              <th scope="row">{{ row.label }}</th>
              <td>{{ row.local }}</td>
              <td>{{ row.remote }}</td>
            </tr>
          </tbody>
        </table>
        <p v-if="server?.checkedAt" class="muted mt-1 text-xs">
          {{ server.inventory ? "全部设备" : "本机清单" }} · 上次校验
          {{ new Date(server.checkedAt).toLocaleString("zh-CN") }}
        </p>
      </template>
      <dl v-else class="book-progress-counts">
        <div v-for="row in counts" :key="row.label">
          <dt>{{ row.label }}</dt>
          <dd>{{ row.local }}</dd>
        </div>
      </dl>
      <Message v-if="skipped" class="mt-2 wrap-anywhere text-muted" :text="skipped" />
      <Message v-if="refreshError" class="muted mt-1 text-xs wrap-anywhere" :text="refreshError" />
      <Message type="error" v-if="task.error" class="mt-2 wrap-anywhere text-muted" :text="task.error" />
    </details>
  </div>
</template>
