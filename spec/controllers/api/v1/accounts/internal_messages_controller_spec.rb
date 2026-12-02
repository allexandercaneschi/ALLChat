require 'rails_helper'

RSpec.describe 'Internal chat messages API', type: :request do
  let(:account) { create(:account) }
  let(:ana) { create(:user, account: account, role: :agent) }
  let(:bruno) { create(:user, account: account, role: :agent) }
  let(:carla) { create(:user, account: account, role: :agent) }
  let(:administrator) { create(:user, account: account, role: :administrator) }
  let(:channel) { InternalChat::Channel.find_or_create_direct!(account, ana, bruno) }
  let(:path) { "/api/v1/accounts/#{account.id}/internal_chat/channels/#{channel.id}/messages" }

  describe 'GET /messages' do
    before do
      3.times { |index| InternalChat::Messages::CreateService.new(channel: channel, sender: bruno, content: "mensagem #{index}").perform }
    end

    it 'returns the messages in order' do
      get path, headers: ana.create_new_auth_token, as: :json

      expect(response).to have_http_status(:success)
      expect(response.parsed_body['payload'].pluck('content')).to eq(['mensagem 0', 'mensagem 1', 'mensagem 2'])
      expect(response.parsed_body['meta']['has_more']).to be(false)
    end

    it 'pages backwards with before_id' do
      newest_id = channel.messages.maximum(:id)

      get path, params: { limit: 1, before_id: newest_id }, headers: ana.create_new_auth_token, as: :json

      expect(response.parsed_body['payload'].pluck('content')).to eq(['mensagem 1'])
      expect(response.parsed_body['meta']['has_more']).to be(true)
    end

    it 'does not show a direct conversation to a third agent or to administrators' do
      [carla, administrator].each do |outsider|
        get path, headers: outsider.create_new_auth_token, as: :json

        expect(response).to have_http_status(:unauthorized)
      end
    end

    it 'does not find a channel from another account' do
      other_account = create(:account)
      other_user = create(:user, account: other_account)

      get "/api/v1/accounts/#{other_account.id}/internal_chat/channels/#{channel.id}/messages", headers: other_user.create_new_auth_token, as: :json

      expect(response).to have_http_status(:not_found)
    end
  end

  describe 'POST /messages' do
    it 'creates the message as the current agent' do
      post path, params: { content: 'oi Bruno' }, headers: ana.create_new_auth_token, as: :json

      expect(response).to have_http_status(:success)
      expect(response.parsed_body).to include('content' => 'oi Bruno', 'kind' => 'text')
      expect(response.parsed_body['sender']['id']).to eq(ana.id)
    end

    it 'ignores a sender_id sent by the client' do
      post path, params: { content: 'oi', sender_id: bruno.id }, headers: ana.create_new_auth_token, as: :json

      expect(response.parsed_body['sender']['id']).to eq(ana.id)
    end

    it 'rejects empty and oversized content' do
      post path, params: { content: '' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unprocessable_entity)

      post path, params: { content: 'a' * 5001 }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'refuses people outside the channel' do
      post path, params: { content: 'intruso' }, headers: carla.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unauthorized)
      expect(channel.messages.count).to eq(0)
    end

    it 'sends messages to the room of a team to its members only' do
      team = create(:team, account: account)
      [ana, bruno].each { |user| create(:team_member, team: team, user: user) }
      room = InternalChat::Channel.find_or_create_for_team!(account, team)
      room_path = "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages"

      post room_path, params: { content: 'time' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)

      post room_path, params: { content: 'intruso' }, headers: carla.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'urgent messages, mentions and the attention nudge' do
    it 'accepts an urgent message in a direct conversation' do
      post path, params: { content: 'caiu o servidor', urgent: true }, headers: ana.create_new_auth_token, as: :json

      expect(response.parsed_body).to include('urgent' => true)
    end

    it 'refuses an urgent message in a team room' do
      team = create(:team, account: account)
      [ana, bruno].each { |user| create(:team_member, team: team, user: user) }
      room = InternalChat::Channel.find_or_create_for_team!(account, team)

      post "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages", params: { content: 'agora', urgent: true },
                                                                                        headers: ana.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'keeps the mentions of members only' do
      post path, params: { content: '@bruno', mentioned_user_ids: [bruno.id, carla.id] }, headers: ana.create_new_auth_token, as: :json

      expect(response.parsed_body['mentioned_user_ids']).to eq([bruno.id])
    end

    it 'sends the attention nudge and blocks the next one with the time left' do
      post path, params: { kind: 'nudge' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)
      expect(response.parsed_body['kind']).to eq('nudge')

      post path, params: { kind: 'nudge' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:too_many_requests)
      expect(response.parsed_body['retry_after']).to be_between(1, 60)
    end

    it 'does not send help requests through the message endpoint' do
      post path, params: { kind: 'help_request', content: 'ajuda' }, headers: ana.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unprocessable_entity)
    end
  end

  describe 'taking and resolving a help request' do
    let(:team) { create(:team, account: account) }
    let(:room) { InternalChat::Channel.find_or_create_for_team!(account, team) }
    let(:conversation) { create(:conversation, account: account) }
    let(:help_request) do
      room.messages.create!(account: account, sender: ana, kind: :help_request, content: 'alguém sabe configurar o DNS?', conversation: conversation)
    end
    let(:claim_path) { "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages/#{help_request.id}/claim" }
    let(:resolve_path) { "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages/#{help_request.id}/resolve" }

    before do
      [ana, bruno, carla].each { |user| create(:team_member, team: team, user: user) }
      create(:inbox_member, inbox: conversation.inbox, user: bruno)
    end

    it 'lets a teammate take it, opens the direct conversation and joins the customer conversation as participant' do
      post claim_path, headers: bruno.create_new_auth_token, as: :json

      expect(response).to have_http_status(:success)
      expect(response.parsed_body['message']['claimed_by']['id']).to eq(bruno.id)
      expect(response.parsed_body['joined_conversation']).to be(true)
      expect(conversation.reload.conversation_participants.pluck(:user_id)).to include(bruno.id)
      expect(conversation.assignee_id).to be_nil
      direct = InternalChat::Channel.find(response.parsed_body['channel_id'])
      expect(direct.members).to contain_exactly(ana, bruno)
      expect(direct.messages.last.sender).to eq(bruno)
    end

    it 'does not fail when the person has no access to the inbox of the conversation, but does not join' do
      post claim_path, headers: carla.create_new_auth_token, as: :json

      expect(response).to have_http_status(:success)
      expect(response.parsed_body['joined_conversation']).to be(false)
    end

    it 'lets only the first person take it' do
      post claim_path, headers: bruno.create_new_auth_token, as: :json
      post claim_path, headers: carla.create_new_auth_token, as: :json

      expect(response).to have_http_status(:conflict)
    end

    it 'does not let the requester take their own request' do
      post claim_path, headers: ana.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unauthorized)
    end

    it 'does not let people outside the team take it' do
      outsider = create(:user, account: account, role: :agent)

      post claim_path, headers: outsider.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unauthorized)
    end

    it 'can be resolved by the requester or by who took it' do
      post claim_path, headers: bruno.create_new_auth_token, as: :json
      post resolve_path, headers: carla.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unauthorized)

      post resolve_path, headers: bruno.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)
      expect(response.parsed_body['resolved_at']).to be_present
    end
  end

  describe 'company room and posting policy' do
    let(:administrator) { create(:user, account: account, role: :administrator) }
    let(:room) { InternalChat::Channel.find_or_create_company_room!(account) }
    let(:room_path) { "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages" }

    before do
      [ana, bruno, carla]
      account.account_users.find_by(user: bruno).update!(supervisor: true)
    end

    it 'lets any user of the account read and write in the company room' do
      post room_path, params: { content: 'bom dia, pessoal' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)

      get room_path, headers: carla.create_new_auth_token, as: :json
      expect(response.parsed_body['payload'].pluck('content')).to eq(['bom dia, pessoal'])
    end

    it 'does not open the company room to someone from another account' do
      stranger = create(:user, account: create(:account))

      get room_path, headers: stranger.create_new_auth_token, as: :json

      expect(response).to have_http_status(:unauthorized)
    end

    it 'blocks agents and supervisors when the room is restricted to administrators, but still lets them read' do
      room.update!(posting_policy: :admins_only)

      [ana, bruno].each do |user|
        post room_path, params: { content: 'oi' }, headers: user.create_new_auth_token, as: :json
        expect(response).to have_http_status(:unauthorized)
      end
      post room_path, params: { content: 'aviso' }, headers: administrator.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)

      get room_path, headers: ana.create_new_auth_token, as: :json
      expect(response.parsed_body['payload'].pluck('content')).to eq(['aviso'])
    end

    it 'lets supervisors but not agents send when the room is restricted to administrators and supervisors' do
      room.update!(posting_policy: :admins_and_supervisors)

      post room_path, params: { content: 'do supervisor' }, headers: bruno.create_new_auth_token, as: :json
      expect(response).to have_http_status(:success)

      post room_path, params: { content: 'do agente' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unauthorized)
    end

    it 'applies the same rule to the room of a team' do
      team = create(:team, account: account)
      [ana, administrator].each { |user| create(:team_member, team: team, user: user) }
      team_room = InternalChat::Channel.find_or_create_for_team!(account, team)
      team_room.update!(posting_policy: :admins_only)
      team_path = "/api/v1/accounts/#{account.id}/internal_chat/channels/#{team_room.id}/messages"

      post team_path, params: { content: 'oi' }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unauthorized)

      post "/api/v1/accounts/#{account.id}/internal_chat/help_requests", params: { team_id: team.id, content: 'ajuda' },
                                                                         headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:unauthorized)
    end
  end

  describe 'files' do
    def upload(name, type, filename: name)
      Rack::Test::UploadedFile.new(Rails.root.join('spec/assets', name), type, original_filename: filename)
    end

    def send_files(files, user: ana, **params)
      post path, params: { files: files, **params }, headers: user.create_new_auth_token
    end

    it 'sends a message with only a file, and describes it without a link to the storage' do
      send_files([upload('avatar.png', 'image/png')])

      expect(response).to have_http_status(:success)
      expect(response.parsed_body['content']).to eq('')
      attachment = response.parsed_body['attachments'].first
      expect(attachment).to include('filename' => 'avatar.png', 'content_type' => 'image/png', 'category' => 'image')
      expect(response.body).not_to include('rails/active_storage')
      expect(channel.messages.last.files.count).to eq(1)
    end

    it 'sends text with several files, urgency and mentions coming as form text' do
      send_files([upload('sample.pdf', 'application/pdf'), upload('contacts.csv', 'text/csv')],
                 content: 'segue', urgent: 'true', mentioned_user_ids: [bruno.id])

      expect(response).to have_http_status(:success)
      expect(response.parsed_body).to include('content' => 'segue', 'urgent' => true, 'mentioned_user_ids' => [bruno.id])
      expect(response.parsed_body['attachments'].pluck('category')).to eq(%w[file file])
    end

    it 'sends a voice recording as audio' do
      send_files([upload('sample.mp4', 'audio/mp4;codecs=mp4a.40.2', filename: 'audio.m4a')])

      expect(response.parsed_body['attachments'].first).to include('content_type' => 'audio/mp4', 'category' => 'audio')
    end

    it 'accepts an installer' do
      installer = Rack::Test::UploadedFile.new(
        StringIO.new("MZ\x90\x00\x03\x00\x00\x00".b), 'application/x-msdownload', original_filename: 'instalador.exe'
      )

      send_files([installer])

      expect(response).to have_http_status(:success)
      expect(response.parsed_body['attachments'].first).to include('filename' => 'instalador.exe', 'category' => 'file')
    end

    it 'rejects a file over the size limit, with a readable error' do
      stub_const('InternalChat::AttachmentRules::MAX_FILE_SIZE', 10.kilobytes)

      send_files([upload('avatar.png', 'image/png')])

      expect(response).to have_http_status(:unprocessable_entity)
      expect(response.parsed_body['error']).to include('avatar.png', '10 KB')
      expect(channel.messages.count).to eq(0)
    end

    it 'rejects too many files' do
      send_files(Array.new(InternalChat::AttachmentRules::MAX_FILES + 1) { upload('avatar.png', 'image/png') })

      expect(response).to have_http_status(:unprocessable_entity)
    end

    it 'does not take files in a nudge or a plain text field' do
      send_files([upload('avatar.png', 'image/png')], kind: 'nudge')
      expect(response).to have_http_status(:bad_request)

      post path, params: { content: 'oi', files: ['texto'] }, headers: ana.create_new_auth_token, as: :json
      expect(response).to have_http_status(:bad_request)
    end

    it 'does not let someone outside the conversation send files' do
      send_files([upload('avatar.png', 'image/png')], user: carla)

      expect(response).to have_http_status(:unauthorized)
      expect(channel.messages.count).to eq(0)
    end

    it 'does not let an agent send files to a restricted room' do
      room = InternalChat::Channel.find_or_create_company_room!(account)
      room.update!(posting_policy: :admins_only)

      post "/api/v1/accounts/#{account.id}/internal_chat/channels/#{room.id}/messages",
           params: { files: [upload('avatar.png', 'image/png')] }, headers: ana.create_new_auth_token

      expect(response).to have_http_status(:unauthorized)
    end

    it 'lists the files of the messages when reading the conversation' do
      send_files([upload('avatar.png', 'image/png')])

      get path, headers: bruno.create_new_auth_token, as: :json

      expect(response.parsed_body['payload'].first['attachments'].first).to include('filename' => 'avatar.png')
    end

    it 'broadcasts the file description only to the members of the channel' do
      expect { send_files([upload('avatar.png', 'image/png')]) }
        .to have_enqueued_job(ActionCableBroadcastJob).with(
          contain_exactly(ana.pubsub_token, bruno.pubsub_token), 'internal_chat.message.created',
          hash_including(attachments: [hash_including(filename: 'avatar.png')])
        )
    end
  end

  describe 'GET /messages/:id/files/:file_id' do
    let(:message) do
      InternalChat::Messages::CreateService.new(
        channel: channel, sender: ana,
        files: [Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/avatar.png'), 'image/png'),
                Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/sample.pdf'), 'application/pdf')]
      ).perform
    end
    let(:image) { message.files.attachments.find { |item| item.blob.content_type == 'image/png' } }
    let(:document) { message.files.attachments.find { |item| item.blob.content_type == 'application/pdf' } }

    def download(file, user)
      get "#{path}/#{message.id}/files/#{file.id}", headers: user.create_new_auth_token
    end

    it 'sends the file to the people in the conversation, inline for images' do
      download(image, bruno)

      expect(response).to have_http_status(:success)
      expect(response.media_type).to eq('image/png')
      expect(response.headers['Content-Disposition']).to start_with('inline')
      expect(response.headers['Cache-Control']).to include('no-store')
      expect(response.body.b).to eq(Rails.root.join('spec/assets/avatar.png').binread)
    end

    it 'sends other files as a download' do
      download(document, ana)

      expect(response.headers['Content-Disposition']).to start_with('attachment')
      expect(response.headers['Content-Disposition']).to include('sample.pdf')
    end

    it 'never serves a page or script as something the browser would run' do
      page = Rack::Test::UploadedFile.new(StringIO.new('<html><script>alert(1)</script></html>'), 'text/html', original_filename: 'pagina.html')
      html_message = InternalChat::Messages::CreateService.new(channel: channel, sender: ana, files: [page]).perform

      get "#{path}/#{html_message.id}/files/#{html_message.files.attachments.first.id}", headers: bruno.create_new_auth_token

      expect(response.media_type).to eq('application/octet-stream')
      expect(response.headers['Content-Disposition']).to start_with('attachment')
    end

    describe 'direct download link' do
      def link_for(file, user)
        post "#{path}/#{message.id}/files/#{file.id}/link", headers: user.create_new_auth_token, as: :json
      end

      it 'gives a link that downloads the file with no login, always as a download' do
        link_for(image, bruno)

        expect(response).to have_http_status(:success)
        url = response.parsed_body['url']
        expect(url).to start_with('/api/v1/internal_chat/files?token=')

        get url

        expect(response).to have_http_status(:success)
        expect(response.headers['Content-Disposition']).to start_with('attachment')
        expect(response.headers['Cache-Control']).to include('no-store')
        expect(response.body.b).to eq(Rails.root.join('spec/assets/avatar.png').binread)
      end

      it 'does not give the link to anyone outside the conversation' do
        [carla, administrator].each do |outsider|
          link_for(image, outsider)

          expect(response).to have_http_status(:unauthorized)
        end
      end

      it 'requires a login to ask for the link' do
        post "#{path}/#{message.id}/files/#{image.id}/link", as: :json

        expect(response).to have_http_status(:unauthorized)
      end

      it 'does not give a link to a file of another message' do
        other = InternalChat::Messages::CreateService.new(
          channel: channel, sender: bruno, files: [Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/avatar.png'), 'image/png')]
        ).perform

        post "#{path}/#{message.id}/files/#{other.files.attachments.first.id}/link", headers: ana.create_new_auth_token, as: :json

        expect(response).to have_http_status(:not_found)
      end

      it 'stops working after a minute and does not take an altered link' do
        link_for(image, bruno)
        url = response.parsed_body['url']

        get "#{url}x"
        expect(response).to have_http_status(:not_found)

        travel_to(2.minutes.from_now) { get url }
        expect(response).to have_http_status(:not_found)
      end
    end

    it 'does not send the file to anyone else, not even an administrator' do
      [carla, administrator].each do |outsider|
        download(image, outsider)

        expect(response).to have_http_status(:unauthorized)
      end
    end

    it 'requires a login' do
      get "#{path}/#{message.id}/files/#{image.id}"

      expect(response).to have_http_status(:unauthorized)
    end

    it 'does not find a file of another message' do
      other = InternalChat::Messages::CreateService.new(
        channel: channel, sender: bruno, files: [Rack::Test::UploadedFile.new(Rails.root.join('spec/assets/avatar.png'), 'image/png')]
      ).perform

      get "#{path}/#{message.id}/files/#{other.files.attachments.first.id}", headers: ana.create_new_auth_token

      expect(response).to have_http_status(:not_found)
      expect(response.parsed_body['error']).to be_present
    end
  end
end
