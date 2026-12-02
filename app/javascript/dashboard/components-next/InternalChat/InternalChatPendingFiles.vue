<script setup>
import { computed, onBeforeUnmount, watch } from 'vue';
import Button from 'dashboard/components-next/button/Button.vue';
import {
  ATTACHMENT_CATEGORIES,
  categoryOfType,
  formatFileSize,
} from './attachments';

// ALLChat: files waiting in the composer to be sent, with the voice messages ready to listen to and the
// progress of the upload while sending.
const props = defineProps({
  files: { type: Array, required: true },
  // 0-100 while the message is being sent, null otherwise.
  progress: { type: Number, default: null },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(['remove']);

// Object URLs of the audio files, created once per file and released when it leaves the list.
const previews = new Map();
const canPreview = typeof URL.createObjectURL === 'function';

const isAudio = file =>
  categoryOfType(file.type) === ATTACHMENT_CATEGORIES.AUDIO;

watch(
  () => props.files,
  files => {
    if (!canPreview) return;
    files.filter(isAudio).forEach(file => {
      if (!previews.has(file)) previews.set(file, URL.createObjectURL(file));
    });
    [...previews.keys()]
      .filter(file => !files.includes(file))
      .forEach(file => {
        URL.revokeObjectURL(previews.get(file));
        previews.delete(file);
      });
  },
  { immediate: true, deep: false }
);

onBeforeUnmount(() => {
  previews.forEach(url => URL.revokeObjectURL(url));
  previews.clear();
});

const items = computed(() =>
  props.files.map(file => ({
    file,
    audio: isAudio(file),
    previewUrl: previews.get(file),
  }))
);
</script>

<template>
  <ul class="flex flex-col gap-1.5" data-testid="pending-files">
    <li
      v-for="item in items"
      :key="`${item.file.name}-${item.file.size}-${item.file.lastModified}`"
      class="flex items-center gap-2 px-2 py-1.5 border rounded-lg border-n-weak bg-n-alpha-1"
    >
      <span
        class="shrink-0 size-4 text-n-slate-11"
        :class="item.audio ? 'i-lucide-mic' : 'i-lucide-paperclip'"
      />
      <audio
        v-if="item.audio && item.previewUrl"
        :src="item.previewUrl"
        controls
        preload="metadata"
        class="flex-1 min-w-0 h-8"
      />
      <span v-else class="flex-1 min-w-0 text-xs truncate text-n-slate-12">
        {{ item.file.name }}
      </span>
      <span class="text-xs shrink-0 text-n-slate-11">
        {{ formatFileSize(item.file.size) }}
      </span>
      <Button
        ghost
        slate
        xs
        icon="i-lucide-x"
        :disabled="disabled"
        :aria-label="$t('INTERNAL_CHAT.ATTACHMENTS.REMOVE')"
        @click="emit('remove', item.file)"
      />
    </li>
    <li v-if="progress !== null" class="flex flex-col gap-1">
      <div
        class="h-1.5 overflow-hidden rounded-full bg-n-alpha-2"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-valuenow="progress"
      >
        <div
          class="h-full transition-all rounded-full bg-n-brand"
          :style="{ width: `${progress}%` }"
        />
      </div>
      <span class="text-xs text-n-slate-11">
        {{ $t('INTERNAL_CHAT.ATTACHMENTS.UPLOADING', { percent: progress }) }}
      </span>
    </li>
  </ul>
</template>
