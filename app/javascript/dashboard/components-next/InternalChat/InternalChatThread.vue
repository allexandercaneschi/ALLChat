<script setup>
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useDebounceFn } from '@vueuse/core';
import { useAlert } from 'dashboard/composables';
import { useMapGetter } from 'dashboard/composables/store';
import { useKbd } from 'dashboard/composables/utils/useKbd';
import {
  CHANNEL_KINDS,
  useInternalChatStore,
} from 'dashboard/stores/internalChat';
import Button from 'dashboard/components-next/button/Button.vue';
import InternalChatMessageBubble from './InternalChatMessageBubble.vue';
import InternalChatPendingFiles from './InternalChatPendingFiles.vue';
import InternalChatRecorderBar from './InternalChatRecorderBar.vue';
import { MAX_FILE_SIZE_LABEL, MAX_FILES, sortFiles } from './attachments';
import { isRecordingSupported, useVoiceRecorder } from './useVoiceRecorder';
import { getChannelTitle } from './helpers';

const SEARCH_DEBOUNCE_MS = 300;
const MIN_SEARCH_LENGTH = 2;
const CLOCK_TICK_MS = 1000;
const MIN_COMPOSER_ROWS = 2;
const MAX_COMPOSER_ROWS = 8;

const { t } = useI18n();
const store = useInternalChatStore();
const currentUser = useMapGetter('getCurrentUser');
const agents = useMapGetter('agents/getAgents');
const sendShortcut = useKbd(['$mod', '+', 'enter']);

const draft = ref('');
const isUrgent = ref(false);
const isSending = ref(false);
const messagesContainer = ref(null);
const mentions = ref([]);
const showMentions = ref(false);
const now = ref(Date.now());
// The box grows with the lines being written.
const composerRows = computed(() =>
  Math.min(
    MAX_COMPOSER_ROWS,
    Math.max(MIN_COMPOSER_ROWS, draft.value.split('\n').length)
  )
);

// Files waiting to be sent (chosen, pasted, dropped or recorded) and the progress of the upload.
const pendingFiles = ref([]);
const uploadProgress = ref(null);
const fileInput = ref(null);
// Counts dragenter/dragleave pairs, because they also fire for every child element.
const dragDepth = ref(0);

const isSearching = ref(false);
const query = ref('');
const results = ref([]);
const hasSearched = ref(false);
const hasMoreResults = ref(false);

const channel = computed(() => store.activeChannel);
const messages = computed(() => store.messagesFor(channel.value.id));
const isDirect = computed(() => channel.value.kind === CHANNEL_KINDS.DIRECT);
const hasMore = computed(() => store.hasMoreMessages[channel.value.id]);
// A room can be restricted to administrators, or to administrators and supervisors.
const canPost = computed(() => channel.value.can_post !== false);
const canAskForHelp = computed(
  () => channel.value.kind !== CHANNEL_KINDS.COMPANY_ROOM
);
const mentionCandidates = computed(() =>
  agents.value.filter(agent => agent.id !== currentUser.value.id)
);
const nudgeSecondsLeft = computed(() => {
  const availableAt = store.nudgeAvailableAt[channel.value.id] || 0;
  return Math.max(0, Math.ceil((availableAt - now.value) / 1000));
});

const scrollToBottom = async () => {
  await nextTick();
  const container = messagesContainer.value;
  if (container) container.scrollTop = container.scrollHeight;
};

const errorText = (error, fallback) => {
  if (error.response?.data?.error) return error.response.data.error;
  // The proxy in front of the server refused a request body that is too large.
  if (error.response?.status === 413) {
    return t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.REQUEST_TOO_LARGE');
  }
  return fallback;
};

const run = async (action, errorMessage = t('INTERNAL_CHAT.ERRORS.SEND')) => {
  isSending.value = true;
  try {
    await action();
    return true;
  } catch (error) {
    useAlert(errorText(error, errorMessage));
    return false;
  } finally {
    isSending.value = false;
    uploadProgress.value = null;
  }
};

