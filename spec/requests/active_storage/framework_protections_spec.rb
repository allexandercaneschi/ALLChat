require 'rails_helper'

# ALLChat: these protections used to be local patches in config/initializers/active_storage.rb and
# are now built into Rails. The specs fail if a Rails upgrade or setting loses them.
RSpec.describe 'Active Storage protections provided by Rails', type: :request do
  describe 'proxy range requests' do
    let(:blob) { ActiveStorage::Blob.create_and_upload!(io: StringIO.new('0123456789'), filename: 'notes.txt', content_type: 'text/plain') }

    it 'serves a single range' do
      get rails_storage_proxy_path(blob), headers: { 'Range' => 'bytes=0-3' }

      expect(response).to have_http_status(:partial_content)
      expect(response.body).to eq('0123')
    end

    it 'rejects multiple ranges' do
      get rails_storage_proxy_path(blob), headers: { 'Range' => 'bytes=0-1,3-4' }

      expect(response).to have_http_status(:range_not_satisfiable)
    end
  end

  describe 'direct upload metadata' do
    let(:account) { create(:account) }
    let(:web_widget) { create(:channel_widget, account: account) }
    let(:contact) { create(:contact, account: account, email: nil) }
    let(:contact_inbox) { create(:contact_inbox, contact: contact, inbox: web_widget.inbox) }
    let(:token) { Widget::TokenService.new(payload: { source_id: contact_inbox.source_id, inbox_id: web_widget.inbox.id }).generate_token }

    it 'does not let the client set the internal metadata keys' do
      post api_v1_widget_direct_uploads_url,
           params: {
             website_token: web_widget.website_token,
             blob: {
               filename: 'avatar.png',
               byte_size: '1234',
               checksum: 'dsjbsdhbfif3874823mnsdbf',
               content_type: 'image/png',
               metadata: { analyzed: true, identified: true, composed: true, label: 'kept' }
             }
           },
           headers: { 'X-Auth-Token' => token }

      expect(response).to have_http_status(:success)
      metadata = ActiveStorage::Blob.order(:id).last.metadata
      expect(metadata.keys).to include('label')
      expect(metadata.keys).not_to include('analyzed', 'identified', 'composed')
    end
  end
end
