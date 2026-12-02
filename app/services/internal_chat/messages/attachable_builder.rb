# Turns the uploaded files of a request into attachables for Active Storage, with the content type
# decided by the server (detected from the file content, never only from what the client declared).
# Validation of type, size and count stays in InternalChat::Message.
class InternalChat::Messages::AttachableBuilder
  def initialize(uploads)
    @uploads = Array(uploads)
  end

  def perform
    @uploads.map { |upload| build(upload) }
  end

  private

  def build(upload)
    io = upload.tempfile
    declared = bare_type(upload.content_type)
    detected = Marcel::MimeType.for(io, name: upload.original_filename, declared_type: declared)
    io.rewind
    { io: io, filename: upload.original_filename, content_type: final_type(declared, detected), identify: false }
  end

  # A browser recording is declared as audio/* but detected as a video container.
  def final_type(declared, detected)
    return declared if InternalChat::AttachmentRules::AMBIGUOUS_CONTAINERS.include?(detected) &&
                       InternalChat::AttachmentRules::AUDIO_TYPES.include?(declared)

    detected
  end

  # "audio/webm;codecs=opus" -> "audio/webm"
  def bare_type(content_type)
    content_type.to_s.split(';').first.to_s.strip.downcase.presence
  end
end
