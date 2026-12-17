<script setup lang="ts">
import { Bookmark, Cable, Cloud, CloudOff, FileText, History, Image, MapPin, Search, Star } from "@lucide/vue";
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import type { SyncSettingsControls } from "./types/sync-settings";

const props = defineProps<{
  /**
   * 当前设备提供的同步设置操作。
   */
  settings?: SyncSettingsControls;
}>();

const id = useId();
const title = useTemplateRef("title");
const connection = ref({ server: props.settings?.server ?? "", pairing: "" });
const serverChanged = computed(() => connection.value.server.trim() !== (props.settings?.server ?? ""));
const fields = computed(
  () =>
    [
      { key: "server", label: "同步服务地址", type: "url", placeholder: "https://sync.example.com", help: undefined },
      {
        key: "pairing",
        label: "配对码",
        type: "password",
        placeholder: props.settings?.server && !serverChanged.value ? "已保存配对码" : "粘贴服务端导出的配对码",
        help: props.settings?.server
          ? "使用原服务可留空，更换服务请填写新配对码。"
          : "在自己的其他设备上使用相同的地址和配对码。",
      },
    ] as const,
);
const enabled = ref(props.settings?.enabled ?? false);
const features = ref(props.settings && { ...props.settings.features });
const active = computed(() => props.settings?.enabled && Object.values(props.settings.features).some(Boolean));
const switches = [
  { key: "searchHistory", label: "搜索历史", icon: Search },
  { key: "savedSearches", label: "常用搜索", icon: Star },
  { key: "readingHistory", label: "浏览历史", icon: History },
  { key: "readingProgress", label: "阅读进度", icon: MapPin },
  { key: "readLater", label: "稍后阅读", icon: Bookmark },
  { key: "imageCache", label: "图片缓存", icon: Image },
  { key: "pageCache", label: "页面缓存", icon: FileText },
] as const;
const changedFields = computed(() => {
  const settings = props.settings;
  const selected = features.value;
  if (!settings || !selected) {
    return [];
  }
  const changes: string[] = [];
  if (serverChanged.value) {
    changes.push("服务地址");
  }
  if (connection.value.pairing.trim()) {
    changes.push("配对码");
  }
  if (enabled.value !== settings.enabled || switches.some(({ key }) => selected[key] !== settings.features[key])) {
    changes.push("同步选项");
  }
  return changes;
});
type Action = "check" | "save" | "disconnect";
const busy = ref<Action>();
const checkingSucceeded = ref(false);
const errors = ref<Partial<Record<Action, string>>>({});
const confirmDisconnect = ref(false);

onMounted(() => title.value?.focus({ preventScroll: true }));

function resetFeedback(): void {
  checkingSucceeded.value = false;
  errors.value = {};
}

