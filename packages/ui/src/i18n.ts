import { useLocalStorage, usePreferredLanguages } from "@vueuse/core";
import { computed, watch, type App } from "vue";
import { createI18n } from "vue-i18n";
import { defaultMessages, setMessageTranslator, siteLabels } from "@better-eh/core/messages";
import en from "./locales/en.json";
import ja from "./locales/ja.json";
import ko from "./locales/ko.json";
import zh from "./locales/zh-CN.json";

/**
 * 语言选择器始终用各语言自己的名称显示选项。
 */
export const languages = { "zh-CN": "简体中文", en: "English", ja: "日本語", ko: "한국어" } as const;

type Language = keyof typeof languages;
const messages = { "zh-CN": { ...zh, ...siteLabels, ...defaultMessages }, en, ja, ko } satisfies Record<
  Language,
  typeof en
>;
type MessageKey = keyof typeof en;

const savedLanguage = useLocalStorage("better-eh-language", "auto", { writeDefaults: false });
const browserLanguages = usePreferredLanguages();

/**
 * 本站的语言偏好。浏览器和原站入口与增强界面共用同一份设置。
 */
export const language = computed({
  get: () => (Object.hasOwn(languages, savedLanguage.value) ? savedLanguage.value : "auto"),
  set: (value: string) => (savedLanguage.value = value),
});

/**
 * 按偏好顺序匹配浏览器语言，中文地区变体共用简体中文。
 */
export const locale = computed<Language>(() => {
  if (language.value !== "auto") {
    return language.value as Language;
  }
  const preferred = browserLanguages.value;
  for (const requested of preferred?.length ? preferred : [globalThis.navigator?.language ?? "en"]) {
    const code = requested.toLowerCase().split(/[-_]/)[0];
    if (code === "zh") {
      return "zh-CN";
    }
    if (code === "ja" || code === "ko" || code === "en") {
      return code;
    }
  }
  return "en";
});

function createTranslations() {
  return createI18n({
    legacy: false,
    globalInjection: false,
    flatJson: true,
    locale: locale.value,
    fallbackLocale: "en",
    messages,
  });
}

let translations: ReturnType<typeof createTranslations> | undefined;

function currentI18n() {
  return (translations ??= createTranslations());
}

// 原站拉环和首屏解析在 Vue 挂载前就需要译文。
setMessageTranslator(t);
watch(
  locale,
  (value) => {
    if (translations) {
      translations.global.locale.value = value;
    }
  },
  { flush: "sync" },
);

/**
 * 复用首屏的翻译实例。切回原站后再次挂载时，创建新的实例。
 *
 * @param app 当前挂载的 Vue 应用。
 * @return 无返回值。
 */
export function installI18n(app: App): void {
  const i18n = currentI18n();
  app.use(i18n);
  app.onUnmount(() => {
    if (translations === i18n) {
      translations = undefined;
    }
  });
}

const numberFormat = computed(() => new Intl.NumberFormat(locale.value));

/**
 * 只格式化展示数量，传给 Vue I18n 的复数规则仍使用原始数值。
 *
 * @param key 界面词条标识。
 * @param values 插值参数。
 * @return 当前语言的提示或操作文案。
 */
export function t(key: MessageKey, values?: Record<string, unknown>): string {
  const composer = currentI18n().global;
  const count = values?.count;
  if (typeof count === "number") {
    return composer.t(key, { ...values, count: numberFormat.value.format(count) }, count);
  }
  return values ? composer.t(key, values) : composer.t(key);
}

const dateFormat = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: "medium", timeStyle: "short" }));
const listFormat = computed(() => new Intl.ListFormat(locale.value, { style: "short", type: "unit" }));

/**
 * 用当前语言显示设备本地时间。
 *
 * @param time 时间戳，单位为毫秒。
 * @return 本地日期和时间。
 */
export function formatDate(time: number) {
  return dateFormat.value.format(time);
}

/**
 * 按当前语言的习惯连接并列项。
 *
 * @param items 各项的显示文字。
 * @return 本地化列表。
 */
export function listText(items: string[]) {
  return listFormat.value.format(items);
}

const siteKeys = new Map<string, MessageKey>(
  Object.entries(siteLabels).map(([key, label]) => [label, key as keyof typeof siteLabels]),
);

/**
 * 本地化站点适配器提供的固定导航和列表标题，保留站点返回的其他文字。
 *
 * @param label 适配器提供的标题或标签。
 * @return 当前语言的显示文字。
 */
export function siteText(label: string) {
  const key = siteKeys.get(label);
  return key ? t(key) : label;
}
