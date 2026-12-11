# ALLChat: included in Captain::BaseTaskService so the reply editor's AI menu (fix spelling and
# grammar, tones, improve, suggest a reply, summarize and the follow-ups) is answered by Chip
# instead of OpenAI. See Chip::EditorAssistant.
module Chip::CaptainEditorTasks
  private

  # The editor menu only, as plain text: Chip cannot run Captain tools nor fill a JSON schema.
  def chip_editor_task?(feature:, schema:, tools:)
    feature == 'editor' && schema.nil? && tools.blank? && Chip::EditorAssistant.handles?(event_name)
  end

  def chip_editor_call(messages)
    response = Chip::EditorAssistant.new(task: event_name, messages: messages).perform
    return response unless build_follow_up_context? && response[:message].present?

    response.merge(follow_up_context: build_follow_up_context(messages, response))
  end
end
