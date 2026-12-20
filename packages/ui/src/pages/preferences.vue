<script setup lang="ts">
import { BookOpen, Languages, Keyboard, Search, Images, Play } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, inject, shallowRef } from "vue";
import Button from "../components/base/Button.vue";
import Select from "../components/base/Select.vue";
import ReaderMode from "../components/ReaderMode.vue";
import SettingRow from "../components/SettingRow.vue";
import { usePageContent } from "../composables/usePageContent";
import { t, languages } from "../i18n";
import { useMessageStore } from "../stores/message";
import { defaultKeys, shortcutKey, usePreferencesStore } from "../stores/preferences";
import { useSearchOptionsStore } from "../stores/search-options";
import { licenseKey } from "../utils/licenseKey";

const { props } = usePageContent();
const readLicenses = inject(licenseKey, undefined);
const showLicenses = shallowRef(false);
const licenses = computed(() => showLicenses.value && readLicenses?.());
const { language, options, keys, readerKeys, desktopReaderFit, narrowReaderFit, desktopNavigation } =
  storeToRefs(usePreferencesStore());
const search = useSearchOptionsStore();
const messages = useMessageStore();
const advanced = computed(() => Boolean(props.gallerySearch.filters));
const actions = computed(() => ({
  previous: options.value.vertical ? t("reader.navigation.up") : t("reader.navigation.left"),
  next: options.value.vertical ? t("reader.navigation.down") : t("reader.navigation.right"),
  jump: t("reader.navigation.jump"),
  retry: t("reader.navigation.reload"),
  fullscreen: t("reader.display.toggleFullscreen"),
  play: t("reader.playback.toggle"),
}));
const navigation = computed(
  () =>
    [
      ["thumbnails", t("settings.images.showThumbnails")],
      ["cacheStatus", t("settings.images.showCache")],
      ["returnToPage", t("settings.images.returnToPage")],
    ] as const,
);
const fitOptions = computed(() => [
  { key: "screen", label: t("reader.display.fitScreen") },
  { key: "width", label: t("reader.display.fitWidth") },
]);
function assignKey(action: keyof typeof defaultKeys, event: KeyboardEvent) {
  const key = shortcutKey(event);
  if (!key || key === "Tab" || key === "Escape") {
    return;
  }
  event.preventDefault();
  if (!/^[a-z0-9 ]$|^Arrow(Left|Right|Up|Down)$|^(PageUp|PageDown|Home|End)$/.test(key)) {
    messages.error(t("settings.shortcuts.allowed"));
    return;
  }
  if (
    [keys.value, readerKeys.value].some((bindings) =>
      Object.entries(bindings).some(([name, value]) => name !== action && value === key),
    )
  ) {
    messages.error(t("settings.shortcuts.taken"));
    return;
  }
  keys.value[action] = key;
}
function displayKey(key: string) {
  const labels: Record<string, string> = {
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowDown: "↓",
    ArrowUp: "↑",
    " ": t("settings.shortcuts.space"),
  };
  return labels[key] ?? key.toUpperCase();
}
</script>

