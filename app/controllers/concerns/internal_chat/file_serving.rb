# ALLChat: sends an attachment of an internal chat message. The caller authorizes the request first
# (conversation members through the message policy, auditors through the audit policy).
#
# The file is sent by the application, not through a public Active Storage link, so every download
# goes through an authorization check. Only images and audio are shown inline; everything else is
# downloaded as an attachment.
module InternalChat::FileServing
  extend ActiveSupport::Concern

  private

  def send_message_file(message)
    attachment = message.files.attachments.find { |item| item.id == params[:file_id].to_i }
    return render json: { error: I18n.t('internal_chat.errors.file_not_found') }, status: :not_found if attachment.blank?

    blob = attachment.blob
    inline = InternalChat::AttachmentRules::INLINE_CATEGORIES.include?(InternalChat::AttachmentRules.category(blob.content_type))
    response.headers['Cache-Control'] = 'private, no-store'
    send_data blob.download, filename: blob.filename.to_s, type: blob.content_type, disposition: inline ? 'inline' : 'attachment'
  end
end
