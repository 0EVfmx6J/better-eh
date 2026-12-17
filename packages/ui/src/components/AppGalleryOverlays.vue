<script setup lang="ts">
import { Bookmark, Tag } from "@lucide/vue";
import { storeToRefs } from "pinia";
import type { useGalleryLibrary } from "../composables/useGalleryLibrary";
import type { useGallerySearch } from "../composables/useGallerySearch";
import { useMessageStore } from "../stores/message";
import { useReadingLibraryStore } from "../stores/reading-library";
import { useTagDirectoryStore } from "../stores/tag-directory";
import Message from "./base/Message.vue";
import ConfirmationDialog from "./ConfirmationDialog.vue";
import GalleryActionSheet from "./GalleryActionSheet.vue";
import TagSearchPopover from "./TagSearchPopover.vue";

const props = defineProps<{
  /**
   * 标签快捷搜索的显示状态、动画节点和操作入口。
   */
  gallerySearch: Pick<
    ReturnType<typeof useGallerySearch>,
    | "optional"
    | "tagsHref"
    | "loadTagGroup"
    | "tagSearch"
    | "tagFlightElement"
    | "tagInSearch"
    | "toggleTagInSearch"
    | "runTagSearch"
    | "dismissTagSearch"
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
    | "removalError"
    | "closeRemoval"
    | "confirmRemoval"
    | "bookmarkFlightElement"
    | "bookmarkNoticeDestination"
  >;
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
  removalError,
  closeRemoval,
  confirmRemoval,
} = props.library;
const { savingLibrary, bookmarksBusy } = storeToRefs(useReadingLibraryStore());
const tags = useTagDirectoryStore();
const messages = useMessageStore();
const { current } = storeToRefs(messages);
</script>

<template>
  <TagSearchPopover
    v-if="tagSearch"
    :key="tagSearch.href"
    :anchor="tagSearch.trigger"
    :label="(tagSearch.tag.key && tags.translate?.(tagSearch.tag.key)) || tagSearch.tag.label"
    :href="tagSearch.href"
    :term="tagSearch.term"
    :optional="gallerySearch.optional"
    :tag-key="tagSearch.tag.key"
    :tags-href="gallerySearch.tagsHref"
    :load-tag-group="gallerySearch.loadTagGroup"
    :in-search="tagInSearch"
    @toggle="toggleTagInSearch"
    @search="runTagSearch"
    @dismiss="dismissTagSearch"
  />
  <Transition name="card-action-sheet" @after-leave="restoreCardActionFocus">
    <GalleryActionSheet
      v-if="cardActionSheet"
      :ref="library.cardActionDialog"
      :gallery="cardActionSheet.gallery"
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
    :error="removalError"
    @confirm="confirmRemoval"
    @cancel="closeRemoval"
  />
  <span :ref="gallerySearch.tagFlightElement" class="icon-flight" aria-hidden="true"><Tag :size="17" /></span>
  <span :ref="library.bookmarkFlightElement" class="icon-flight" aria-hidden="true">
    <Bookmark :size="17" />
  </span>
  <Transition name="message-toast">
    <Message
      v-if="current"
      variant="toast"
      :type="current.type"
      :text="current.text"
      @focusin="messages.pause()"
      @focusout="messages.resume()"
    >
      <template v-if="current.action" #action>
        <a
          :ref="library.bookmarkNoticeDestination"
          :href="current.action.href"
          @click="emit('navigate', $event, current.action.href)"
        >
          {{ current.action.label }}
        </a>
      </template>
    </Message>
  </Transition>
</template>
