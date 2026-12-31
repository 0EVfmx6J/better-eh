<script setup lang="ts">
import { Download, Upload } from "@lucide/vue";
import { computed, shallowRef, useId, useTemplateRef, watch } from "vue";
import type { BackupInput, ServerBackup } from "@better-eh/core";
import { t } from "../i18n";
import { useBackupStore } from "../stores/backup";
import Button from "./base/Button.vue";
import Message from "./base/Message.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";

const props = defineProps<{
  /**
   * 已保存的配对连接。
   */
  transfer: ServerBackup;
  /**
   * 正在修改连接时禁止启动另一项操作。
   */
  disabled: boolean;
}>();
const id = useId();
const task = useBackupStore();
const panel = useTemplateRef("panel");
watch(
  () => task.running || Boolean(file.value),
  (active) => {
    if (active) {
      panel.value?.scrollIntoView({ block: "nearest" });
    }
  },
  { flush: "post" },
);
const picker = useTemplateRef("picker");
const file = shallowRef<File>();
const mode = shallowRef<BackupInput["mode"]>("merge");
const confirming = shallowRef(false);
const percent = computed(() => {
  const value = task.progress;
  if (!value?.total) {
    return undefined;
  }
  return Math.min(100, Math.floor((value.done / value.total) * 100));
});

function selectFile() {
  file.value = picker.value?.files?.[0];
  mode.value = "merge";
  task.result = undefined;
  if (picker.value) {
    picker.value.value = "";
  }
}

function restore() {
  if (!file.value || props.disabled || task.running) {
    return;
  }
  if (mode.value === "replace" && !confirming.value) {
    confirming.value = true;
    return;
  }
  confirming.value = false;
  void task.start(props.transfer, { file: file.value, mode: mode.value });
  file.value = undefined;
}
</script>

<template>
  <section ref="panel" class="sync-backup" :aria-labelledby="id">
    <div class="backup-heading">
      <div>
        <h2 :id="id">{{ t("sync.backup.title") }}</h2>
        <p>{{ t("sync.backup.scope") }}</p>
      </div>
      <div v-if="!task.running && !file" class="backup-actions">
        <Button
          :icon="Download"
          :icon-size="16"
          :disabled="disabled"
          :text="t('sync.backup.export')"
          @click="task.start(transfer)"
        />
        <Button
          :icon="Upload"
          :icon-size="16"
          :disabled="disabled"
          :text="t('sync.backup.import')"
          @click="picker?.click()"
        />
      </div>
    </div>
    <input ref="picker" hidden type="file" accept=".zip,application/zip" @change="selectFile" />
    <div v-if="file" class="backup-panel">
      <strong class="wrap-anywhere">{{ file.name }}</strong>
      <div class="backup-options">
        <label v-for="item in ['merge', 'replace'] as const" :key="item">
          <input type="radio" :name="id" v-model="mode" :value="item" />
          <span><strong>{{ t(`sync.backup.${item}`) }}</strong><span>{{ t(`sync.backup.${item}Hint`) }}</span></span>
        </label>
      </div>
      <div class="backup-actions justify-end">
        <Button :text="t('common.action.cancel')" @click="file = undefined" />
        <Button
          :variant="mode === 'replace' ? 'danger' : 'primary'"
          :text="t('sync.backup.start')"
          :disabled="disabled"
          @click="restore"
        />
      </div>
    </div>
    <div v-else-if="task.progress" class="backup-panel">
      <div class="flex items-center gap-3">
        <strong class="grow" role="status">{{ t(`sync.backup.${task.progress.phase}`) }}</strong>
        <span v-if="percent !== undefined" class="tabular-nums">{{ percent }}%</span>
        <Button v-if="task.cancellable" appearance="compact" :text="t('common.action.cancel')" @click="task.cancel" />
      </div>
      <progress max="100" :value="percent" :aria-label="t(`sync.backup.${task.progress.phase}`)" />
      <p>{{ t("sync.backup.stay") }}</p>
    </div>
    <Message
      v-else-if="task.result"
      :type="task.result === 'exported' || task.result === 'imported' ? 'success' : 'error'"
      :text="t(`sync.backup.${task.result}`)"
    />
    <ConfirmationDialog
      v-if="confirming"
      :title="t('sync.backup.confirm')"
      :message="t('sync.backup.warning')"
      :confirm-label="t('sync.backup.replace')"
      @confirm="restore"
      @cancel="confirming = false"
    />
  </section>
</template>
