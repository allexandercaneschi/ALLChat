import { effectScope } from 'vue';
import { isRecordingSupported, useVoiceRecorder } from '../useVoiceRecorder';

class FakeRecorder {
  constructor(stream, options) {
    this.stream = stream;
    this.mimeType = options?.mimeType || '';
    this.state = 'inactive';
    this.listeners = {};
    FakeRecorder.instance = this;
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  start() {
    this.state = 'recording';
  }

  stop() {
    this.state = 'inactive';
    this.listeners.dataavailable?.({ data: new Blob(['voz']) });
    this.listeners.stop?.();
  }
}
FakeRecorder.isTypeSupported = type => type === 'audio/webm;codecs=opus';

describe('useVoiceRecorder', () => {
  let track;
  let scope;

  const createRecorder = onFinish => {
    scope = effectScope();
    return scope.run(() => useVoiceRecorder({ onFinish }));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    track = { stop: vi.fn() };
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [track] }),
      },
    });
  });

  afterEach(() => {
    scope?.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('knows whether the browser can record', () => {
    expect(isRecordingSupported()).toBe(true);
    vi.stubGlobal('MediaRecorder', undefined);
    expect(isRecordingSupported()).toBe(false);
  });

  it('records, counts the seconds and hands over a File when stopped', async () => {
    const onFinish = vi.fn();
    const recorder = createRecorder(onFinish);

    await recorder.start();
    expect(recorder.isRecording.value).toBe(true);
    expect(FakeRecorder.instance.mimeType).toBe('audio/webm;codecs=opus');

    vi.advanceTimersByTime(3000);
    expect(recorder.seconds.value).toBe(3);

    recorder.stop();

    expect(recorder.isRecording.value).toBe(false);
    expect(track.stop).toHaveBeenCalled();
    const file = onFinish.mock.calls[0][0];
    expect(file).toBeInstanceOf(File);
    expect(file.name).toMatch(/^audio-.*\.webm$/);
    expect(file.type).toBe('audio/webm;codecs=opus');
  });

  it('hands over nothing when cancelled, and frees the microphone', async () => {
    const onFinish = vi.fn();
    const recorder = createRecorder(onFinish);

    await recorder.start();
    recorder.cancel();

    expect(onFinish).not.toHaveBeenCalled();
    expect(recorder.isRecording.value).toBe(false);
    expect(track.stop).toHaveBeenCalled();
  });

  it('stops by itself at the maximum length', async () => {
    const onFinish = vi.fn();
    const recorder = createRecorder(onFinish);

    await recorder.start();
    vi.advanceTimersByTime(600 * 1000);

    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(recorder.isRecording.value).toBe(false);
  });

  it('lets the caller handle a denied microphone', async () => {
    navigator.mediaDevices.getUserMedia.mockRejectedValue(
      Object.assign(new Error('denied'), { name: 'NotAllowedError' })
    );
    const recorder = createRecorder(vi.fn());

    await expect(recorder.start()).rejects.toMatchObject({
      name: 'NotAllowedError',
    });
    expect(recorder.isRecording.value).toBe(false);
  });
});
