import { mount } from '@vue/test-utils';
import InternalChatPendingFiles from '../InternalChatPendingFiles.vue';

const buildFile = (name, type, size = 2048) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

const createList = props =>
  mount(InternalChatPendingFiles, {
    props: { files: [], ...props },
    global: {
      stubs: {
        Button: {
          props: ['icon', 'disabled'],
          emits: ['click'],
          template:
            '<button :data-icon="icon" :disabled="disabled" @click="$emit(\'click\')" />',
        },
      },
    },
  });

describe('InternalChatPendingFiles', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
  });

  it('lists the files with their size', () => {
    const wrapper = createList({
      files: [buildFile('relatorio.pdf', 'application/pdf')],
    });

    expect(wrapper.text()).toContain('relatorio.pdf');
    expect(wrapper.text()).toContain('2 KB');
  });

  it('shows a player for a voice message instead of the file name', () => {
    const wrapper = createList({
      files: [buildFile('audio.webm', 'audio/webm;codecs=opus')],
    });

    expect(wrapper.find('audio').attributes('src')).toBe('blob:preview');
    expect(wrapper.text()).not.toContain('audio.webm');
  });

  it('asks to remove a file', async () => {
    const file = buildFile('relatorio.pdf', 'application/pdf');
    const wrapper = createList({ files: [file] });

    await wrapper.find('button[data-icon="i-lucide-x"]').trigger('click');

    expect(wrapper.emitted('remove')[0]).toEqual([file]);
  });

  it('shows the progress of the upload', () => {
    const wrapper = createList({
      files: [buildFile('a.pdf', 'application/pdf')],
      progress: 40,
    });

    const bar = wrapper.find('[role="progressbar"]');
    expect(bar.attributes('aria-valuenow')).toBe('40');
    expect(bar.find('div').attributes('style')).toContain('40%');
  });

  it('releases the preview of a removed recording and of the list on unmount', async () => {
    const recording = buildFile('audio.webm', 'audio/webm');
    const wrapper = createList({ files: [recording] });

    await wrapper.setProps({ files: [] });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');

    await wrapper.setProps({ files: [recording] });
    URL.revokeObjectURL.mockClear();
    wrapper.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });
});
