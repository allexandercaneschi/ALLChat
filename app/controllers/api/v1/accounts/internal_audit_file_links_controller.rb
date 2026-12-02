# ALLChat: gives an auditor a short-lived link to download one file of an audited conversation (see
# InternalChat::FileLink). Each link is written to the audit log, as a download is.
class Api::V1::Accounts::InternalAuditFileLinksController < Api::V1::Accounts::BaseController
  include InternalChat::FileLookup

  def create
    channel = InternalChat::Channel.auditable_by(Current.user, Current.account_user, Current.account).find(params[:id])
    authorize channel, :show?, policy_class: InternalChat::AuditPolicy
    message = channel.messages.includes(files_attachments: :blob).find(params[:message_id])
    attachment = find_message_attachment(message)
    return render_file_not_found if attachment.blank?

    InternalChat::AuditLog.create!(account: Current.account, auditor: Current.user, channel: channel, action: 'read_file')
    render_file_link(attachment)
  end
end
