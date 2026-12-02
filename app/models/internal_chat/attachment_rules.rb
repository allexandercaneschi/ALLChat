# ALLChat: what the internal chat accepts as an attachment. The server is the one that decides: the
# web client mirrors these limits only to warn early (keep them in sync with
# `app/javascript/dashboard/components-next/InternalChat/attachments.js`).
#
# Any file type is accepted (installers, disk images, archives...). It is safe because a file is never
# served by its own rules: only images and audio are opened inline, everything else is a download, and Active
# Storage serves the types a browser could run (HTML, SVG, XML, JavaScript) as plain binary.
#
# The infrastructure in front of the application (proxy body size, upload timeout) has to allow the
# biggest file: see docs/chat-interno.md.
module InternalChat::AttachmentRules
  MAX_FILES = 50
  MAX_FILE_SIZE = 10.gigabytes

  IMAGE_TYPES = %w[image/png image/jpeg image/gif image/webp].freeze
  AUDIO_TYPES = %w[
    audio/webm audio/ogg audio/opus audio/mp4 audio/x-m4a audio/aac audio/mpeg audio/mp3 audio/wav audio/x-wav audio/vnd.wave
  ].freeze

  # Containers that look the same for an audio and a video file. A voice recording made by the browser
  # (MediaRecorder) is detected as video/webm or video/mp4, so the audio type the client declared wins,
  # but only when the detected type is one of these.
  AMBIGUOUS_CONTAINERS = %w[video/webm video/mp4 video/ogg application/ogg].freeze

  # Types that are shown inline (image and audio players). Everything else is downloaded.
  INLINE_CATEGORIES = %w[image audio].freeze

  # image, audio or file (anything else is downloaded).
  def self.category(content_type)
    return 'image' if IMAGE_TYPES.include?(content_type.to_s)
    return 'audio' if AUDIO_TYPES.include?(content_type.to_s)

    'file'
  end
end
