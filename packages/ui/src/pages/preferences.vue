<script setup lang="ts">
import { BookOpen, Keyboard, Search, Images, Play } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed } from "vue";
import Button from "../components/base/Button.vue";
import Select from "../components/base/Select.vue";
import ReaderMode from "../components/ReaderMode.vue";
import { usePageContent } from "../composables/usePageContent";
import { useMessageStore } from "../stores/message";
import { defaultKeys, usePreferencesStore } from "../stores/preferences";
import { useSearchOptionsStore } from "../stores/search-options";

const { props } = usePageContent();
const { options, keys, readerKeys, desktopReaderFit, narrowReaderFit, desktopNavigation } =
  storeToRefs(usePreferencesStore());
const search = useSearchOptionsStore();
const messages = useMessageStore();
const advanced = computed(() => Boolean(props.gallerySearch.filters));
const actions = computed(() => ({
  previous: options.value.vertical ? "向上翻页" : "向左翻页",
  next: options.value.vertical ? "向下翻页" : "向右翻页",
  jump: "跳到指定页",
  retry: "重新加载当前页",
  fullscreen: "切换全屏",
  play: "自动阅读或暂停",
}));
const navigation = [
  ["thumbnails", "打开阅读菜单时展开缩略图"],
  ["cacheStatus", "阅读导航显示缓存状态"],
  ["returnToPage", "返回详情时定位到当前页"],
] as const;
const fitOptions = [
  { key: "screen", label: "适应屏幕" },
  { key: "width", label: "适应宽度" },
];
function assignKey(action: keyof typeof defaultKeys, event: KeyboardEvent) {
  if (
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.shiftKey ||
    event.isComposing ||
    ["Tab", "Escape"].includes(event.key)
  ) {
    return;
  }
  event.preventDefault();
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!/^[a-z0-9 ]$|^Arrow(Left|Right|Up|Down)$|^(PageUp|PageDown|Home|End)$/.test(key)) {
    messages.error("请使用字母、数字、方向键、翻页键或空格。");
    return;
  }
  if (
    [keys.value, readerKeys.value].some((bindings) =>
      Object.entries(bindings).some(([name, value]) => name !== action && value === key),
    )
  ) {
    messages.error("该按键已绑定其他操作。");
    return;
  }
  keys.value[action] = key;
}
function displayKey(key: string) {
  const labels: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowDown: "↓", ArrowUp: "↑", " ": "空格" };
  return labels[key] ?? key.toUpperCase();
}
</script>

<template>
  <section class="settings-page preferences" aria-labelledby="pref-title">
    <header class="settings-heading">
      <h1 id="pref-title">Better EH 设置</h1>
      <p>当前站点的设置自动保存到本机</p>
    </header>
    <div class="preferences-layout">
      <div>
        <section>
          <h2><BookOpen :size="19" aria-hidden="true" />阅读模式</h2>
          <ReaderMode />
          <label
            >翻页方式<Select v-model="options.vertical">
              <option :value="false">左右翻页</option>
              <option :value="true">上下翻页</option>
            </Select></label
          >
          <label v-if="!options.vertical"
            >下一页位置<Select v-model="options.rtl">
              <option :value="false">右侧</option>
              <option :value="true">左侧</option>
            </Select></label
          >
          <p class="shortcut-help">
            {{
              options.vertical
                ? "上方上一页，下方下一页。"
                : options.rtl
                  ? "左侧下一页，右侧上一页。"
                  : "左侧上一页，右侧下一页。"
            }}点中间开关菜单。
          </p>
          <label
            >宽屏图片尺寸<Select v-model="desktopReaderFit">
              <option v-for="fit in fitOptions" :key="fit.key" :value="fit.key">{{ fit.label }}</option>
            </Select></label
          >
          <label
            >窄屏图片尺寸<Select v-model="narrowReaderFit">
              <option v-for="fit in fitOptions" :key="fit.key" :value="fit.key">{{ fit.label }}</option>
            </Select></label
          >
          <label
            >双击放大<Select v-model="options.zoom">
              <option v-for="n in [1.5, 2, 2.5, 3]" :key="n" :value="n">{{ n }} 倍</option>
            </Select></label
          >
          <label v-if="desktopNavigation"
            >双页模式单独显示封面<input type="checkbox" class="settings-switch" role="switch" v-model="options.cover"
          /></label>
        </section>
        <section>
          <h2><Play :size="19" aria-hidden="true" />自动阅读</h2>
          <label
            >自动翻页间隔<Select v-model="options.interval">
              <option v-for="n in [1, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60]" :key="n" :value="n">{{ n }} 秒</option>
            </Select></label
          >
          <label
            >自动滚动速度<Select v-model="options.speed">
              <option v-for="n in [15, 25, 40, 60, 90, 120]" :key="n" :value="n">{{ n }} 像素/秒</option>
            </Select></label
          >
          <label
            >阅读时保持屏幕常亮<input type="checkbox" class="settings-switch" role="switch" v-model="options.wake"
          /></label>
        </section>
        <section>
          <h2><Images :size="19" aria-hidden="true" />阅读导航与图片</h2>
          <label v-for="[key, title] in navigation" :key="key"
            >{{ title }}<input type="checkbox" class="settings-switch" role="switch" v-model="options[key]"
          /></label>
          <label v-if="advanced"
            >当前页加载失败时自动换源一次<input
              type="checkbox"
              class="settings-switch"
              role="switch"
              v-model="options.retry"
          /></label>
        </section>
      </div>
      <div>
        <section>
          <h2><Search :size="19" aria-hidden="true" />搜索与浏览</h2>
          <label
            >优先显示常选的标签<input type="checkbox" class="settings-switch" role="switch" v-model="options.learn"
          /></label>
          <div v-if="search.picks.length" class="setting-row muted">
            已记住 {{ search.picks.length }} 个选词偏好<Button
              appearance="compact"
              text="清除偏好"
              @click="search.picks = []"
            />
          </div>
          <label v-if="advanced"
            >记住高级搜索筛选<input
              type="checkbox"
              class="settings-switch"
              role="switch"
              v-model="options.rememberFilters"
          /></label>
          <label v-if="advanced"
            >标记关注页新增画廊<input type="checkbox" class="settings-switch" role="switch" v-model="options.watched"
          /></label>
          <label
            >标记已读完的画廊<input type="checkbox" class="settings-switch" role="switch" v-model="options.finished"
          /></label>
        </section>
        <section>
          <h2><Keyboard :size="19" aria-hidden="true" />快捷键</h2>
          <label
            >启用阅读快捷键<input class="settings-switch" type="checkbox" role="switch" v-model="options.shortcuts"
          /></label>
          <template v-if="options.shortcuts">
            <p class="shortcut-help">点击按键后按下新键。输入文字时暂停快捷键。</p>
            <label v-for="(name, action) in actions" :key="action"
              >{{ name }}
              <input
                class="keycap form-field"
                readonly
                :value="displayKey(readerKeys[action])"
                @keydown="assignKey(action, $event)"
              />
            </label>
            <Button class="mt-[12px]" text="恢复默认快捷键" appearance="compact" @click="keys = { ...defaultKeys }" />
          </template>
        </section>
      </div>
    </div>
  </section>
</template>
