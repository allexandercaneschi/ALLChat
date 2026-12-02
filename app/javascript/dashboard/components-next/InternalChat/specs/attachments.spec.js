import {
  ACCEPTED_FILE_TYPES,
  MAX_FILES,
  MAX_FILE_SIZE,
  buildMessageForm,
  categoryOfType,
  formatDuration,
  formatFileSize,
  messagePreview,
  sortFiles,
} from '../attachments';

const buildFile = (name, type, size = 100) => {
  const file = new File(['x'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('attachments helpers', () => {
  describe('categoryOfType', () => {
    it('separates images, audio and other files', () => {
      expect(categoryOfType('image/png')).toBe('image');
      expect(categoryOfType('audio/webm;codecs=opus')).toBe('audio');
      expect(categoryOfType('application/pdf')).toBe('file');
      expect(categoryOfType('video/mp4')).toBe('file');
      expect(categoryOfType('')).toBe('file');
    });
  });

  describe('sortFiles', () => {
    it('accepts allowed types within the limits', () => {
      const files = [
        buildFile('foto.png', 'image/png'),
        buildFile('audio.webm', 'audio/webm;codecs=opus'),
        buildFile('relatorio.pdf', 'application/pdf'),
      ];

      const { accepted, rejected } = sortFiles(files);

      expect(accepted).toEqual(files);
      expect(rejected).toEqual([]);
    });

    it('rejects types that are not allowed and files that are too large', () => {
      const { accepted, rejected } = sortFiles([
        buildFile('programa.exe', 'application/x-msdownload'),
        buildFile('semtipo', ''),
        buildFile('grande.pdf', 'application/pdf', MAX_FILE_SIZE + 1),
        buildFile('limite.pdf', 'application/pdf', MAX_FILE_SIZE),
      ]);

      expect(accepted.map(file => file.name)).toEqual(['limite.pdf']);
      expect(rejected).toEqual([
        { reason: 'TYPE', name: 'programa.exe' },
        { reason: 'TYPE', name: 'semtipo' },
        { reason: 'TOO_LARGE', name: 'grande.pdf' },
      ]);
    });

    it('counts the files already waiting against the limit', () => {
      const files = [
        buildFile('a.png', 'image/png'),
        buildFile('b.png', 'image/png'),
        buildFile('c.png', 'image/png'),
      ];

      const { accepted, rejected } = sortFiles(files, MAX_FILES - 2);

      expect(accepted.map(file => file.name)).toEqual(['a.png', 'b.png']);
      expect(rejected).toEqual([{ reason: 'TOO_MANY', name: 'c.png' }]);
    });

    it('lists the accepted types for the file picker', () => {
      expect(ACCEPTED_FILE_TYPES).toContain('image/png');
      expect(ACCEPTED_FILE_TYPES).toContain('audio/webm');
      expect(ACCEPTED_FILE_TYPES).not.toContain('application/x-msdownload');
    });
  });

  describe('buildMessageForm', () => {
    it('writes the fields the server reads from a multipart form', () => {
      const file = buildFile('foto.png', 'image/png');

      const form = buildMessageForm({
        content: 'segue',
        urgent: true,
        mentioned_user_ids: [2, 3],
        files: [file],
      });

      expect(form.get('content')).toBe('segue');
      expect(form.get('urgent')).toBe('true');
      expect(form.getAll('mentioned_user_ids[]')).toEqual(['2', '3']);
      expect(form.getAll('files[]')).toHaveLength(1);
      expect(form.get('files[]').name).toBe('foto.png');
    });

    it('sends an empty text when there are only files', () => {
      const form = buildMessageForm({ files: [] });

      expect(form.get('content')).toBe('');
      expect(form.get('urgent')).toBe('false');
    });
  });

  describe('formatting', () => {
    it('formats sizes', () => {
      expect(formatFileSize(500)).toBe('500 B');
      expect(formatFileSize(2048)).toBe('2 KB');
      expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB');
    });

    it('formats the recording time', () => {
      expect(formatDuration(0)).toBe('00:00');
      expect(formatDuration(75)).toBe('01:15');
      expect(formatDuration(600)).toBe('10:00');
    });
  });

  describe('messagePreview', () => {
    const t = (key, params) => `${key}${params ? JSON.stringify(params) : ''}`;

    it('prefers the text of the message', () => {
      const message = { content: 'oi', attachments: [{ category: 'image' }] };

      expect(messagePreview(message, t)).toBe('oi');
    });

    it('describes a message that only has files', () => {
      const voice = { content: '', attachments: [{ category: 'audio' }] };
      const mixed = {
        content: '',
        attachments: [{ category: 'audio' }, { category: 'file' }],
      };

      expect(messagePreview(voice, t)).toBe(
        'INTERNAL_CHAT.ATTACHMENTS.AUDIO_PREVIEW'
      );
      expect(messagePreview(mixed, t)).toBe(
        'INTERNAL_CHAT.ATTACHMENTS.FILE_PREVIEW{"count":2}'
      );
    });

    it('is empty for a message without text or files', () => {
      expect(messagePreview({ content: '' }, t)).toBe('');
    });
  });
});
