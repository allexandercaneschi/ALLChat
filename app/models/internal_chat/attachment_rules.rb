# ALLChat: what the internal chat accepts as an attachment. The server is the one that decides: the
# web client mirrors these limits only to warn early (keep them in sync with
# `app/javascript/dashboard/components-next/InternalChat/attachments.js`).
module InternalChat::AttachmentRules
  MAX_FILES = 5
  MAX_FILE_SIZE = 25.megabytes

  IMAGE_TYPES = %w[image/png image/jpeg image/gif image/webp].freeze
  AUDIO_TYPES = %w[
    audio/webm audio/ogg audio/opus audio/mp4 audio/x-m4a audio/aac audio/mpeg audio/mp3 audio/wav audio/x-wav audio/vnd.wave
  ].freeze
  VIDEO_TYPES = %w[video/mp4 video/webm video/quicktime].freeze
  DOCUMENT_TYPES = %w[
    text/csv text/plain text/rtf
    application/json application/pdf application/rtf
    application/zip application/x-7z-compressed application/vnd.rar application/x-tar
    application/msword application/vnd.ms-excel application/vnd.ms-powerpoint
    application/vnd.oasis.opendocument.text application/vnd.oasis.opendocument.spreadsheet
    application/vnd.openxmlformats-officedocument.presentationml.presentation
    application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
    application/vnd.openxmlformats-officedocument.wordprocessingml.document
  ].freeze
  ALLOWED_TYPES = (IMAGE_TYPES + AUDIO_TYPES + VIDEO_TYPES + DOCUMENT_TYPES).freeze

  # Containers that look the same for an audio and a video file. A voice recording made by the browser
  # (MediaRecorder) is detected as video/webm or video/mp4, so the audio type the client declared wins,
  # but only when the detected type is one of these.
  AMBIGUOUS_CONTAINERS = %w[video/webm video/mp4 video/ogg application/ogg].freeze

  # Types that are safe to show inline (image and audio players). Everything else is downloaded.
  INLINE_CATEGORIES = %w[image audio].freeze

  def self.allowed?(content_type)
    ALLOWED_TYPES.include?(content_type.to_s)
  end

  # image, audio or file (video and documents are downloaded).
  def self.category(content_type)
    return 'image' if IMAGE_TYPES.include?(content_type.to_s)
    return 'audio' if AUDIO_TYPES.include?(content_type.to_s)

    'file'
  end
end
