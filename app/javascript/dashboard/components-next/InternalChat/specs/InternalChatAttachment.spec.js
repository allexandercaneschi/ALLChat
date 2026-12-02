import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import InternalChatAPI from 'dashboard/api/internalChat';
import { useInternalChatStore } from 'dashboard/stores/internalChat';
import { clearAttachmentCache } from '../useAttachmentFile';
import InternalChatAttachment from '../InternalChatAttachment.vue';

vi.mock('dashboard/api/internalChat', () => ({
  default: {
    downloadFile: vi.fn(),
    downloadAuditFile: vi.fn(),
    createFileLink: vi.fn(),
    createAuditFileLink: vi.fn(),
  },
}));

const message = { id: 7, channel_id: 10 };
const image = {
  id: 3,
  filename: 'foto.png',
  content_type: 'image/png',
  byte_size: 2048,
  category: 'image',
};
const voice = {
  id: 4,
  filename: 'audio.webm',
  content_type: 'audio/webm',
  byte_size: 4096,
  category: 'audio',
};
const pdf = {
  id: 5,
  filename: 'relatorio.pdf',
  content_type: 'application/pdf',
  byte_size: 3 * 1024 * 1024,
  category: 'file',
};

const createAttachment = props => {
  const pinia = createPinia();
  setActivePinia(pinia);
  // In the test the observer is not there, so the file loads when the component is shown.
  return mount(InternalChatAttachment, {
    props: { message, ...props },
    global: {
      plugins: [pinia],
      stubs: {
        Button: {
          props: ['icon', 'isLoading'],
          emits: ['click'],
          template: '<button :data-icon="icon" @click="$emit(\'click\')" />',
        },
      },
    },
  });
};

describe('InternalChatAttachment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearAttachmentCache();
    URL.createObjectURL = vi.fn(() => 'blob:file');
    URL.revokeObjectURL = vi.fn();
    InternalChatAPI.downloadFile.mockResolvedValue({
      data: new Blob(['conteudo']),
    });
    InternalChatAPI.downloadAuditFile.mockResolvedValue({
      data: new Blob(['conteudo']),
    });
    InternalChatAPI.createFileLink.mockResolvedValue({
      data: { url: '/api/v1/internal_chat/files?token=abc' },
    });
    InternalChatAPI.createAuditFileLink.mockResolvedValue({
      data: { url: '/api/v1/internal_chat/files?token=audit' },
    });
  });

  it('shows an image preview loaded through the API', async () => {
    const wrapper = createAttachment({ attachment: image });
    await flushPromises();

    expect(InternalChatAPI.downloadFile).toHaveBeenCalledWith(10, 7, 3);
    expect(wrapper.find('img').attributes('src')).toBe('blob:file');
    expect(wrapper.find('img').attributes('alt')).toBe('foto.png');
  });

  it('shows a player for a voice message', async () => {
    const wrapper = createAttachment({ attachment: voice });
    await flushPromises();

    expect(wrapper.find('audio').attributes('src')).toBe('blob:file');
  });

  it('shows other files as a card and only downloads them on request', async () => {
    const wrapper = createAttachment({ attachment: pdf });
    await flushPromises();

    expect(wrapper.text()).toContain('relatorio.pdf');
    expect(wrapper.text()).toContain('3.0 MB');
    expect(InternalChatAPI.createFileLink).not.toHaveBeenCalled();

    const clicked = {};
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function recordClick() {
        clicked.href = this.getAttribute('href');
        clicked.filename = this.download;
      });
    await wrapper
      .find('button[data-icon="i-lucide-download"]')
      .trigger('click');
    await flushPromises();

    // The file goes straight to the disk through the link, never through a Blob in memory.
    expect(InternalChatAPI.createFileLink).toHaveBeenCalledWith(10, 7, 5);
    expect(InternalChatAPI.downloadFile).not.toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);
    expect(clicked.href).toBe('/api/v1/internal_chat/files?token=abc');
    expect(clicked.filename).toBe('relatorio.pdf');
    click.mockRestore();
  });

  it('shows a big image or audio as a download card instead of loading it', async () => {
    const wrapper = createAttachment({
      attachment: { ...image, byte_size: 200 * 1024 * 1024 },
    });
    await flushPromises();

    expect(InternalChatAPI.downloadFile).not.toHaveBeenCalled();
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('button[data-icon="i-lucide-download"]').exists()).toBe(
      true
    );
  });

  it('tells when the download link could not be created', async () => {
    InternalChatAPI.createFileLink.mockRejectedValue(new Error('403'));
    const wrapper = createAttachment({ attachment: pdf });

    await wrapper
      .find('button[data-icon="i-lucide-download"]')
      .trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain(
      'INTERNAL_CHAT.ATTACHMENTS.ERRORS.LOAD'
    );
  });

  it('does not download the same file twice while it is cached', async () => {
    createAttachment({ attachment: image });
    await flushPromises();
    createAttachment({ attachment: image });
    await flushPromises();

    expect(InternalChatAPI.downloadFile).toHaveBeenCalledTimes(1);
  });

  it('tells when the file could not be loaded', async () => {
    InternalChatAPI.downloadFile.mockRejectedValue(new Error('404'));
    const wrapper = createAttachment({ attachment: image });
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain(
      'INTERNAL_CHAT.ATTACHMENTS.ERRORS.LOAD'
    );
    expect(wrapper.find('img').exists()).toBe(false);
  });

  it('releases the temporary link when removed', async () => {
    const wrapper = createAttachment({ attachment: image });
    await flushPromises();

    wrapper.unmount();

    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:file');
  });

  describe('in audit mode', () => {
    it('downloads a file through the audit link', async () => {
      const wrapper = createAttachment({ attachment: pdf, audit: true });
      const click = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => {});

      await wrapper
        .find('button[data-icon="i-lucide-download"]')
        .trigger('click');
      await flushPromises();

      expect(InternalChatAPI.createAuditFileLink).toHaveBeenCalledWith(
        10,
        7,
        5
      );
      expect(InternalChatAPI.createFileLink).not.toHaveBeenCalled();
      click.mockRestore();
    });

    it('loads nothing until the auditor asks, and uses the audit endpoint', async () => {
      const wrapper = createAttachment({ attachment: image, audit: true });
      await flushPromises();

      expect(InternalChatAPI.downloadAuditFile).not.toHaveBeenCalled();
      expect(wrapper.find('img').exists()).toBe(false);

      await wrapper.find('button[data-icon="i-lucide-eye"]').trigger('click');
      await flushPromises();

      expect(InternalChatAPI.downloadAuditFile).toHaveBeenCalledWith(10, 7, 3);
      expect(InternalChatAPI.downloadFile).not.toHaveBeenCalled();
      expect(wrapper.find('img').attributes('src')).toBe('blob:file');
    });

    it('is not served from the cache, so each open is logged', async () => {
      useInternalChatStore();
      const first = createAttachment({ attachment: voice, audit: true });
      await first.find('button').trigger('click');
      await flushPromises();
      const second = createAttachment({ attachment: voice, audit: true });
      await second.find('button').trigger('click');
      await flushPromises();

      expect(InternalChatAPI.downloadAuditFile).toHaveBeenCalledTimes(2);
    });
  });
});
