import { onScopeDispose, ref } from 'vue';
import { MAX_RECORDING_SECONDS } from './attachments';

// ALLChat: records a voice message with the microphone (MediaRecorder). The result is a File that goes
// through the same path as any other attachment.
// Formats in order of preference: Chrome and Firefox record WebM/Ogg with Opus, Safari records MP4.
const FORMATS = [
  { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
  { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
  { mimeType: 'audio/mp4', extension: 'm4a' },
];
const EXTENSIONS = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
};

export const isRecordingSupported = () =>
  typeof window !== 'undefined' &&
  typeof window.MediaRecorder !== 'undefined' &&
  !!navigator.mediaDevices?.getUserMedia;

const pickFormat = () =>
  FORMATS.find(format => MediaRecorder.isTypeSupported?.(format.mimeType));

const buildFile = (chunks, mimeType) => {
  const bare = mimeType.split(';')[0];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return new File(chunks, `audio-${stamp}.${EXTENSIONS[bare] || 'webm'}`, {
    type: mimeType,
  });
};

// onFinish receives the recorded File when the recording ends (by stop() or by reaching the maximum
// length). A cancelled recording produces nothing.
export const useVoiceRecorder = ({ onFinish }) => {
  const isRecording = ref(false);
  const seconds = ref(0);
  let recorder = null;
  let stream = null;
  let chunks = [];
  let timer = null;
  let cancelled = false;

  const release = () => {
    clearInterval(timer);
    timer = null;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    recorder = null;
    isRecording.value = false;
  };

  const stop = () => {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  };

  const cancel = () => {
    cancelled = true;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else release();
  };

  const finish = mimeType => {
    const file =
      cancelled || !chunks.length ? null : buildFile(chunks, mimeType);
    release();
    if (file) onFinish(file);
  };

  // Throws when the microphone is not allowed or not available (the caller shows the message).
  const start = async () => {
    if (isRecording.value) return;
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    cancelled = false;
    seconds.value = 0;
    const format = pickFormat();
    recorder = new MediaRecorder(
      stream,
      format ? { mimeType: format.mimeType } : undefined
    );
    const mimeType = recorder.mimeType || format?.mimeType || 'audio/webm';
    recorder.addEventListener('dataavailable', event => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener('stop', () => finish(mimeType));
    recorder.start();
    isRecording.value = true;
    timer = setInterval(() => {
      seconds.value += 1;
      if (seconds.value >= MAX_RECORDING_SECONDS) stop();
    }, 1000);
  };

  onScopeDispose(cancel);

  return { isRecording, seconds, start, stop, cancel };
};
