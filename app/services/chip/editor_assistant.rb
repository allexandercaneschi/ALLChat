# ALLChat: Chip (the company's AI, see Chip::Client) answers the AI menu of the reply editor:
# fix spelling and grammar, change tone, improve the reply, suggest a reply, summarize the
# conversation and the follow-up requests made after any of them ("make it shorter").
#
# Captain::BaseTaskService builds the same prompts it would send to OpenAI and hands them here
# instead (see Chip::CaptainEditorTasks). The n8n flow "Chip - Editor" (POST <CHIP_N8N_URL>/editor) gets
# tarefa (the Captain operation, e.g. fix_spelling_grammar), instrucoes (the system prompt) and
# mensagens ([{ papel: 'user' | 'assistant', texto: }], the last one is what to answer) and answers
# { texto: }. Any failure comes back as { error: ... } in Portuguese, which the editor shows to the
# agent as an alert; the technical cause goes to the log.
#
# On whenever Chip is configured; ALLCHAT_CHIP_EDITOR=false sends the editor back to OpenAI.
class Chip::EditorAssistant
  SERVICE = 'editor'.freeze
  # Captain event names of the editor menu (Captain::RewriteService operations, SummaryService,
  # ReplySuggestionService and FollowUpService). Other Captain tasks keep using OpenAI.
  TASKS = %w[fix_spelling_grammar improve professional casual friendly confident straightforward
             summarize reply_suggestion follow_up].freeze

  pattr_initialize [:task!, :messages!]

  def self.handles?(task)
    TASKS.include?(task.to_s) && enabled?
  end

  def self.enabled?
    ENV.fetch('ALLCHAT_CHIP_EDITOR', 'true') != 'false' && Chip::Client.configured?
  end

  def perform
    return failure('A Chip não está configurada (Super Admin > Chip).', 'not configured') unless Chip::Client.configured?

    response = Chip::Client.new.post(SERVICE, tarefa: task.to_s, instrucoes: instructions, mensagens: conversation)
    return failure('A Chip não conseguiu responder agora. Tente de novo em instantes.', response[:error]) if response[:error]

    text = response['texto'].to_s.strip
    return failure('A Chip não devolveu nenhum texto. Tente de novo.', 'empty texto') if text.blank?

    { message: text, request_messages: messages }
  end

  private

  def failure(message, cause)
    Rails.logger.warn("[Chip::EditorAssistant] #{task}: #{cause}")
    { error: message }
  end

  def instructions
    messages.find { |m| m[:role].to_s == 'system' }&.dig(:content).to_s
  end

  def conversation
    messages.reject { |m| m[:role].to_s == 'system' }.map { |m| { papel: m[:role].to_s, texto: m[:content].to_s } }
  end
end