// Adds files to the message. What cannot be sent is explained instead of silently dropped.
const addFiles = files => {
  const { accepted, rejected } = sortFiles(files, pendingFiles.value.length);
  pendingFiles.value = [...pendingFiles.value, ...accepted];
  if (!rejected.length) return;
  const params = { max: MAX_FILE_SIZE_LABEL, count: MAX_FILES };
  const reasonText = {
    TOO_MANY: name =>
      t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.TOO_MANY', { ...params, name }),
    TOO_LARGE: name =>
      t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.TOO_LARGE', { ...params, name }),
  };
  useAlert(
    rejected.map(({ reason, name }) => reasonText[reason](name)).join(' ')
  );
};

const hasFiles = computed(() => pendingFiles.value.length > 0);
const isDraggingFiles = computed(() => dragDepth.value > 0 && canPost.value);
const voiceRecorder = useVoiceRecorder({
  onFinish: file => addFiles([file]),
});
const isRecording = computed(() => voiceRecorder.isRecording.value);
const canRecord = isRecordingSupported();
const canSend = computed(
  () =>
    canPost.value &&
    (draft.value.trim() || hasFiles.value) &&
    !isSending.value &&
    !isRecording.value
);
// A help request is only text.
const canSendHelpRequest = computed(
  () => canSend.value && draft.value.trim() && !hasFiles.value
);
const removeFile = file => {
  pendingFiles.value = pendingFiles.value.filter(item => item !== file);
};

const openFilePicker = () => fileInput.value?.click();

const onFilesPicked = event => {
  addFiles(Array.from(event.target.files || []));
  // Lets the same file be chosen again after it was removed.
  event.target.value = '';
};

const onPaste = event => {
  const files = Array.from(event.clipboardData?.files || []);
  if (!files.length) return;
  event.preventDefault();
  addFiles(files);
};

const dragHasFiles = event =>
  Array.from(event.dataTransfer?.types || []).includes('Files');

const onDragEnter = event => {
  if (dragHasFiles(event)) dragDepth.value += 1;
};

const onDragOver = event => {
  // Without this the browser would open the dropped file in the tab, replacing the app.
  if (dragHasFiles(event)) event.preventDefault();
};

const onDragLeave = event => {
  if (dragHasFiles(event)) dragDepth.value = Math.max(0, dragDepth.value - 1);
};

const onDrop = event => {
  if (!dragHasFiles(event)) return;
  event.preventDefault();
  dragDepth.value = 0;
  if (canPost.value && !isSending.value && !isRecording.value) {
    addFiles(Array.from(event.dataTransfer.files));
  }
};

const startRecording = async () => {
  try {
    await voiceRecorder.start();
  } catch (error) {
    const denied = ['NotAllowedError', 'SecurityError'].includes(error.name);
    useAlert(
      denied
        ? t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.MIC_DENIED')
        : t('INTERNAL_CHAT.ATTACHMENTS.ERRORS.MIC_UNAVAILABLE')
    );
  }
};

const resetComposer = () => {
  pendingFiles.value = [];
  draft.value = '';
  isUrgent.value = false;
  mentions.value = [];
  showMentions.value = false;
};

// Only the mentions still written in the text are sent.
const mentionedIds = () =>
  mentions.value
    .filter(mention => draft.value.includes(`@${mention.name}`))
    .map(mention => mention.id);

const sendMessage = async () => {
  if (!canSend.value) return;
  const sent = await run(() =>
    store.sendMessage(
      channel.value.id,
      {
        content: draft.value.trim(),
        urgent: isDirect.value && isUrgent.value,
        mentioned_user_ids: mentionedIds(),
        files: pendingFiles.value,
      },
      {
        onProgress: percent => {
          uploadProgress.value = percent;
        },
      }
    )
  );
  if (sent) resetComposer();
};

// To the one person of this direct chat, or to the whole team in a team room.
const askForHelp = async () => {
  if (!canSendHelpRequest.value) return;
  const audience = isDirect.value
    ? { recipientId: channel.value.user.id }
    : { teamId: channel.value.team.id };
  const sent = await run(() =>
    store.sendHelpRequest({ ...audience, content: draft.value.trim() })
  );
  if (sent) resetComposer();
};

