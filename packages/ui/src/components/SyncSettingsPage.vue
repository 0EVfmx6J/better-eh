<script setup lang="ts">
import { Bookmark, Cable, Cloud, CloudOff, FileText, History, Image, MapPin, Search, Star } from "@lucide/vue";
import { computed, onMounted, ref, useId, useTemplateRef } from "vue";
import { t, listText } from "../i18n";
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
      {
        key: "server",
        label: t("sync.connection.serverUrl"),
        type: "url",
        placeholder: "https://sync.example.com",
        help: undefined,
      },
      {
        key: "pairing",
        label: t("sync.connection.pairCode"),
        type: "password",
        placeholder:
          props.settings?.server && !serverChanged.value
            ? t("sync.connection.savedPair")
            : t("sync.connection.pastePair"),
        help: props.settings?.server ? t("sync.connection.pairHelp") : t("sync.connection.otherDevices"),
      },
    ] as const,
);
const enabled = ref(props.settings?.enabled ?? false);
const features = ref(props.settings && { ...props.settings.features });
const active = computed(() => props.settings?.enabled && Object.values(props.settings.features).some(Boolean));
const switches = computed(
  () =>
    [
      { key: "searchHistory", label: t("search.history.title"), icon: Search },
      { key: "savedSearches", label: t("search.saved.title"), icon: Star },
      { key: "readingHistory", label: t("library.section.history"), icon: History },
      { key: "readingProgress", label: t("reader.progress.title"), icon: MapPin },
      { key: "readLater", label: t("library.section.later"), icon: Bookmark },
      { key: "imageCache", label: t("sync.scope.imageCache"), icon: Image },
      { key: "pageCache", label: t("sync.scope.pageCache"), icon: FileText },
    ] as const,
);
const changedFields = computed(() => {
  const settings = props.settings;
  const selected = features.value;
  if (!settings || !selected) {
    return [];
  }
  const changes: string[] = [];
  if (serverChanged.value) {
    changes.push(t("sync.connection.serverAddress"));
  }
  if (connection.value.pairing.trim()) {
    changes.push(t("sync.connection.pairCode"));
  }
  if (
    enabled.value !== settings.enabled ||
    switches.value.some(({ key }) => selected[key] !== settings.features[key])
  ) {
    changes.push(t("sync.settings.options"));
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
    errors.value[action] = cause instanceof Error ? cause.message : t("common.error.operation");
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
      <h1 :id="id + '-title'" ref="title" tabindex="-1">{{ t("sync.settings.title") }}</h1>
    </header>

    <form class="sync-layout" novalidate @submit.prevent="run('save')" @input="resetFeedback">
      <div class="sync-state" :class="{ 'sync-state-enabled': active }">
        <span class="sync-state-icon">
          <component :is="active ? Cloud : CloudOff" :size="22" aria-hidden="true" />
        </span>
        <div class="min-w-0 grow">
          <h2>
            {{
              active
                ? t("sync.settings.enabled")
                : settings?.server
                  ? t("sync.settings.disabled")
                  : t("sync.settings.localOnly")
            }}
          </h2>
          <p v-if="settings?.server" class="sync-active-server">{{ settings.server }}</p>
          <p v-else>{{ t("sync.settings.help") }}</p>
        </div>
        <Button
          v-if="settings?.server"
          variant="danger-subtle"
          :disabled="Boolean(busy)"
          @click="changeDisconnectConfirmation(true)"
          :text="t('sync.disconnect.action')"
        />
      </div>

      <template v-if="settings && features">
        <section class="sync-main" :aria-labelledby="id + '-connection'">
          <h2 :id="id + '-connection'">{{ t("sync.connection.title") }}</h2>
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
            :text="busy === 'check' ? t('sync.connection.testing') : t('sync.connection.test')"
          />
          <Message
            type="success"
            v-if="checkingSucceeded"
            class="sync-feedback sync-feedback-success"
            :text="t('sync.connection.success')"
          />
          <Message type="error" v-if="errors.check" class="sync-feedback sync-feedback-error" :text="errors.check" />
        </section>

        <section class="sync-scope" :aria-labelledby="id + '-scope'">
          <h2 :id="id + '-scope'">{{ t("sync.scope.title") }}</h2>
          <label class="sync-switch-row sync-switch-master">
            <span>{{ t("sync.scope.enable") }}</span>
            <input v-model="enabled" class="settings-switch" type="checkbox" role="switch" :disabled="Boolean(busy)" />
          </label>
          <fieldset
            class="sync-feature-list"
            :disabled="!enabled || Boolean(busy)"
            :aria-label="t('sync.scope.switches')"
          >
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
            {{
              changedFields.length ? t("sync.save.unsaved", { fields: listText(changedFields) }) : t("sync.save.hint")
            }}
          </p>
          <Button
            type="submit"
            variant="primary"
            :disabled="Boolean(busy)"
            :loading="busy === 'save'"
            :icon-size="16"
            :text="busy === 'save' ? t('sync.save.saving') : t('sync.save.all')"
          />
        </footer>
      </template>
      <p v-else class="sync-unavailable">{{ t("sync.settings.unsupported") }}</p>
    </form>

    <ConfirmationDialog
      v-if="confirmDisconnect"
      :title="t('sync.disconnect.title')"
      :message="t('sync.disconnect.description')"
      :confirm-label="t('sync.disconnect.action')"
      :busy="busy === 'disconnect'"
      :error="errors.disconnect ?? ''"
      @cancel="changeDisconnectConfirmation(false)"
      @confirm="run('disconnect')"
    />
  </section>
</template>
