# ALLChat: a broadcast goes out from the team and notifies no one (see NotificationListener).
# The contact's answer is where the conversation starts for the team, so the inbox is told then.
# The assignee, if any, already gets the new message notification.
class Broadcasts::ReplyNotifier
  pattr_initialize [:conversation!]

  def perform
    return if conversation.pending?

    (conversation.inbox.members - [conversation.assignee]).each do |agent|
      NotificationBuilder.new(
        notification_type: 'conversation_creation', user: agent, account: conversation.account, primary_actor: conversation
      ).perform
    end
  end
end
