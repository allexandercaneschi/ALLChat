# ALLChat: download of a file of an audited conversation. Each download is written to the audit log.
# Separate from the audits controller because the file is streamed.
class Api::V1::Accounts::InternalAuditFilesController < Api::V1::Accounts::BaseController
  include InternalChat::FileServing

  def show
    channel = InternalChat::Channel.auditable_by(Current.user, Current.account_user, Current.account).find(params[:id])
    authorize channel, :show?, policy_class: InternalChat::AuditPolicy
    message = channel.messages.includes(files_attachments: :blob).find(params[:message_id])
    InternalChat::AuditLog.create!(account: Current.account, auditor: Current.user, channel: channel, action: 'read_file')
    send_message_file(message)
  end
end
