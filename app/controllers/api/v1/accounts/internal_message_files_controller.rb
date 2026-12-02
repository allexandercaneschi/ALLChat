# ALLChat: downloads one file of an internal chat message (the file id is the Active Storage attachment id
# listed in the message `attachments`). Separate from the messages controller because the file is streamed.
class Api::V1::Accounts::InternalMessageFilesController < Api::V1::Accounts::BaseController
  include InternalChat::FileServing

  def show
    channel = InternalChat::Channel.where(account: Current.account).find(params[:internal_channel_id])
    message = channel.messages.includes(files_attachments: :blob).find(params[:id])
    authorize message, :download?
    send_message_file(message)
  end
end