<template>
  <section class="settings-page preferences" aria-labelledby="pref-title">
    <header class="settings-heading">
      <h1 id="pref-title">{{ t("settings.general.title") }}</h1>
      <p>{{ t("settings.general.description") }}</p>
    </header>
    <label class="interface-language">
      <Languages :size="19" aria-hidden="true" />{{ t("settings.language.label") }}
      <Select v-model="language">
        <option value="auto">{{ t("settings.language.auto") }}</option>
        <option v-for="(name, code) in languages" :value="code" :key="code" :lang="code">{{ name }}</option>
      </Select>
    </label>
    <div class="preferences-layout">
      <div>
        <section>
          <h2><BookOpen :size="19" aria-hidden="true" />{{ t("reader.mode.title") }}</h2>
          <ReaderMode />
          <label
            >{{ t("settings.navigation.direction")
            }}<Select v-model="options.vertical">
              <option :value="false">{{ t("settings.navigation.horizontal") }}</option>
              <option :value="true">{{ t("settings.navigation.vertical") }}</option>
            </Select></label
          >
          <label v-if="!options.vertical"
            >{{ t("settings.navigation.nextSide")
            }}<Select v-model="options.rtl">
              <option :value="false">{{ t("settings.navigation.right") }}</option>
              <option :value="true">{{ t("settings.navigation.left") }}</option>
            </Select></label
          >
          <p class="shortcut-help">
            {{
              options.vertical
                ? t("settings.navigation.tapVertical")
                : options.rtl
                  ? t("settings.navigation.tapRtl")
                  : t("settings.navigation.tapLtr")
            }}{{ t("settings.navigation.tapCenter") }}
          </p>
          <label
            >{{ t("settings.display.wideFit")
            }}<Select v-model="desktopReaderFit">
              <option v-for="fit in fitOptions" :key="fit.key" :value="fit.key">{{ fit.label }}</option>
            </Select></label
          >
          <label
            >{{ t("settings.display.narrowFit")
            }}<Select v-model="narrowReaderFit">
              <option v-for="fit in fitOptions" :key="fit.key" :value="fit.key">{{ fit.label }}</option>
            </Select></label
          >
          <label
            >{{ t("settings.display.doubleTap")
            }}<Select v-model="options.zoom">
              <option v-for="n in [1.5, 2, 2.5, 3]" :key="n" :value="n">
                {{ t("settings.display.zoomValue", { n }) }}
              </option>
            </Select></label
          >
          <SettingRow
            v-if="desktopNavigation"
            :label="t('settings.navigation.separateCover')"
            v-model="options.cover"
          />
        </section>
        <section>
          <h2><Play :size="19" aria-hidden="true" />{{ t("reader.playback.start") }}</h2>
          <label
            >{{ t("settings.playback.turnInterval")
            }}<Select v-model="options.interval">
              <option v-for="n in [1, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60]" :key="n" :value="n">
                {{ t("settings.playback.seconds", { n }) }}
              </option>
            </Select></label
          >
          <label
            >{{ t("settings.playback.scrollSpeed")
            }}<Select v-model="options.speed">
              <option v-for="n in [15, 25, 40, 60, 90, 120]" :key="n" :value="n">
                {{ t("settings.playback.pixelsSecond", { n }) }}
              </option>
            </Select></label
          >
          <SettingRow :label="t('settings.playback.stayAwake')" v-model="options.wake" />
        </section>
        <section>
          <h2><Images :size="19" aria-hidden="true" />{{ t("settings.images.title") }}</h2>
          <SettingRow v-for="[key, title] in navigation" :key="key" :label="title" v-model="options[key]" />
          <SettingRow v-if="advanced" :label="t('settings.images.retrySource')" v-model="options.retry" />
        </section>
      </div>
      <div>
        <section>
          <h2><Search :size="19" aria-hidden="true" />{{ t("settings.browsing.title") }}</h2>
          <SettingRow :label="t('settings.browsing.preferTags')" v-model="options.learn" />
          <div v-if="search.picks.length" class="setting-row muted">
            {{ t("settings.browsing.picksCount", { count: search.picks.length })
            }}<Button appearance="compact" :text="t('settings.browsing.forgetPicks')" @click="search.picks = []" />
          </div>
          <SettingRow
            v-if="advanced"
            :label="t('settings.browsing.rememberFilters')"
            v-model="options.rememberFilters"
          />
          <SettingRow v-if="advanced" :label="t('settings.browsing.markNew')" v-model="options.watched" />
          <SettingRow :label="t('settings.browsing.markFinished')" v-model="options.finished" />
        </section>
        <section>
          <h2><Keyboard :size="19" aria-hidden="true" />{{ t("settings.shortcuts.title") }}</h2>
          <SettingRow :label="t('settings.shortcuts.enable')" v-model="options.shortcuts" />
          <template v-if="options.shortcuts">
            <p class="shortcut-help">{{ t("settings.shortcuts.help") }}</p>
            <label v-for="(name, action) in actions" :key="action"
              >{{ name }}
              <input
                class="keycap form-field"
                readonly
                :value="displayKey(readerKeys[action])"
                @keydown="assignKey(action, $event)"
              />
            </label>
            <Button
              class="mt-[12px]"
              :text="t('settings.shortcuts.reset')"
              appearance="compact"
              @click="keys = { ...defaultKeys }"
            />
          </template>
        </section>
      </div>
    </div>
    <details
      v-if="readLicenses"
      class="mt-4 text-[15px]"
      @toggle="showLicenses = ($event.target as HTMLDetailsElement).open"
    >
      <summary class="cursor-pointer py-3 font-semibold">{{ t("settings.licenses.title") }}</summary>
      <div v-if="licenses" class="grid min-w-0 gap-2">
        <pre lang="en" class="m-0 font-sans text-[14px] wrap-anywhere whitespace-pre-wrap text-muted">{{
          licenses.notice
        }}</pre>
        <details
          v-for="(label, key) in {
            thirdParty: t('settings.licenses.thirdParty'),
            agpl: 'AGPL-3.0-only',
            mitnc: 'MITNC-1.0',
          }"
          :key="key"
          class="rounded-ui border border-line bg-surface px-4"
        >
          <summary class="cursor-pointer py-3 font-medium">{{ label }}</summary>
          <pre
            tabindex="0"
            :aria-label="label"
            class="m-0 mb-4 max-h-[50dvh] overflow-auto overscroll-contain font-mono text-[14px] wrap-anywhere whitespace-pre-wrap select-text"
            >{{ licenses[key] }}</pre>
        </details>
      </div>
    </details>
  </section>
</template>
