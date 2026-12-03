<script setup>
import Button from 'dashboard/components-next/button/Button.vue';
import ButtonGroup from 'dashboard/components-next/buttonGroup/ButtonGroup.vue';
import { useUISettings } from 'dashboard/composables/useUISettings';
import { computed } from 'vue';
import { FEATURE_FLAGS } from 'dashboard/featureFlags';
import { useMapGetter } from 'dashboard/composables/store';
import { useKeyboardEvents } from 'dashboard/composables/useKeyboardEvents';
import { useInternalChatStore } from 'dashboard/stores/internalChat';

const { updateUISettings } = useUISettings();

const currentAccountId = useMapGetter('getCurrentAccountId');
const isFeatureEnabledonAccount = useMapGetter(
  'accounts/isFeatureEnabledonAccount'
);

const showCopilotTab = computed(() =>
  isFeatureEnabledonAccount.value(currentAccountId.value, FEATURE_FLAGS.CAPTAIN)
);

const { uiSettings } = useUISettings();
const isContactSidebarOpen = computed(
  () => uiSettings.value.is_contact_sidebar_open
);
const isCopilotPanelOpen = computed(
  () => uiSettings.value.is_copilot_panel_open
);

// ALLChat: the internal chat column alternates with the contact and copilot columns.
const internalChatStore = useInternalChatStore();
const isInternalChatOpen = computed(
  () => uiSettings.value.is_internal_chat_open
);

const unreadLabel = computed(() =>
  internalChatStore.totalUnread > 99 ? '99+' : internalChatStore.totalUnread
);

const handleConversationSidebarToggle = () => {
  updateUISettings({
    is_contact_sidebar_open: !isContactSidebarOpen.value,
    is_copilot_panel_open: false,
    is_internal_chat_open: false,
  });
};

const handleCopilotSidebarToggle = () => {
  updateUISettings({
    is_contact_sidebar_open: false,
    is_copilot_panel_open: !isCopilotPanelOpen.value,
    is_internal_chat_open: false,
  });
};

const handleInternalChatToggle = () => {
  updateUISettings({
    is_contact_sidebar_open: false,
    is_copilot_panel_open: false,
    is_internal_chat_open: !isInternalChatOpen.value,
  });
};

const keyboardEvents = {
  'Alt+KeyO': {
    action: handleConversationSidebarToggle,
  },
};
useKeyboardEvents(keyboardEvents);
</script>

<template>
  <ButtonGroup
    class="flex flex-col justify-center items-center absolute top-36 xl:top-24 ltr:right-2 rtl:left-2 bg-n-solid-2/90 backdrop-blur-lg border border-n-weak/50 rounded-full gap-1.5 p-1.5 shadow-sm transition-shadow duration-200 hover:shadow !z-20"
  >
    <Button
      v-tooltip.top="$t('CONVERSATION.SIDEBAR.CONTACT')"
      ghost
      slate
      sm
      class="!rounded-full transition-all duration-[250ms] ease-out active:!scale-95 active:!brightness-105 active:duration-75"
      :class="{
        'bg-n-alpha-2 active:shadow-sm': isContactSidebarOpen,
      }"
      icon="i-ph-user-bold"
      @click="handleConversationSidebarToggle"
    />
    <Button
      v-if="showCopilotTab"
      v-tooltip.bottom="$t('CONVERSATION.SIDEBAR.COPILOT')"
      ghost
      slate
      sm
      class="!rounded-full transition-all duration-[250ms] ease-out active:!scale-95 active:duration-75"
      :class="{
        'bg-n-alpha-2 !text-n-iris-9 active:!brightness-105 active:shadow-sm':
          isCopilotPanelOpen,
      }"
      icon="i-woot-captain"
      @click="handleCopilotSidebarToggle"
    />
    <div class="relative">
      <Button
        v-tooltip.bottom="$t('INTERNAL_CHAT.TITLE')"
        ghost
        slate
        sm
        class="!rounded-full transition-all duration-[250ms] ease-out active:!scale-95 active:duration-75"
        :class="{
          'bg-n-alpha-2 active:shadow-sm': isInternalChatOpen,
        }"
        icon="i-lucide-messages-square"
        @click="handleInternalChatToggle"
      />
      <!-- ALLChat: big and blinking, so the agent notices a new team message. It sits on the inner side so the ping never leaves the screen. -->
      <span
        v-if="internalChatStore.totalUnread"
        data-testid="internal-chat-unread"
        class="absolute flex pointer-events-none -top-3.5 -start-4"
      >
        <span
          class="absolute inset-0 rounded-full animate-ping motion-reduce:hidden bg-n-ruby-9"
        />
        <span
          class="relative flex items-center justify-center h-6 px-1.5 text-sm font-bold text-white rounded-full shadow-md min-w-6 bg-n-ruby-9 ring-2 ring-n-solid-2"
        >
          {{ unreadLabel }}
        </span>
      </span>
    </div>
  </ButtonGroup>
</template>
