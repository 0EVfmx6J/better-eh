<script setup lang="ts">
import { Bookmark, Cable, Cloud, CloudOff, History, MapPin, Search } from "@lucide/vue";
import { onMounted, ref, useId, useTemplateRef } from "vue";
import ActionButton from "./ActionButton.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import LoadingSpinner from "./LoadingSpinner.vue";
import type { SyncSettingsControls } from "./types/sync-settings";

const props = defineProps<{
  /**
   * 当前设备提供的同步设置操作。
   */
  settings?: SyncSettingsControls;
}>();

const id = useId();
const title = useTemplateRef("title");
const server = ref(props.settings?.server ?? "");
const pairingCode = ref("");
const busy = ref<"check" | "save" | "disconnect">();
const checkingSucceeded = ref(false);
const error = ref("");
const confirmDisconnect = ref(false);

onMounted(() => title.value?.focus({ preventScroll: true }));

function resetFeedback(): void {
  checkingSucceeded.value = false;
  error.value = "";
}

async function run(action: NonNullable<typeof busy.value>): Promise<void> {
  const settings = props.settings;
  if (!settings || busy.value) {
    return;
  }
  resetFeedback();
  busy.value = action;
  try {
    if (action === "disconnect") {
      await settings.disconnect();
    } else {
      await settings[action](server.value, pairingCode.value);
      checkingSucceeded.value = action === "check";
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "操作失败，请重试。";
  } finally {
    busy.value = undefined;
  }
}

function changeDisconnectConfirmation(show: boolean): void {
  resetFeedback();
  confirmDisconnect.value = show;
}
</script>

<template>
  <section class="sync-settings" :aria-labelledby="id + '-title'">
    <header class="sync-heading">
      <h1 :id="id + '-title'" ref="title" tabindex="-1">同步设置</h1>
      <p>在自己的设备之间同步 Better EH 数据。</p>
    </header>

    <div class="sync-layout">
      <div class="sync-main">
        <div class="sync-state" :class="{ 'sync-state-enabled': settings?.server }">
          <span class="sync-state-icon">
            <Cloud v-if="settings?.server" :size="22" aria-hidden="true" />
            <CloudOff v-else :size="22" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h2>{{ settings?.server ? "同步已启用" : "仅使用本地存储" }}</h2>
            <p v-if="settings?.server" class="sync-active-server">{{ settings.server }}</p>
            <p v-else>连接同步服务后，其他设备也能访问同步记录。</p>
          </div>
        </div>

        <form v-if="settings" class="sync-form" novalidate @submit.prevent="run('save')" @input="resetFeedback">
          <div class="sync-field">
            <label :for="id + '-server'">同步服务地址</label>
            <input
              :id="id + '-server'"
              v-model="server"
              type="url"
              inputmode="url"
              placeholder="https://sync.example.com"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              required
              :disabled="Boolean(busy)"
            />
          </div>
          <div class="sync-field">
            <label :for="id + '-pairing'">配对码</label>
            <input
              :id="id + '-pairing'"
              v-model="pairingCode"
              type="password"
              :placeholder="settings.server ? '已保存配对码' : '粘贴服务端导出的配对码'"
              :aria-describedby="id + '-pairing-help'"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :disabled="Boolean(busy)"
            />
            <p :id="id + '-pairing-help'">
              {{
                settings.server
                  ? "服务地址相同时，留空会继续使用已保存的配对码。"
                  : "在自己的其他设备上使用相同的地址和配对码。"
              }}
            </p>
          </div>

          <div class="sync-actions">
            <ActionButton type="submit" variant="primary" :disabled="Boolean(busy)">
              <LoadingSpinner v-if="busy === 'save'" :size="16" aria-hidden="true" />
              {{ busy === "save" ? "正在连接…" : settings.server ? "保存设置" : "连接并启用" }}
            </ActionButton>
            <ActionButton :disabled="Boolean(busy)" @click="run('check')">
              <LoadingSpinner v-if="busy === 'check'" :size="16" aria-hidden="true" />
              <Cable v-else :size="16" aria-hidden="true" />
              {{ busy === "check" ? "正在测试…" : "测试连接" }}
            </ActionButton>
          </div>
          <p v-if="checkingSucceeded" class="sync-feedback sync-feedback-success" role="status">连接测试成功。</p>
          <p v-if="error && !confirmDisconnect" class="sync-feedback sync-feedback-error" role="alert">{{ error }}</p>
        </form>
        <p v-else class="sync-unavailable">当前脚本管理器无法保存同步设置。</p>

        <div v-if="settings?.server" class="sync-disconnect">
          <ActionButton variant="danger-subtle" :disabled="Boolean(busy)" @click="changeDisconnectConfirmation(true)">
            断开同步
          </ActionButton>
        </div>
      </div>

      <aside class="sync-scope" :aria-labelledby="id + '-scope'">
        <h2 :id="id + '-scope'">同步内容</h2>
        <ul>
          <li><Search :size="17" aria-hidden="true" />搜索历史</li>
          <li><History :size="17" aria-hidden="true" />浏览历史</li>
          <li><MapPin :size="17" aria-hidden="true" />阅读进度</li>
          <li><Bookmark :size="17" aria-hidden="true" />稍后阅读</li>
        </ul>
        <p>同步请求和响应均加密传输。</p>
      </aside>
    </div>

    <ConfirmationDialog
      v-if="confirmDisconnect"
      title="断开这台设备的同步？"
      message="这台设备会切回本地存储，服务器上的同步记录会继续保留。"
      confirm-label="断开同步"
      :busy="busy === 'disconnect'"
      :error="error"
      @cancel="changeDisconnectConfirmation(false)"
      @confirm="run('disconnect')"
    />
  </section>
</template>
