# ALLChat: short-lived link to download a file of the internal chat straight to the disk.
#
# Downloading through the API (an authenticated request whose answer is a Blob) keeps the whole file in the
# browser memory, which fails with big files. So the screen first asks for a link, through the normal
# authenticated endpoint (which checks the permission and writes the audit log), and then lets the browser
# download that link, which streams the file to the disk.
#
# The link carries no session: whoever has it can download that one file until it expires, so it lives only
# a minute and is never shown to the person.
module InternalChat::FileLink
  EXPIRES_IN = 1.minute
  PURPOSE = 'internal_chat_file'.freeze

  def self.generate(attachment)
    Rails.application.message_verifier(PURPOSE).generate(attachment.id, purpose: PURPOSE, expires_in: EXPIRES_IN)
  end

  # The attachment the token was issued for, or nil when the token is invalid, altered or expired (or when
  # the file was deleted meanwhile).
  def self.find_attachment(token)
    id = Rails.application.message_verifier(PURPOSE).verified(token.to_s, purpose: PURPOSE)
    return if id.blank?

    ActiveStorage::Attachment.includes(:blob).find_by(id: id, record_type: 'InternalChat::Message', name: 'files')
  end
end
