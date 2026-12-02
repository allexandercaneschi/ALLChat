<script setup>
import Button from 'dashboard/components-next/button/Button.vue';
import { MAX_RECORDING_SECONDS, formatDuration } from './attachments';

// ALLChat: shown instead of the text box while a voice message is being recorded.
defineProps({
  seconds: { type: Number, default: 0 },
});

const emit = defineEmits(['stop', 'cancel']);
</script>

<template>
  <div
    class="flex items-center gap-2 px-3 py-2 border rounded-lg border-n-ruby-7 bg-n-ruby-3"
    role="status"
    data-testid="recorder-bar"
  >
    <span class="rounded-full size-2.5 bg-n-ruby-9 animate-pulse" />
    <span class="text-sm tabular-nums text-n-slate-12">
      {{ formatDuration(seconds) }}
    </span>
    <span class="text-xs text-n-slate-11">
      {{
        $t('INTERNAL_CHAT.ATTACHMENTS.RECORDING', {
          max: formatDuration(MAX_RECORDING_SECONDS),
        })
      }}
    </span>
    <Button
      ghost
      slate
      xs
      class="ms-auto"
      icon="i-lucide-trash-2"
      :aria-label="$t('INTERNAL_CHAT.ATTACHMENTS.CANCEL_RECORDING')"
      @click="emit('cancel')"
    />
    <Button
      solid
      blue
      xs
      icon="i-lucide-check"
      :label="$t('INTERNAL_CHAT.ATTACHMENTS.STOP_RECORDING')"
      @click="emit('stop')"
    />
  </div>
</template>