const sendNudge = () =>
  run(() => store.sendNudge(channel.value.id), t('INTERNAL_CHAT.ERRORS.NUDGE'));

const claim = message =>
  run(async () => {
    const result = await store.claimHelpRequest(message);
    useAlert(
      result.joined_conversation
        ? t('INTERNAL_CHAT.HELP.TAKEN_JOINED')
        : t('INTERNAL_CHAT.HELP.TAKEN_NOT_JOINED')
    );
  }, t('INTERNAL_CHAT.ERRORS.CLAIM'));

const resolve = message =>
  run(() => store.resolveHelpRequest(message), t('INTERNAL_CHAT.ERRORS.CLAIM'));

const addMention = agent => {
  if (!mentions.value.some(mention => mention.id === agent.id)) {
    mentions.value.push({ id: agent.id, name: agent.name });
  }
  draft.value = `${draft.value}${draft.value && !draft.value.endsWith(' ') ? ' ' : ''}@${agent.name} `;
  showMentions.value = false;
};

const loadOlder = () =>
  store.fetchMessages(channel.value.id, messages.value[0]?.id);

// Enter breaks the line; Ctrl+Enter (Cmd+Enter on a Mac) sends.
const onKeydown = event => {
  const isSendKey = event.key === 'Enter' && (event.ctrlKey || event.metaKey);
  if (!isSendKey || event.isComposing) return;
  event.preventDefault();
  // The page has its own Ctrl+Enter shortcuts, which must not run for this box.
  event.stopPropagation();
  sendMessage();
};

const search = async beforeId => {
  const text = query.value.trim();
  if (text.length < MIN_SEARCH_LENGTH) {
    results.value = [];
    hasSearched.value = false;
    return;
  }
  try {
    const data = await store.search({
      query: text,
      channelId: channel.value.id,
      beforeId,
    });
    results.value = beforeId
      ? [...results.value, ...data.payload]
      : data.payload;
    hasMoreResults.value = data.meta.has_more;
    hasSearched.value = true;
  } catch {
    useAlert(t('INTERNAL_CHAT.ERRORS.SEARCH'));
  }
};
const debouncedSearch = useDebounceFn(() => search(), SEARCH_DEBOUNCE_MS);
const showMoreResults = () =>
  search(results.value[results.value.length - 1]?.id);

const toggleSearch = () => {
  isSearching.value = !isSearching.value;
  query.value = '';
  results.value = [];
  hasSearched.value = false;
};

let clock = null;
onMounted(() => {
  store.viewingChannelId = channel.value.id;
  scrollToBottom();
  clock = setInterval(() => {
    now.value = Date.now();
  }, CLOCK_TICK_MS);
});
onBeforeUnmount(() => {
  store.viewingChannelId = null;
  clearInterval(clock);
});
watch(() => messages.value[messages.value.length - 1]?.id, scrollToBottom);
watch(
  () => channel.value.id,
  id => {
    store.viewingChannelId = id;
    voiceRecorder.cancel();
    resetComposer();
    isSearching.value = false;
  }
);
watch(query, debouncedSearch);
</script>

