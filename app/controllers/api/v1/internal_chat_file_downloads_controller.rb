# ALLChat: downloads a file of the internal chat with the short-lived link the authenticated endpoints give
# (InternalChat::FileLink). It carries no session: the link itself is the permission, and it expires in a minute.
# Always an attachment, so the browser saves the file to the disk instead of opening it.
class Api::V1::InternalChatFileDownloadsController < ApplicationController
  include InternalChat::FileServing

  skip_before_action :authenticate_user!, raise: false
  skip_before_action :set_current_user

  def show
    attachment = InternalChat::FileLink.find_attachment(params[:token])
    return render_file_not_found if attachment.blank?

    send_attachment(attachment, download: true)
  end
end
