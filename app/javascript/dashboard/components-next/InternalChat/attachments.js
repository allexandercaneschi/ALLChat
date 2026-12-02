// ALLChat: attachments of the internal chat. The server decides what is accepted; these limits only
// warn early. Keep them in sync with InternalChat::AttachmentRules (app/models/internal_chat/attachment_rules.rb).
export const MAX_FILES = 5;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;
// A voice recording stops by itself at this length (about 3 MB in Opus).
export const MAX_RECORDING_SECONDS = 600;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const AUDIO_TYPES = [
  'audio/webm',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/vnd.wave',
];
const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
const DOCUMENT_TYPES = [
  'text/csv',
  'text/plain',
  'text/rtf',
  'application/json',
  'application/pdf',
  'application/rtf',
  'application/zip',
  'application/x-7z-compressed',
  'application/vnd.rar',
  'application/x-tar',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const ALLOWED_TYPES = [
  ...IMAGE_TYPES,
  ...AUDIO_TYPES,
  ...VIDEO_TYPES,
  ...DOCUMENT_TYPES,
];

export const ATTACHMENT_CATEGORIES = {
  IMAGE: 'image',
  AUDIO: 'audio',
  FILE: 'file',
};

// Value for the `accept` attribute of the file input.
export const ACCEPTED_FILE_TYPES = ALLOWED_TYPES.join(',');

// "audio/webm;codecs=opus" -> "audio/webm"
const bareType = type => (type || '').split(';')[0].trim().toLowerCase();

export const categoryOfType = type => {
  const bare = bareType(type);
  if (IMAGE_TYPES.includes(bare)) return ATTACHMENT_CATEGORIES.IMAGE;
  if (AUDIO_TYPES.includes(bare)) return ATTACHMENT_CATEGORIES.AUDIO;
  return ATTACHMENT_CATEGORIES.FILE;
};

export const formatFileSize = bytes => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// "75" -> "01:15"
export const formatDuration = totalSeconds => {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};

export const MAX_FILE_SIZE_MB = MAX_FILE_SIZE / (1024 * 1024);

// Splits the files a person chose, pasted or dropped into the ones that can go and the reasons for
// the ones that cannot. `pendingCount` is how many files are already waiting in the composer.
// Reasons: { reason: 'TOO_MANY' | 'TOO_LARGE' | 'TYPE', name }
export const sortFiles = (files, pendingCount = 0) => {
  const accepted = [];
  const rejected = [];
  files.forEach(file => {
    if (pendingCount + accepted.length >= MAX_FILES) {
      rejected.push({ reason: 'TOO_MANY', name: file.name });
    } else if (!ALLOWED_TYPES.includes(bareType(file.type))) {
      rejected.push({ reason: 'TYPE', name: file.name });
    } else if (file.size > MAX_FILE_SIZE) {
      rejected.push({ reason: 'TOO_LARGE', name: file.name });
    } else {
      accepted.push(file);
    }
  });
  return { accepted, rejected };
};

// Body of a message with files (multipart form). The server also reads `urgent` and the mentions as text.
export const buildMessageForm = ({
  content = '',
  urgent = false,
  mentioned_user_ids: mentionedUserIds = [],
  files = [],
}) => {
  const form = new FormData();
  form.append('content', content);
  form.append('urgent', String(urgent));
  mentionedUserIds.forEach(id => form.append('mentioned_user_ids[]', id));
  files.forEach(file => form.append('files[]', file, file.name));
  return form;
};

// Short text for places that only have room for a line (list of conversations, alerts) when the
// message has no text, only files. `t` is the i18n function.
export const describeAttachments = (message, t) => {
  const attachments = message.attachments || [];
  if (!attachments.length) return '';
  const onlyAudio = attachments.every(
    item => item.category === ATTACHMENT_CATEGORIES.AUDIO
  );
  return onlyAudio
    ? t('INTERNAL_CHAT.ATTACHMENTS.AUDIO_PREVIEW')
    : t('INTERNAL_CHAT.ATTACHMENTS.FILE_PREVIEW', {
        count: attachments.length,
      });
};

// What to show as the text of a message: its content or, when it has none, a summary of its files.
export const messagePreview = (message, t) =>
  message.content || describeAttachments(message, t);
