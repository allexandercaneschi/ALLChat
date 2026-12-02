require 'rails_helper'

RSpec.describe InternalChat::FileLink do
  let(:account) { create(:account) }
  let(:ana) { create(:user, account: account, role: :agent) }
  let(:bruno) { create(:user, account: account, role: :agent) }
  let(:channel) { InternalChat::Channel.find_or_create_direct!(account, ana, bruno) }
  let(:message) do
    InternalChat::Messages::CreateService.new(
      channel: channel, sender: ana, files: [Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/avatar.png'), 'image/png')]
    ).perform
  end
  let(:attachment) { message.files.attachments.first }

  it 'finds the file the link was issued for' do
    expect(described_class.find_attachment(described_class.generate(attachment))).to eq(attachment)
  end

  it 'expires after a minute' do
    token = described_class.generate(attachment)

    travel_to(59.seconds.from_now) { expect(described_class.find_attachment(token)).to eq(attachment) }
    travel_to(61.seconds.from_now) { expect(described_class.find_attachment(token)).to be_nil }
  end

  it 'does not accept an altered, empty or foreign token' do
    token = described_class.generate(attachment)
    other_purpose = Rails.application.message_verifier('other').generate(attachment.id, purpose: 'other')

    [token.reverse, "#{token}x", '', nil, other_purpose].each do |invalid|
      expect(described_class.find_attachment(invalid)).to be_nil
    end
  end

  it 'only serves files of internal chat messages' do
    contact = create(:contact, account: account)
    contact.avatar.attach(io: Rails.root.join('spec/assets/avatar.png').open, filename: 'avatar.png', content_type: 'image/png')
    other = contact.avatar_attachment

    expect(described_class.find_attachment(described_class.generate(other))).to be_nil
  end

  it 'does not find a file that was deleted meanwhile' do
    token = described_class.generate(attachment)
    attachment.destroy!

    expect(described_class.find_attachment(token)).to be_nil
  end
end
