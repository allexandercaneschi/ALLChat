<script setup>
import { computed, onMounted, ref } from 'vue';
import { useIntersectionObserver } from '@vueuse/core';
import Button from 'dashboard/components-next/button/Button.vue';
import {
  ATTACHMENT_CATEGORIES,
  canPreview,
  formatFileSize,
} from './attachments';
import { useAttachmentFile } from './useAttachmentFile';

// ALLChat: a file of an internal message. Images and voice messages are loaded when they come into view
// and shown as a preview / player; other files are a card with a download button. An auditor never
// loads anything by itself: each file is opened on request, because every open is logged.
const props = defineProps({
  message: { type: Object, required: true },
  attachment: { type: Object, required: true },
  audit: { type: Boolean, default: false },
});

const root = ref(null);
const { url, isLoading, hasError, load, download } = useAttachmentFile({
  message: props.message,
  attachment: props.attachment,
  audit: props.audit,
});

// Big images and audio are a card with a download, not a preview.
const isMedia = computed(() => canPreview(props.attachment));
const isImage = computed(
  () =>
    isMedia.value && props.attachment.category === ATTACHMENT_CATEGORIES.IMAGE
);
const isAudio = computed(
  () =>
    isMedia.value && props.attachment.category === ATTACHMENT_CATEGORIES.AUDIO
);
const showsPreview = computed(() => isMedia.value && !!url.value);
const icon = computed(() => {
  if (isImage.value) return 'i-lucide-image';
  if (isAudio.value) return 'i-lucide-mic';
  return 'i-lucide-file';
});

const autoLoad = computed(() => !props.audit && isMedia.value);
const { isSupported, stop } = useIntersectionObserver(root, ([entry]) => {
  if (!autoLoad.value || !entry?.isIntersecting) return;
  stop();
  load();
});
// Without IntersectionObserver the file loads right away.
onMounted(() => {
  if (autoLoad.value && !isSupported.value) load();
});

const open = async () => {
  const href = await load();
  if (href) window.open(href, '_blank', 'noopener');
};

// A card of an image or audio in audit mode loads the preview; any other file is downloaded.
const onAction = () => (isMedia.value ? load() : download());
</script>

<template>
  <div ref="root" class="flex flex-col gap-1 min-w-0" data-testid="attachment">
    <button
      v-if="showsPreview && isImage"
      type="button"
      class="overflow-hidden rounded-lg"
      :title="attachment.filename"
      @click="open"
    >
      <img
        :src="url"
        :alt="attachment.filename"
        class="object-cover max-w-full rounded-lg max-h-56"
      />
    </button>
    <audio
      v-else-if="showsPreview && isAudio"
      :src="url"
      controls
      preload="metadata"
      class="w-56 max-w-full h-10"
    />
    <div
      v-else
      class="flex items-center gap-2 px-2 py-1.5 border rounded-lg border-n-weak bg-n-alpha-1 text-n-slate-12"
    >
      <span class="shrink-0 size-4" :class="icon" />
      <span class="flex flex-col min-w-0">
        <span class="text-xs font-medium truncate" :title="attachment.filename">
          {{ attachment.filename }}
        </span>
        <span class="text-xs text-n-slate-11">
          {{ formatFileSize(attachment.byte_size) }}
        </span>
      </span>
      <Button
        ghost
        slate
        xs
        class="ms-auto"
        :icon="isMedia ? 'i-lucide-eye' : 'i-lucide-download'"
        :is-loading="isLoading"
        :aria-label="
          isMedia
            ? $t('INTERNAL_CHAT.ATTACHMENTS.VIEW')
            : $t('INTERNAL_CHAT.ATTACHMENTS.DOWNLOAD')
        "
        @click="onAction"
      />
    </div>
    <p v-if="hasError" class="text-xs text-n-ruby-11" role="alert">
      {{ $t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.LOAD') }}
    </p>
  </div>
</template>
