<script setup lang="ts">
import { Bookmark, Check, Tag } from "@lucide/vue";
import { storeToRefs } from "pinia";
import type { useGalleryLibrary } from "../composables/useGalleryLibrary";
import type { useGallerySearch } from "../composables/useGallerySearch";
import { useReadingLibraryStore } from "../stores/reading-library";
import { useTagDirectoryStore } from "../stores/tag-directory";
import { libraryUrl } from "../utils/reading-library-route";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import GalleryActionSheet from "./GalleryActionSheet.vue";
import TagSearchPopover from "./TagSearchPopover.vue";

const props = defineProps<{
  /**
   * 标签快捷搜索的显示状态、动画节点和操作入口。
   */
  gallerySearch: Pick<
    ReturnType<typeof useGallerySearch>,
    "tagSearch" | "tagFlightElement" | "tagInSearch" | "toggleTagInSearch" | "runTagSearch" | "dismissTagSearch"
  >;
  /**
   * 画廊操作面板、删除确认和稍后阅读反馈。
   */
  library: Pick<
    ReturnType<typeof useGalleryLibrary>,
    | "cardActionSheet"
    | "cardActionDialog"
    | "cardRemovalSection"
    | "closeCardActionSheet"
    | "restoreCardActionFocus"
    | "submitCardAction"
    | "removalDialog"
    | "removalFailed"
    | "closeRemoval"
    | "confirmRemoval"
    | "bookmarkFlightElement"
    | "bookmarkNoticeDestination"
    | "libraryNotice"
    | "stopLibraryNotice"
    | "startLibraryNotice"
  >;
  /**
   * 当前站点首页，用于生成稍后阅读链接。
   */
  home: string;
}>();
const emit = defineEmits<{
  /**
   * 将提示中稍后阅读的链接交给应用导航。
   */
  navigate: [event: MouseEvent, href: string];
}>();
const { tagSearch, tagInSearch, toggleTagInSearch, runTagSearch, dismissTagSearch } = props.gallerySearch;
const {
  cardActionSheet,
  cardRemovalSection,
  closeCardActionSheet,
  restoreCardActionFocus,
  submitCardAction,
  removalDialog,
  removalFailed,
  closeRemoval,
  confirmRemoval,
  libraryNotice,
  stopLibraryNotice,
  startLibraryNotice,
} = props.library;
const { libraryError, savingLibrary, bookmarksBusy } = storeToRefs(useReadingLibraryStore());
const tags = useTagDirectoryStore();
</script>

<template>
  <TagSearchPopover
    v-if="tagSearch"
    :key="tagSearch.href"
    :anchor="tagSearch.trigger"
    :label="(tagSearch.tag.key && tags.translate?.(tagSearch.tag.key)) || tagSearch.tag.label"
    :href="tagSearch.href"
    :in-search="tagInSearch"
    @toggle="toggleTagInSearch"
    @search="runTagSearch"
    @dismiss="dismissTagSearch"
  />
  <Transition name="card-action-sheet" @after-leave="restoreCardActionFocus">
    <GalleryActionSheet
      v-if="cardActionSheet"
      :ref="library.cardActionDialog"
      :title="cardActionSheet.gallery.title"
      :busy="bookmarksBusy"
      :removal-section="cardRemovalSection"
      @close="closeCardActionSheet"
      @submit="submitCardAction"
    />
  </Transition>
  <ConfirmationDialog
    v-if="removalDialog"
    v-bind="removalDialog"
    :busy="savingLibrary"
    :error="removalFailed ? libraryError : ''"
    @confirm="confirmRemoval"
    @cancel="closeRemoval"
  />
  <span :ref="gallerySearch.tagFlightElement" class="icon-flight" aria-hidden="true"><Tag :size="17" /></span>
  <span :ref="library.bookmarkFlightElement" class="icon-flight" aria-hidden="true">
    <Bookmark :size="17" />
  </span>
  <Transition name="bookmark-notice">
    <div v-if="libraryNotice" class="bookmark-notice" @focusin="stopLibraryNotice" @focusout="startLibraryNotice">
      <p role="status">
        <Check v-if="!libraryNotice.failed" :size="18" aria-hidden="true" />
        {{ libraryNotice.text }}
      </p>
      <a
        v-if="libraryNotice.saved"
        :ref="library.bookmarkNoticeDestination"
        :href="libraryUrl(home, 'later')"
        @click="emit('navigate', $event, libraryUrl(home, 'later'))"
      >
        去看看
      </a>
    </div>
  </Transition>
</template>
