# ALLChat: sends an attachment of an internal chat message. The caller authorizes the request first
# (conversation members through the message policy, auditors through the audit policy, or a short-lived
# link issued after one of those).
#
# The file is sent by the application, not through a public Active Storage link, so every download
# goes through an authorization check. It is streamed in chunks (installers can be gigabytes), which
# runs the action in its own thread (ActionController::Live): include this only in controllers that do
# nothing but serve a file. Only images and audio are shown inline; everything else is downloaded as an
# attachment, and Active Storage serves the types a browser could run as plain binary.
module InternalChat::FileServing
  extend ActiveSupport::Concern
  include ActiveStorage::Streaming
  include InternalChat::FileLookup

  private

  def send_message_file(message)
    attachment = find_message_attachment(message)
    return render_file_not_found if attachment.blank?

    send_attachment(attachment)
  end

  # `download: true` never shows the file inline, even an image.
  def send_attachment(attachment, download: false)
    blob = attachment.blob
    inline = InternalChat::AttachmentRules::INLINE_CATEGORIES.include?(InternalChat::AttachmentRules.category(blob.content_type))
    response.headers['Cache-Control'] = 'private, no-store'
    send_blob_stream blob, disposition: inline && !download ? 'inline' : 'attachment'
  end
end
