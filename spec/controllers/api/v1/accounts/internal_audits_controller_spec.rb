require 'rails_helper'

RSpec.describe 'Internal chat audit API', type: :request do
  let(:account) { create(:account) }
  let(:administrator) { create(:user, account: account, role: :administrator) }
  let(:supervisor) { create(:user, account: account, role: :agent) }
  let(:agent) { create(:user, account: account, role: :agent) }
  let(:ana) { create(:user, account: account, role: :agent) }
  let(:bruno) { create(:user, account: account, role: :agent) }
  let(:team) { create(:team, account: account) }
  let(:direct) { InternalChat::Channel.find_or_create_direct!(account, ana, bruno) }
  let(:path) { "/api/v1/accounts/#{account.id}/internal_chat/audit" }

  before do
    account.account_users.find_by(user: supervisor).update!(supervisor: true)
    create(:team_member, team: team, user: supervisor)
    InternalChat::Messages::CreateService.new(channel: direct, sender: ana, content: 'segredo da conversa').perform
  end

  it 'lets an administrator list and read any conversation, and records each read' do
    get path, headers: administrator.create_new_auth_token, as: :json
    expect(response.parsed_body['payload'].pluck('id')).to eq([direct.id])
    expect(response.parsed_body['payload'].first['participants'].pluck('id')).to contain_exactly(ana.id, bruno.id)

    expect { get "#{path}/#{direct.id}", headers: administrator.create_new_auth_token, as: :json }.to change(InternalChat::AuditLog, :count).by(1)
    expect(response.parsed_body['payload'].pluck('content')).to eq(['segredo da conversa'])
    log = InternalChat::AuditLog.last
    expect(log).to have_attributes(auditor_id: administrator.id, channel_id: direct.id, action: 'read_messages')
  end

  it 'does not show a supervisor conversations of people outside their teams' do
    get path, headers: supervisor.create_new_auth_token, as: :json
    expect(response.parsed_body['payload']).to eq([])

    get "#{path}/#{direct.id}", headers: supervisor.create_new_auth_token, as: :json
    expect(response).to have_http_status(:not_found)
    expect(InternalChat::AuditLog.count).to eq(0)
  end

  it 'shows a supervisor the direct conversations of their team members and the team room' do
    create(:team_member, team: team, user: ana)
    room = InternalChat::Channel.find_or_create_for_team!(account, team)

    get path, headers: supervisor.create_new_auth_token, as: :json

    expect(response.parsed_body['payload'].pluck('id')).to contain_exactly(direct.id, room.id)
  end

  it 'refuses agents' do
    get path, headers: agent.create_new_auth_token, as: :json
    expect(response).to have_http_status(:unauthorized)

    get "#{path}/#{direct.id}", headers: agent.create_new_auth_token, as: :json
    expect(response).to have_http_status(:not_found)
  end

  describe 'files' do
    let!(:message) do
      InternalChat::Messages::CreateService.new(
        channel: direct, sender: ana, files: [Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/avatar.png'), 'image/png')]
      ).perform
    end
    let(:file_path) { "#{path}/#{direct.id}/messages/#{message.id}/files/#{message.files.attachments.first.id}" }

    it 'lists the files of the conversation for an administrator' do
      get "#{path}/#{direct.id}", headers: administrator.create_new_auth_token, as: :json

      expect(response.parsed_body['payload'].last['attachments'].first).to include('filename' => 'avatar.png')
    end

    it 'sends the file to an administrator and records the download' do
      expect { get file_path, headers: administrator.create_new_auth_token }.to change(InternalChat::AuditLog, :count).by(1)

      expect(response).to have_http_status(:success)
      expect(response.media_type).to eq('image/png')
      expect(InternalChat::AuditLog.last).to have_attributes(auditor_id: administrator.id, channel_id: direct.id, action: 'read_file')
    end

    it 'gives an administrator a link to download the file, and records it' do
      expect do
        post "#{file_path}/link", headers: administrator.create_new_auth_token, as: :json
      end.to change(InternalChat::AuditLog, :count).by(1)

      expect(InternalChat::AuditLog.last).to have_attributes(auditor_id: administrator.id, channel_id: direct.id, action: 'read_file')

      expect { get response.parsed_body['url'] }.not_to change(InternalChat::AuditLog, :count)
      expect(response).to have_http_status(:success)
      expect(response.headers['Content-Disposition']).to start_with('attachment')
    end

    it 'does not give the link to an agent or to a supervisor outside the teams' do
      [agent, supervisor].each do |user|
        expect { post "#{file_path}/link", headers: user.create_new_auth_token, as: :json }.not_to change(InternalChat::AuditLog, :count)

        expect(response).to have_http_status(:not_found).or have_http_status(:unauthorized)
      end
    end

    it 'does not send the file to a supervisor outside the teams of the conversation' do
      expect { get file_path, headers: supervisor.create_new_auth_token }.not_to change(InternalChat::AuditLog, :count)

      expect(response).to have_http_status(:not_found)
    end

    it 'does not send the file to an agent' do
      get file_path, headers: agent.create_new_auth_token

      expect(response).to have_http_status(:not_found).or have_http_status(:unauthorized)
    end
  end
end
