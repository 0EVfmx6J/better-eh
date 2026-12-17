import { computed, shallowReactive, watch, type Ref } from "vue";
import type { ReadingGallery } from "@better-eh/core";

/**
 * 按地址合并推荐和普通列表，在目录与阅读库中复用多选逻辑。
 *
 * @param props 列表项与可选的推荐分组。
 * @param selecting 当前是否处于多选模式。
 * @return 去重结果、已选项以及选择和移除操作。
 */
export function useGallerySelection<Item extends ReadingGallery>(
  props: {
    /**
     * 当前目录或阅读库条目。
     */
    items: readonly Item[];
    /**
     * 推荐画廊同样参与全选。
     */
    featured?: {
      /**
       * 与主列表按地址去重的条目。
       */
      items: readonly Item[];
    };
  },
  selecting: Readonly<Ref<boolean>>,
) {
  const selectedHrefs = shallowReactive(new Set<string>());
  const allItems = computed(() => {
    if (!props.featured) {
      return props.items;
    }
    const unique = new Map(props.featured.items.map((item) => [item.href, item]));
    for (const item of props.items) {
      unique.set(item.href, item);
    }
    return [...unique.values()];
  });
  const selectedItems = computed(() =>
    selectedHrefs.size ? allItems.value.filter((item) => selectedHrefs.has(item.href)) : [],
  );
  const allSelected = computed(() => allItems.value.length > 0 && selectedItems.value.length === allItems.value.length);

  watch(selecting, (active) => {
    if (!active) {
      selectedHrefs.clear();
    }
  });

  function changeSelection(href: string, event: Event): void {
    if (!(event.target instanceof HTMLInputElement)) {
      return;
    }
    if (event.target.checked) {
      selectedHrefs.add(href);
    } else {
      selectedHrefs.delete(href);
    }
  }

  function deselect(hrefs: readonly string[]): void {
    for (const href of hrefs) {
      selectedHrefs.delete(href);
    }
  }

  function toggleAll(): void {
    const clear = allSelected.value;
    selectedHrefs.clear();
    if (clear) {
      return;
    }
    for (const item of allItems.value) {
      selectedHrefs.add(item.href);
    }
  }
  return { allItems, selectedItems, selectedHrefs, allSelected, changeSelection, toggleAll, deselect };
}
