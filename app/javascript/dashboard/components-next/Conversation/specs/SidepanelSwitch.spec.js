import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { useInternalChatStore } from 'dashboard/stores/internalChat';
import SidepanelSwitch from '../SidepanelSwitch.vue';

vi.mock('dashboard/composables/store', () => ({
  useMapGetter: name => ref(name === 'getCurrentAccountId' ? 1 : () => false),
}));
vi.mock('dashboard/composables/useUISettings', () => ({
  useUISettings: () => ({ uiSettings: ref({}), updateUISettings: vi.fn() }),
}));
vi.mock('dashboard/composables/useKeyboardEvents', () => ({
  useKeyboardEvents: vi.fn(),
}));

const mountSwitch = unread => {
  const pinia = createPinia();
  setActivePinia(pinia);
  useInternalChatStore().channels = {
    1: { id: 1, unread_count: unread },
  };
  return mount(SidepanelSwitch, {
    global: {
      plugins: [pinia],
      mocks: { $t: key => key },
      stubs: { Button: true, ButtonGroup: { template: '<div><slot /></div>' } },
    },
  });
};

const badge = wrapper => wrapper.find('[data-testid="internal-chat-unread"]');

describe('SidepanelSwitch', () => {
  it('hides the badge without unread team messages', () => {
    expect(badge(mountSwitch(0)).exists()).toBe(false);
  });

  it('shows a blinking badge with the unread count', () => {
    const wrapper = mountSwitch(3);
    expect(badge(wrapper).text()).toBe('3');
    expect(badge(wrapper).find('.animate-ping').exists()).toBe(true);
  });

  it('caps the count so the badge stays small enough', () => {
    expect(badge(mountSwitch(250)).text()).toBe('99+');
  });
});
