require 'rails_helper'

RSpec.describe Chip::EditorAssistant do
  let(:messages) do
    [
      { role: 'system', content: 'Corrija a ortografia.' },
      { role: 'user', content: 'ola, seu chamado foi aberto' }
    ]
  end
  let(:service) { described_class.new(task: 'fix_spelling_grammar', messages: messages) }
  let(:chip_url) { 'https://n8n.example.com/webhook/chip/editor' }
  let(:json) { { 'Content-Type' => 'application/json' } }

  context 'when Chip is configured' do
    before do
      create(:installation_config, name: 'CHIP_N8N_URL', value: 'https://n8n.example.com/webhook/chip')
      create(:installation_config, name: 'CHIP_N8N_TOKEN', value: 'chip-token')
    end

    it 'sends the task, the instructions and the messages and returns the text' do
      stub = stub_request(:post, chip_url)
             .with(headers: { 'X-Chip-Token' => 'chip-token' },
                   body: { tarefa: 'fix_spelling_grammar', instrucoes: 'Corrija a ortografia.',
                           mensagens: [{ papel: 'user', texto: 'ola, seu chamado foi aberto' }] }.to_json)
             .to_return(status: 200, body: { texto: " Olá, seu chamado foi aberto.\n" }.to_json, headers: json)

      expect(service.perform).to eq({ message: 'Olá, seu chamado foi aberto.', request_messages: messages })
      expect(stub).to have_been_requested
    end

    it 'shows the agent a message in Portuguese when the flow fails' do
      stub_request(:post, chip_url).to_return(status: 503)

      expect(service.perform).to eq({ error: 'A Chip não conseguiu responder agora. Tente de novo em instantes.' })
    end

    it 'reports an empty answer as an error' do
      stub_request(:post, chip_url).to_return(status: 200, body: { texto: '  ' }.to_json, headers: json)

      expect(service.perform[:error]).to include('nenhum texto')
    end

    it 'handles the editor tasks and nothing else' do
      expect(described_class.handles?('fix_spelling_grammar')).to be true
      expect(described_class.handles?('follow_up')).to be true
      expect(described_class.handles?('csat_utility_analysis')).to be false
    end

    it 'can be switched off with ALLCHAT_CHIP_EDITOR=false' do
      with_modified_env ALLCHAT_CHIP_EDITOR: 'false' do
        expect(described_class.handles?('improve')).to be false
      end
    end
  end

  it 'is off and reports an error when Chip is not configured' do
    expect(described_class.handles?('improve')).to be false
    expect(service.perform[:error]).to include('não está configurada')
  end

  # The reply editor's AI menu goes from Captain::BaseTaskService to Chip instead of OpenAI.
  describe 'Captain editor tasks' do
    let(:account) { create(:account) }
    let(:conversation) { create(:conversation, account: account) }

    before do
      create(:installation_config, name: 'CHIP_N8N_URL', value: 'https://n8n.example.com/webhook/chip')
      create(:installation_config, name: 'CHIP_N8N_TOKEN', value: 'chip-token')
      InstallationConfig.where(name: 'CAPTAIN_OPEN_AI_API_KEY').destroy_all
      allow(account).to receive(:feature_enabled?).and_call_original
      allow(account).to receive(:feature_enabled?).with('captain_tasks').and_return(true)
      allow(Llm::Config).to receive(:with_api_key)
    end

    def rewrite(operation, content = 'ola tudo bem')
      Captain::RewriteService.new(account: account, content: content, operation: operation,
                                  conversation_display_id: conversation.display_id).perform
    end

    def chip_answers(texto, body = nil)
      stub = stub_request(:post, chip_url)
      stub = stub.with(body: hash_including(body)) if body
      stub.to_return(status: 200, body: { texto: texto }.to_json, headers: json)
    end

    it 'fixes spelling with Chip, without an OpenAI key, and keeps the follow-up context' do
      stub = chip_answers('Olá, tudo bem?', tarefa: 'fix_spelling_grammar', mensagens: [{ papel: 'user', texto: 'ola tudo bem' }])

      result = rewrite('fix_spelling_grammar')

      expect(stub).to have_been_requested
      expect(result[:message]).to eq('Olá, tudo bem?')
      expect(result[:follow_up_context]).to include(event_name: 'fix_spelling_grammar', last_response: 'Olá, tudo bem?')
      expect(Llm::Config).not_to have_received(:with_api_key)
    end

    it 'sends the tone prompt as the instructions' do
      stub = chip_answers('Prezado cliente', tarefa: 'professional')

      expect(rewrite('professional')[:message]).to eq('Prezado cliente')
      expect(stub).to have_been_requested
      expect(a_request(:post, chip_url).with { |req| JSON.parse(req.body)['instrucoes'].include?('Formal, polished') }).to have_been_made
    end

    it 'answers a follow-up request with the whole exchange' do
      stub = chip_answers('Olá!', tarefa: 'follow_up')
      context = { 'event_name' => 'improve', 'original_context' => 'ola', 'last_response' => 'Olá, tudo bem?', 'conversation_history' => [] }

      result = Captain::FollowUpService.new(account: account, follow_up_context: context, user_message: 'mais curto',
                                            conversation_display_id: conversation.display_id).perform

      expect(stub).to have_been_requested
      expect(a_request(:post, chip_url).with { |req| JSON.parse(req.body)['mensagens'].pluck('papel') == %w[user assistant user] })
        .to have_been_made
      expect(result[:message]).to eq('Olá!')
      expect(result[:follow_up_context]['conversation_history'].length).to eq(2)
    end

    it 'passes a Chip failure on to the editor' do
      stub_request(:post, chip_url).to_return(status: 500)

      expect(rewrite('improve')[:error]).to include('A Chip não conseguiu responder')
    end

    it 'keeps the other Captain tasks on OpenAI' do
      result = Captain::CsatUtilityAnalysisService.new(account: account, message: 'Avalie o atendimento').perform

      expect(result[:error]).to eq(I18n.t('captain.api_key_missing'))
      expect(a_request(:post, chip_url)).not_to have_been_made
    end

    it 'goes back to OpenAI with ALLCHAT_CHIP_EDITOR=false' do
      with_modified_env ALLCHAT_CHIP_EDITOR: 'false' do
        expect(rewrite('fix_spelling_grammar')[:error]).to eq(I18n.t('captain.api_key_missing'))
      end
      expect(a_request(:post, chip_url)).not_to have_been_made
    end

    it 'does nothing when captain_tasks is off on the account' do
      allow(account).to receive(:feature_enabled?).with('captain_tasks').and_return(false)

      expect(rewrite('fix_spelling_grammar')).to have_key(:error)
      expect(a_request(:post, chip_url)).not_to have_been_made
    end
  end
end