<template>
  <div class="flex flex-col flex-1 w-full min-h-0">
    <div class="flex items-center gap-2 px-2 py-2 border-b border-n-weak">
      <Button
        ghost
        slate
        sm
        icon="i-lucide-arrow-left"
        :aria-label="$t('INTERNAL_CHAT.BACK')"
        @click="store.setActiveChannel(null)"
      />
      <span class="flex-1 text-sm font-medium truncate text-n-slate-12">
        {{ getChannelTitle(channel) }}
      </span>
      <Button
        ghost
        slate
        sm
        :icon="isSearching ? 'i-lucide-x' : 'i-lucide-search'"
        :aria-label="
          isSearching
            ? $t('INTERNAL_CHAT.SEARCH.CLOSE')
            : $t('INTERNAL_CHAT.SEARCH.OPEN')
        "
        @click="toggleSearch"
      />
    </div>

    <div v-if="isSearching" class="flex flex-col flex-1 min-h-0">
      <div class="p-3">
        <input
          v-model="query"
          type="search"
          class="w-full !mb-0 text-sm"
          :placeholder="$t('INTERNAL_CHAT.SEARCH.ONE')"
        />
      </div>
      <ul class="flex flex-col flex-1 gap-3 p-3 overflow-y-auto">
        <li
          v-if="hasSearched && !results.length"
          class="text-sm text-center text-n-slate-11"
        >
          {{ $t('INTERNAL_CHAT.SEARCH.NO_RESULTS') }}
        </li>
        <li v-for="message in results" :key="message.id">
          <InternalChatMessageBubble
            :message="message"
            :is-own="message.sender?.id === currentUser.id"
            show-sender
            read-only
          />
        </li>
        <li v-if="hasMoreResults" class="self-center">
          <Button
            ghost
            slate
            xs
            :label="$t('INTERNAL_CHAT.SEARCH.MORE')"
            @click="showMoreResults"
          />
        </li>
      </ul>
    </div>

    <div
      v-else
      class="relative flex flex-col flex-1 min-h-0"
      data-testid="drop-zone"
      @dragenter="onDragEnter"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <div
        v-if="isDraggingFiles"
        class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 m-2 text-sm font-medium border-2 border-dashed rounded-xl pointer-events-none border-n-brand bg-n-solid-1/90 text-n-blue-text"
        data-testid="drop-overlay"
      >
        <span class="i-lucide-upload-cloud size-8" />
        {{ $t('INTERNAL_CHAT.ATTACHMENTS.DROP_HERE') }}
      </div>
      <div
        ref="messagesContainer"
        class="flex flex-col flex-1 gap-3 p-4 overflow-y-auto"
      >
        <Button
          v-if="hasMore"
          ghost
          slate
          xs
          class="self-center"
          :label="$t('INTERNAL_CHAT.LOAD_OLDER')"
          @click="loadOlder"
        />
        <p
          v-if="!messages.length"
          class="my-auto text-sm text-center text-n-slate-11"
        >
          {{ $t('INTERNAL_CHAT.NO_MESSAGES') }}
        </p>
        <InternalChatMessageBubble
          v-for="message in messages"
          :key="message.id"
          :message="message"
          :is-own="message.sender?.id === currentUser.id"
          :current-user-id="currentUser.id"
          :show-sender="!isDirect"
          @claim="claim"
          @resolve="resolve"
        />
      </div>

      <p
        v-if="!canPost"
        class="px-4 py-3 text-sm text-center border-t border-n-weak text-n-slate-11"
      >
        {{
          channel.posting_policy === 'admins_only'
            ? $t('INTERNAL_CHAT.POSTING.ADMINS_ONLY_NOTE')
            : $t('INTERNAL_CHAT.POSTING.ADMINS_AND_SUPERVISORS_NOTE')
        }}
      </p>
      <div v-else class="flex flex-col gap-2 p-3 border-t border-n-weak">
        <ul
          v-if="showMentions"
          class="flex flex-col overflow-y-auto border rounded-lg max-h-32 border-n-weak"
        >
          <li v-for="agent in mentionCandidates" :key="agent.id">
            <button
              type="button"
              class="w-full px-3 py-1.5 text-sm text-start hover:bg-n-alpha-2 text-n-slate-12"
              @click="addMention(agent)"
            >
              {{ agent.name }}
            </button>
          </li>
          <li class="px-3 py-1.5 text-xs text-n-slate-11">
            {{ $t('INTERNAL_CHAT.MENTION.NOTIFIES') }}
          </li>
        </ul>
        <InternalChatPendingFiles
          v-if="hasFiles || uploadProgress !== null"
          :files="pendingFiles"
          :progress="uploadProgress"
          :disabled="isSending"
          @remove="removeFile"
        />
        <InternalChatRecorderBar
          v-if="isRecording"
          :seconds="voiceRecorder.seconds.value"
          @stop="voiceRecorder.stop"
          @cancel="voiceRecorder.cancel"
        />
        <textarea
          v-else
          v-model="draft"
          :rows="composerRows"
          class="w-full !h-auto !mb-0 text-sm resize-none"
          :placeholder="
            $t('INTERNAL_CHAT.MESSAGE_PLACEHOLDER', { shortcut: sendShortcut })
          "
          @keydown="onKeydown"
          @paste="onPaste"
        />
        <div class="flex flex-wrap items-center gap-1">
          <Button
            v-tooltip.top="$t('INTERNAL_CHAT.MENTION.BUTTON')"
            data-testid="mention-button"
            ghost
            slate
            xs
            icon="i-lucide-at-sign"
            @click="showMentions = !showMentions"
          />
          <input
            ref="fileInput"
            type="file"
            multiple
            class="hidden"
            data-testid="file-input"
            @change="onFilesPicked"
          />
          <Button
            v-tooltip.top="$t('INTERNAL_CHAT.ATTACHMENTS.ATTACH')"
            data-testid="attach-button"
            ghost
            slate
            xs
            icon="i-lucide-paperclip"
            :aria-label="$t('INTERNAL_CHAT.ATTACHMENTS.ATTACH')"
            :disabled="isSending || isRecording"
            @click="openFilePicker"
          />
          <Button
            v-if="canRecord"
            v-tooltip.top="$t('INTERNAL_CHAT.ATTACHMENTS.RECORD')"
            data-testid="record-button"
            ghost
            slate
            xs
            icon="i-lucide-mic"
            :aria-label="$t('INTERNAL_CHAT.ATTACHMENTS.RECORD')"
            :disabled="
              isSending || isRecording || pendingFiles.length >= MAX_FILES
            "
            @click="startRecording"
          />
          <Button
            v-if="isDirect"
            v-tooltip.top="$t('INTERNAL_CHAT.URGENT.TOOLTIP')"
            :faded="isUrgent"
            :ghost="!isUrgent"
            :ruby="isUrgent"
            :slate="!isUrgent"
            xs
            icon="i-lucide-siren"
            :label="$t('INTERNAL_CHAT.URGENT.LABEL')"
            @click="isUrgent = !isUrgent"
          />
          <Button
            v-if="isDirect"
            v-tooltip.top="$t('INTERNAL_CHAT.NUDGE.TOOLTIP')"
            ghost
            amber
            xs
            icon="i-lucide-bell-ring"
            :label="
              nudgeSecondsLeft
                ? $t('INTERNAL_CHAT.NUDGE.WAIT', { seconds: nudgeSecondsLeft })
                : $t('INTERNAL_CHAT.NUDGE.BUTTON')
            "
            :disabled="nudgeSecondsLeft > 0 || isSending"
            @click="sendNudge"
          />
        </div>
        <div class="flex items-center justify-between gap-2">
          <Button
            v-if="canAskForHelp"
            v-tooltip.top="
              isDirect
                ? $t('INTERNAL_CHAT.ASK_HELP_TOOLTIP', {
                    name: channel.user?.name,
                  })
                : $t('INTERNAL_CHAT.HELP.ASK_TEAM')
            "
            faded
            amber
            sm
            icon="i-lucide-life-buoy"
            :label="
              isDirect
                ? $t('INTERNAL_CHAT.ASK_HELP')
                : $t('INTERNAL_CHAT.HELP.ASK_TEAM')
            "
            :disabled="!canSendHelpRequest"
            @click="askForHelp"
          />
          <Button
            v-tooltip.top="sendShortcut"
            solid
            blue
            sm
            class="ms-auto"
            icon="i-lucide-send"
            :label="$t('INTERNAL_CHAT.SEND')"
            :is-loading="isSending"
            :disabled="!canSend"
            @click="sendMessage"
          />
        </div>
      </div>
    </div>
  </div>
</template>