async function run(action: Action): Promise<void> {
  const settings = props.settings;
  if (!settings || busy.value) {
    return;
  }
  const { server, pairing } = connection.value;
  resetFeedback();
  busy.value = action;
  try {
    if (action === "disconnect") {
      await settings.disconnect();
    } else if (action === "check") {
      await settings.check(server, pairing);
      checkingSucceeded.value = true;
    } else if (features.value) {
      await settings.save(server, pairing, enabled.value, { ...features.value });
    }
  } catch (cause) {
    errors.value[action] = cause instanceof Error ? cause.message : "操作失败，请重试。";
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
  <section class="settings-page sync-settings" :aria-labelledby="id + '-title'">
    <header class="settings-heading">
      <h1 :id="id + '-title'" ref="title" tabindex="-1">同步设置</h1>
    </header>

    <form class="sync-layout" novalidate @submit.prevent="run('save')" @input="resetFeedback">
      <div class="sync-state" :class="{ 'sync-state-enabled': active }">
        <span class="sync-state-icon">
          <component :is="active ? Cloud : CloudOff" :size="22" aria-hidden="true" />
        </span>
        <div class="min-w-0 grow">
          <h2>{{ active ? "同步已启用" : settings?.server ? "同步已暂停" : "仅使用本地存储" }}</h2>
          <p v-if="settings?.server" class="sync-active-server">{{ settings.server }}</p>
          <p v-else>连接同步服务后，其他设备也能访问同步记录。</p>
        </div>
        <Button
          v-if="settings?.server"
          variant="danger-subtle"
          :disabled="Boolean(busy)"
          @click="changeDisconnectConfirmation(true)"
          text="断开同步"
        />
      </div>

      <template v-if="settings && features">
        <section class="sync-main" :aria-labelledby="id + '-connection'">
          <h2 :id="id + '-connection'">服务器连接</h2>
          <div v-for="field in fields" :key="field.key" class="sync-field">
            <label :for="id + '-' + field.key">{{ field.label }}</label>
            <input
              class="form-field"
              :id="id + '-' + field.key"
              v-model="connection[field.key]"
              :type="field.type"
              :inputmode="field.type === 'url' ? 'url' : undefined"
              :placeholder="field.placeholder"
              :aria-describedby="field.help ? id + '-pairing-help' : undefined"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              :required="field.type === 'url'"
              :disabled="Boolean(busy)"
            />
            <p v-if="field.help" :id="id + '-pairing-help'">{{ field.help }}</p>
          </div>

          <Button
            class="justify-self-start"
            :icon="Cable"
            :loading="busy === 'check'"
            :icon-size="16"
            :disabled="Boolean(busy)"
            @click="run('check')"
            :text="busy === 'check' ? '正在测试…' : '测试连接'"
          />
          <Message
            type="success"
            v-if="checkingSucceeded"
            class="sync-feedback sync-feedback-success"
            text="连接测试成功。"
          />
          <Message type="error" v-if="errors.check" class="sync-feedback sync-feedback-error" :text="errors.check" />
        </section>

        <section class="sync-scope" :aria-labelledby="id + '-scope'">
          <h2 :id="id + '-scope'">同步内容</h2>
          <label class="sync-switch-row sync-switch-master">
            <span>启用同步</span>
            <input v-model="enabled" class="settings-switch" type="checkbox" role="switch" :disabled="Boolean(busy)" />
          </label>
          <fieldset class="sync-feature-list" :disabled="!enabled || Boolean(busy)" aria-label="单项同步和缓存开关">
            <label v-for="{ key, label, icon } in switches" :key="key" class="sync-switch-row">
              <component :is="icon" :size="17" aria-hidden="true" />
              <span>{{ label }}</span>
              <input v-model="features[key]" class="settings-switch" type="checkbox" role="switch" />
            </label>
          </fieldset>
        </section>

        <footer class="sync-save">
          <Message
            v-if="errors.save"
            as="div"
            type="error"
            class="sync-feedback sync-feedback-error"
            :text="errors.save"
          />
          <p v-else role="status" :class="{ 'sync-changed': changedFields.length }">
            {{ changedFields.length ? changedFields.join("、") + "尚未保存" : "连接信息和同步选项将一起保存到本机。" }}
          </p>
          <Button
            type="submit"
            variant="primary"
            :disabled="Boolean(busy)"
            :loading="busy === 'save'"
            :icon-size="16"
            :text="busy === 'save' ? '正在保存…' : '保存全部设置'"
          />
        </footer>
      </template>
      <p v-else class="sync-unavailable">当前脚本管理器无法保存同步设置。</p>
    </form>

    <ConfirmationDialog
      v-if="confirmDisconnect"
      title="断开这台设备的同步？"
      message="这台设备会切回本地存储，服务器上的同步记录会继续保留。"
      confirm-label="断开同步"
      :busy="busy === 'disconnect'"
      :error="errors.disconnect ?? ''"
      @cancel="changeDisconnectConfirmation(false)"
      @confirm="run('disconnect')"
    />
  </section>
</template>
