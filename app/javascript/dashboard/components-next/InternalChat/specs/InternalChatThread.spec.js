import { ref } from 'vue';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import InternalChatAPI from 'dashboard/api/internalChat';
import { useInternalChatStore } from 'dashboard/stores/internalChat';
import InternalChatThread from '../InternalChatThread.vue';

vi.mock('dashboard/composables/store', () => ({
  useMapGetter: name =>
    ref(
      name === 'agents/getAgents'
        ? [
            { id: 1, name: 'Ana' },
            { id: 2, name: 'Bruno' },
          ]
        : { id: 1, name: 'Ana' }
    ),
}));

vi.mock('dashboard/api/internalChat', () => ({
  default: {
    markRead: vi.fn(),
    getMessages: vi.fn(),
    sendMessage: vi.fn(),
    sendMessageWithFiles: vi.fn(),
    sendHelpRequest: vi.fn(),
    search: vi.fn(),
  },
}));

const directChannel = {
  id: 10,
  kind: 'direct',
  user: { id: 2, name: 'Bruno' },
  unread_count: 0,
  last_activity_at: 1,
};

const teamRoom = {
  id: 11,
  kind: 'team_room',
  team: { id: 3, name: 'suporte' },
  unread_count: 0,
  last_activity_at: 1,
};

const companyRoom = {
  id: 12,
  kind: 'company_room',
  name: 'ALL Tecnologias',
  posting_policy: 'everyone',
  can_post: true,
  unread_count: 0,
  last_activity_at: 1,
};

const createThread = channel => {
  const pinia = createPinia();
  setActivePinia(pinia);
  const store = useInternalChatStore();
  store.channels = { [channel.id]: channel };
  store.messages = { [channel.id]: [] };
  store.activeChannelId = channel.id;
  const wrapper = mount(InternalChatThread, {
    global: {
      plugins: [pinia],
      stubs: {
        Button: {
          props: ['label', 'disabled'],
          emits: ['click'],
          template:
            '<button :disabled="disabled" :data-label="label" @click="$emit(\'click\')">{{ label }}</button>',
        },
      },
    },
  });
  return { wrapper, store };
};

const buildFile = (name, type, size = 2048) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const dragEvent = (name, files) => {
  const event = new Event(name, { bubbles: true, cancelable: true });
  event.dataTransfer = {
    types: files ? ['Files'] : ['text/plain'],
    files: files || [],
  };
  return event;
};

const buttonByLabel = (wrapper, label) =>
  wrapper.find(`button[data-label="${label}"]`);

