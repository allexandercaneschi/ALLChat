# ALLChat: gives a short-lived link to download one file of an internal chat message straight to the disk
# (see InternalChat::FileLink). The permission is the same as for reading the message.
class Api::V1::Accounts::InternalMessageFileLinksController < Api::V1::Accounts::BaseController
  include InternalChat::FileLookup

  def create
    channel = InternalChat::Channel.where(account: Current.account).find(params[:internal_channel_id])
    message = channel.messages.includes(files_attachments: :blob).find(params[:id])
    authorize message, :download?
    attachment = find_message_attachment(message)
    return render_file_not_found if attachment.blank?

    render_file_link(attachment)
  end
end
