import { defaultMessages, siteLabels } from "@better-eh/core/messages";
import en from "./en.json" with { type: "json" };
import ja from "./ja.json" with { type: "json" };
import ko from "./ko.json" with { type: "json" };
import ru from "./ru.json" with { type: "json" };
import zh from "./zh-CN.json" with { type: "json" };
import tw from "./zh-TW.json" with { type: "json" };

/**
 * 开发预览和正式构建共用同一份完整词表。
 */
export const messages = {
  "zh-CN": { ...zh, ...siteLabels, ...defaultMessages },
  "zh-TW": tw,
  en,
  ja,
  ko,
  ru,
} satisfies Record<string, typeof en>;
