# ALLChat: prepended to Captain::BaseTaskService so the reply editor's AI menu (fix spelling and
# grammar, tones, improve, suggest a reply, summarize and the follow-ups) is answered by Chip
# instead of OpenAI. See Chip::EditorAssistant. Every other Captain call goes on to OpenAI.
module Chip::CaptainEditorTasks
  private

  def make_api_call(messages:, model: nil, feature: nil, schema: nil, tools: [])
    return super unless captain_tasks_enabled? && chip_editor_task?(feature: feature, schema: schema, tools: tools)

    response = Chip::EditorAssistant.new(task: event_name, messages: messages).perform
    return response unless build_follow_up_context? && response[:message].present?

    response.merge(follow_up_context: build_follow_up_context(messages, response))
  end

  # The editor menu only, as plain text: Chip cannot run Captain tools nor fill a JSON schema.
  def chip_editor_task?(feature:, schema:, tools:)
    feature == 'editor' && schema.nil? && tools.blank? && Chip::EditorAssistant.handles?(event_name)
  end
end