describe('InternalChatThread', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks the channel as being viewed while it is on screen', () => {
    const { wrapper, store } = createThread(directChannel);

    expect(store.viewingChannelId).toBe(10);
    wrapper.unmount();
    expect(store.viewingChannelId).toBeNull();
  });

  it('sends the typed message and clears the box', async () => {
    InternalChatAPI.sendMessage.mockResolvedValue({
      data: {
        id: 1,
        channel_id: 10,
        kind: 'text',
        content: 'oi Bruno',
        sender: { id: 1 },
        created_at: 5,
      },
    });
    const { wrapper } = createThread(directChannel);

    await wrapper.find('textarea').setValue('oi Bruno');
    await wrapper
      .find('button[data-label="INTERNAL_CHAT.SEND"]')
      .trigger('click');
    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledWith(10, {
        content: 'oi Bruno',
        urgent: false,
        mentioned_user_ids: [],
      })
    );

    await vi.waitFor(() =>
      expect(wrapper.find('textarea').element.value).toBe('')
    );
  });

  it('breaks the line on Enter and only sends with Ctrl+Enter or Cmd+Enter', async () => {
    InternalChatAPI.sendMessage.mockResolvedValue({
      data: { id: 1, channel_id: 10, kind: 'text', created_at: 5 },
    });
    const { wrapper } = createThread(directChannel);
    const textarea = wrapper.find('textarea');
    await textarea.setValue('primeira linha');

    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
    });
    textarea.element.dispatchEvent(enter);
    await textarea.trigger('keydown', { key: 'Enter', shiftKey: true });

    // Not prevented: the browser writes the new line.
    expect(enter.defaultPrevented).toBe(false);
    expect(InternalChatAPI.sendMessage).not.toHaveBeenCalled();

    await textarea.trigger('keydown', { key: 'Enter', ctrlKey: true });
    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledTimes(1)
    );

    await vi.waitFor(() => expect(textarea.element.value).toBe(''));
    await textarea.setValue('outra');
    await textarea.trigger('keydown', { key: 'Enter', metaKey: true });
    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledTimes(2)
    );
  });

  it('grows the box with the lines being written, up to a limit', async () => {
    const { wrapper } = createThread(directChannel);
    const textarea = wrapper.find('textarea');
    expect(textarea.attributes('rows')).toBe('2');

    await textarea.setValue('1\n2\n3\n4');
    expect(textarea.attributes('rows')).toBe('4');

    await textarea.setValue('\n'.repeat(30));
    expect(textarea.attributes('rows')).toBe('8');
  });

  it('does not send an empty message', async () => {
    const { wrapper } = createThread(directChannel);

    await wrapper
      .find('button[data-label="INTERNAL_CHAT.SEND"]')
      .trigger('click');

    expect(InternalChatAPI.sendMessage).not.toHaveBeenCalled();
  });

  it('asks for help from the one person of a direct chat', async () => {
    InternalChatAPI.sendHelpRequest.mockResolvedValue({
      data: {
        id: 2,
        channel_id: 10,
        kind: 'help_request',
        content: 'socorro',
        sender: { id: 1 },
        created_at: 6,
      },
    });
    const { wrapper } = createThread(directChannel);

    await wrapper.find('textarea').setValue('socorro');
    await buttonByLabel(wrapper, 'INTERNAL_CHAT.ASK_HELP').trigger('click');

    await vi.waitFor(() =>
      expect(InternalChatAPI.sendHelpRequest).toHaveBeenCalledWith({
        recipient_id: 2,
        team_id: undefined,
        content: 'socorro',
        conversation_id: undefined,
      })
    );
  });

  it('sends a help request to the whole team from a team room', async () => {
    InternalChatAPI.sendHelpRequest.mockResolvedValue({
      data: {
        id: 3,
        channel_id: 11,
        kind: 'help_request',
        content: 'alguém sabe?',
        sender: { id: 1 },
        created_at: 7,
      },
    });
    const { wrapper } = createThread(teamRoom);

    await wrapper.find('textarea').setValue('alguém sabe?');
    await buttonByLabel(wrapper, 'INTERNAL_CHAT.HELP.ASK_TEAM').trigger(
      'click'
    );

    await vi.waitFor(() =>
      expect(InternalChatAPI.sendHelpRequest).toHaveBeenCalledWith({
        recipient_id: undefined,
        team_id: 3,
        content: 'alguém sabe?',
        conversation_id: undefined,
      })
    );
  });

  it('sends an urgent message only when marked as urgent, and only in a direct chat', async () => {
    InternalChatAPI.sendMessage.mockResolvedValue({
      data: {
        id: 4,
        channel_id: 10,
        kind: 'text',
        content: 'agora',
        urgent: true,
        sender: { id: 1 },
        created_at: 8,
      },
    });
    const { wrapper } = createThread(directChannel);

    await buttonByLabel(wrapper, 'INTERNAL_CHAT.URGENT.LABEL').trigger('click');
    await wrapper.find('textarea').setValue('agora');
    await wrapper
      .find('button[data-label="INTERNAL_CHAT.SEND"]')
      .trigger('click');

    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledWith(10, {
        content: 'agora',
        urgent: true,
        mentioned_user_ids: [],
      })
    );
    expect(
      createThread(teamRoom)
        .wrapper.find('button[data-label="INTERNAL_CHAT.URGENT.LABEL"]')
        .exists()
    ).toBe(false);
  });

  it('sends the attention nudge and blocks the button while the cooldown runs', async () => {
    InternalChatAPI.sendMessage.mockResolvedValue({
      data: {
        id: 5,
        channel_id: 10,
        kind: 'nudge',
        content: '',
        sender: { id: 1 },
        created_at: 9,
      },
    });
    const { wrapper } = createThread(directChannel);

    await buttonByLabel(wrapper, 'INTERNAL_CHAT.NUDGE.BUTTON').trigger('click');

    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledWith(10, {
        kind: 'nudge',
      })
    );
    await vi.waitFor(() =>
      expect(
        wrapper.find('button[data-label="INTERNAL_CHAT.NUDGE.WAIT"]').exists()
      ).toBe(true)
    );
    expect(
      wrapper.find('button[data-label="INTERNAL_CHAT.NUDGE.WAIT"]').element
        .disabled
    ).toBe(true);
  });

  it('sends the mentions that are still in the text', async () => {
    InternalChatAPI.sendMessage.mockResolvedValue({
      data: {
        id: 6,
        channel_id: 11,
        kind: 'text',
        content: '@Bruno olha',
        sender: { id: 1 },
        created_at: 10,
      },
    });
    const { wrapper } = createThread(teamRoom);

    await wrapper.find('[data-testid="mention-button"]').trigger('click');
    await wrapper
      .findAll('ul button')
      .find(button => button.text() === 'Bruno')
      .trigger('click');
    await wrapper.find('textarea').setValue('@Bruno olha');
    await wrapper
      .find('button[data-label="INTERNAL_CHAT.SEND"]')
      .trigger('click');

    await vi.waitFor(() =>
      expect(InternalChatAPI.sendMessage).toHaveBeenCalledWith(11, {
        content: '@Bruno olha',
        urgent: false,
        mentioned_user_ids: [2],
      })
    );
  });

  describe('company room and posting policy', () => {
    it('lets everyone write in the company room, but offers no help request there', () => {
      const { wrapper } = createThread(companyRoom);

      expect(wrapper.find('textarea').exists()).toBe(true);
      expect(buttonByLabel(wrapper, 'INTERNAL_CHAT.ASK_HELP').exists()).toBe(
        false
      );
      expect(
        buttonByLabel(wrapper, 'INTERNAL_CHAT.HELP.ASK_TEAM').exists()
      ).toBe(false);
    });

    it('replaces the message box with a note when the room is restricted to administrators', () => {
      const { wrapper } = createThread({
        ...companyRoom,
        posting_policy: 'admins_only',
        can_post: false,
      });

      expect(wrapper.find('textarea').exists()).toBe(false);
      expect(wrapper.text()).toContain(
        'INTERNAL_CHAT.POSTING.ADMINS_ONLY_NOTE'
      );
    });

    it('says who can write when the room is restricted to administrators and supervisors', () => {
      const { wrapper } = createThread({
        ...teamRoom,
        posting_policy: 'admins_and_supervisors',
        can_post: false,
      });

      expect(wrapper.find('textarea').exists()).toBe(false);
      expect(wrapper.text()).toContain(
        'INTERNAL_CHAT.POSTING.ADMINS_AND_SUPERVISORS_NOTE'
      );
    });

    it('keeps the message box for who can write in a restricted room', () => {
      const { wrapper } = createThread({
        ...companyRoom,
        posting_policy: 'admins_only',
        can_post: true,
      });

      expect(wrapper.find('textarea').exists()).toBe(true);
    });
  });

  describe('files and voice messages', () => {
    const sentMessage = {
      id: 9,
      channel_id: 10,
      kind: 'text',
      content: '',
      sender: { id: 1 },
      created_at: 9,
      attachments: [],
    };

    beforeEach(() => {
      InternalChatAPI.sendMessageWithFiles.mockResolvedValue({
        data: sentMessage,
      });
      URL.createObjectURL = vi.fn(() => 'blob:preview');
      URL.revokeObjectURL = vi.fn();
    });

    const pickFiles = async (wrapper, files) => {
      const input = wrapper.find('[data-testid="file-input"]');
      Object.defineProperty(input.element, 'files', {
        value: files,
        configurable: true,
      });
      await input.trigger('change');
    };

    const pendingFiles = wrapper =>
      wrapper.find('[data-testid="pending-files"]');
    const dropOverlay = wrapper => wrapper.find('[data-testid="drop-overlay"]');
    const sendButton = wrapper => buttonByLabel(wrapper, 'INTERNAL_CHAT.SEND');

    it('attaches the chosen files and sends them as a form with the progress', async () => {
      const { wrapper } = createThread(directChannel);
      const file = buildFile('relatorio.pdf', 'application/pdf');

      await pickFiles(wrapper, [file]);
      expect(pendingFiles(wrapper).text()).toContain('relatorio.pdf');

      await sendButton(wrapper).trigger('click');
      await vi.waitFor(() =>
        expect(InternalChatAPI.sendMessageWithFiles).toHaveBeenCalled()
      );

      const [channelId, form, onProgress] =
        InternalChatAPI.sendMessageWithFiles.mock.calls[0];
      expect(channelId).toBe(10);
      expect(form.get('files[]').name).toBe('relatorio.pdf');
      expect(onProgress).toBeInstanceOf(Function);
      expect(InternalChatAPI.sendMessage).not.toHaveBeenCalled();
      await vi.waitFor(() =>
        expect(pendingFiles(wrapper).exists()).toBe(false)
      );
    });

    it('sends the text together with the files', async () => {
      const { wrapper } = createThread(directChannel);

      await wrapper.find('textarea').setValue('segue o relatório');
      await pickFiles(wrapper, [buildFile('a.pdf', 'application/pdf')]);
      await sendButton(wrapper).trigger('click');

      await vi.waitFor(() =>
        expect(InternalChatAPI.sendMessageWithFiles).toHaveBeenCalled()
      );
      expect(
        InternalChatAPI.sendMessageWithFiles.mock.calls[0][1].get('content')
      ).toBe('segue o relatório');
    });

    it('attaches an installer, whatever its type', async () => {
      const { wrapper } = createThread(directChannel);

      await pickFiles(wrapper, [
        buildFile(
          'instalador.exe',
          'application/x-msdownload',
          800 * 1024 * 1024
        ),
      ]);

      expect(pendingFiles(wrapper).text()).toContain('instalador.exe');
    });

    it('does not add a file over the size limit', async () => {
      const { wrapper } = createThread(directChannel);

      await pickFiles(wrapper, [
        buildFile(
          'enorme.iso',
          'application/x-iso9660-image',
          11 * 1024 * 1024 * 1024
        ),
      ]);

      expect(pendingFiles(wrapper).exists()).toBe(false);
      expect(sendButton(wrapper).element.disabled).toBe(true);
    });

    it('keeps the files and the text when the send fails, so it can be tried again', async () => {
      InternalChatAPI.sendMessageWithFiles.mockRejectedValue({
        response: { data: { error: 'Arquivo não permitido' } },
      });
      const { wrapper } = createThread(directChannel);

      await wrapper.find('textarea').setValue('tente');
      await pickFiles(wrapper, [buildFile('a.pdf', 'application/pdf')]);
      await sendButton(wrapper).trigger('click');
      await vi.waitFor(() =>
        expect(InternalChatAPI.sendMessageWithFiles).toHaveBeenCalled()
      );
      await vi.waitFor(() =>
        expect(sendButton(wrapper).element.disabled).toBe(false)
      );

      expect(wrapper.find('textarea').element.value).toBe('tente');
      expect(pendingFiles(wrapper).text()).toContain('a.pdf');
    });

    it('removes a file before sending', async () => {
      const { wrapper } = createThread(directChannel);
      await pickFiles(wrapper, [buildFile('a.pdf', 'application/pdf')]);

      await pendingFiles(wrapper).find('button').trigger('click');

      expect(pendingFiles(wrapper).exists()).toBe(false);
    });

    it('does not turn a help request into a message with files', async () => {
      const { wrapper } = createThread(directChannel);

      await wrapper.find('textarea').setValue('socorro');
      await pickFiles(wrapper, [buildFile('a.pdf', 'application/pdf')]);

      expect(
        buttonByLabel(wrapper, 'INTERNAL_CHAT.ASK_HELP').element.disabled
      ).toBe(true);
    });

    it('attaches an image pasted from the clipboard, and leaves pasted text alone', async () => {
      const { wrapper } = createThread(directChannel);
      const textarea = wrapper.find('textarea');
      const image = buildFile('captura.png', 'image/png');

      const pasteText = new Event('paste', { cancelable: true });
      pasteText.clipboardData = { files: [] };
      textarea.element.dispatchEvent(pasteText);
      expect(pasteText.defaultPrevented).toBe(false);

      const pasteImage = new Event('paste', { cancelable: true });
      pasteImage.clipboardData = { files: [image] };
      textarea.element.dispatchEvent(pasteImage);
      await wrapper.vm.$nextTick();

      expect(pasteImage.defaultPrevented).toBe(true);
      expect(pendingFiles(wrapper).text()).toContain('captura.png');
    });

    describe('drag and drop', () => {
      it('shows where to drop while files are dragged over the conversation', async () => {
        const { wrapper } = createThread(directChannel);
        const zone = wrapper.find('[data-testid="drop-zone"]');

        expect(dropOverlay(wrapper).exists()).toBe(false);

        zone.element.dispatchEvent(dragEvent('dragenter', [{}]));
        await wrapper.vm.$nextTick();
        expect(dropOverlay(wrapper).text()).toContain(
          'INTERNAL_CHAT.ATTACHMENTS.DROP_HERE'
        );

        // Moving over a child fires leave and enter again: the overlay stays.
        zone.element.dispatchEvent(dragEvent('dragenter', [{}]));
        zone.element.dispatchEvent(dragEvent('dragleave', [{}]));
        await wrapper.vm.$nextTick();
        expect(dropOverlay(wrapper).exists()).toBe(true);

        zone.element.dispatchEvent(dragEvent('dragleave', [{}]));
        await wrapper.vm.$nextTick();
        expect(dropOverlay(wrapper).exists()).toBe(false);
      });

      it('ignores the drag of text', async () => {
        const { wrapper } = createThread(directChannel);

        wrapper
          .find('[data-testid="drop-zone"]')
          .element.dispatchEvent(dragEvent('dragenter', null));
        await wrapper.vm.$nextTick();

        expect(dropOverlay(wrapper).exists()).toBe(false);
      });

      it('attaches the dropped files and does not let the browser open them', async () => {
        const { wrapper } = createThread(directChannel);
        const zone = wrapper.find('[data-testid="drop-zone"]');
        const file = buildFile('foto.png', 'image/png');

        const over = dragEvent('dragover', [file]);
        zone.element.dispatchEvent(over);
        expect(over.defaultPrevented).toBe(true);

        zone.element.dispatchEvent(dragEvent('dragenter', [file]));
        const drop = dragEvent('drop', [file]);
        zone.element.dispatchEvent(drop);
        await wrapper.vm.$nextTick();

        expect(drop.defaultPrevented).toBe(true);
        expect(dropOverlay(wrapper).exists()).toBe(false);
        expect(pendingFiles(wrapper).text()).toContain('foto.png');
      });

      it('does not attach files dropped in a room the agent cannot write in', async () => {
        const { wrapper } = createThread({
          ...teamRoom,
          posting_policy: 'admins_only',
          can_post: false,
        });
        const zone = wrapper.find('[data-testid="drop-zone"]');
        const file = buildFile('foto.png', 'image/png');

        zone.element.dispatchEvent(dragEvent('dragenter', [file]));
        await wrapper.vm.$nextTick();
        expect(dropOverlay(wrapper).exists()).toBe(false);

        const drop = dragEvent('drop', [file]);
        zone.element.dispatchEvent(drop);
        await wrapper.vm.$nextTick();
        // Still prevented: otherwise the browser would open the file and leave the app.
        expect(drop.defaultPrevented).toBe(true);
        expect(pendingFiles(wrapper).exists()).toBe(false);
      });
    });

    describe('voice message', () => {
      let recorder;

      class FakeRecorder {
        constructor(stream, options) {
          this.mimeType = options?.mimeType || 'audio/webm';
          this.state = 'inactive';
          this.listeners = {};
          recorder = this;
        }

        addEventListener(name, callback) {
          this.listeners[name] = callback;
        }

        start() {
          this.state = 'recording';
        }

        stop() {
          this.state = 'inactive';
          this.listeners.dataavailable({ data: new Blob(['voz']) });
          this.listeners.stop();
        }
      }
      FakeRecorder.isTypeSupported = () => true;

      const recorderBar = wrapper =>
        wrapper.find('[data-testid="recorder-bar"]');

      beforeEach(() => {
        vi.stubGlobal('MediaRecorder', FakeRecorder);
        Object.defineProperty(navigator, 'mediaDevices', {
          configurable: true,
          value: {
            getUserMedia: vi
              .fn()
              .mockResolvedValue({ getTracks: () => [{ stop: vi.fn() }] }),
          },
        });
      });

      afterEach(() => vi.unstubAllGlobals());

      it('records and puts the audio in the message, ready to listen and send', async () => {
        const { wrapper } = createThread(directChannel);

        await wrapper.find('[data-testid="record-button"]').trigger('click');
        await vi.waitFor(() =>
          expect(recorderBar(wrapper).exists()).toBe(true)
        );
        // While recording the message cannot be sent.
        expect(sendButton(wrapper).element.disabled).toBe(true);

        await buttonByLabel(
          wrapper,
          'INTERNAL_CHAT.ATTACHMENTS.STOP_RECORDING'
        ).trigger('click');
        await vi.waitFor(() =>
          expect(pendingFiles(wrapper).find('audio').exists()).toBe(true)
        );
        expect(recorderBar(wrapper).exists()).toBe(false);

        await sendButton(wrapper).trigger('click');
        await vi.waitFor(() =>
          expect(InternalChatAPI.sendMessageWithFiles).toHaveBeenCalled()
        );
        const file =
          InternalChatAPI.sendMessageWithFiles.mock.calls[0][1].get('files[]');
        expect(file.name).toMatch(/^audio-.*\.webm$/);
        expect(recorder.state).toBe('inactive');
      });

      it('discards the recording when cancelled', async () => {
        const { wrapper } = createThread(directChannel);

        await wrapper.find('[data-testid="record-button"]').trigger('click');
        await vi.waitFor(() =>
          expect(recorderBar(wrapper).exists()).toBe(true)
        );
        await recorderBar(wrapper).find('button').trigger('click');

        await vi.waitFor(() =>
          expect(recorderBar(wrapper).exists()).toBe(false)
        );
        expect(pendingFiles(wrapper).exists()).toBe(false);
      });

      it('hides the button when the browser cannot record', () => {
        vi.stubGlobal('MediaRecorder', undefined);
        const { wrapper } = createThread(directChannel);

        expect(wrapper.find('[data-testid="record-button"]').exists()).toBe(
          false
        );
      });
    });
  });
});
