# ALLChat: finds the file of an internal chat message the request asks for, and answers when it does not exist.
module InternalChat::FileLookup
  extend ActiveSupport::Concern

  private

  # The file id is the Active Storage attachment id listed in the message `attachments`.
  def find_message_attachment(message)
    message.files.attachments.find { |item| item.id == params[:file_id].to_i }
  end

  def render_file_not_found
    render json: { error: I18n.t('internal_chat.errors.file_not_found') }, status: :not_found
  end

  # Link for the browser to download the file straight to the disk, valid for a short time.
  def render_file_link(attachment)
    token = InternalChat::FileLink.generate(attachment)
    render json: { url: api_v1_internal_chat_file_download_path(token: token), expires_in: InternalChat::FileLink::EXPIRES_IN.to_i }
  end
end
