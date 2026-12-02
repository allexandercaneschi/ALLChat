# ALLChat: messages of an internal chat channel.
class Api::V1::Accounts::InternalMessagesController < Api::V1::Accounts::BaseController
  include InternalChat::FileServing

  rescue_from CustomExceptions::InternalChat::Error, with: :render_error_response
  # Same response as everywhere, plus `error` (a readable text) for the screen, as the other chat errors have.
  rescue_from ActiveRecord::RecordInvalid, with: :render_invalid_message
  rescue_from ActionController::BadRequest, with: :render_bad_request

  DEFAULT_PAGE_SIZE = 30
  MAX_PAGE_SIZE = 100
  # Help requests have their own endpoint.
  SENDABLE_KINDS = %w[text nudge].freeze

  before_action :fetch_channel
  before_action :fetch_message, only: [:claim, :resolve, :download]

  def index
    authorize InternalChat::Message.new(channel: @channel), :index?
    page_size = (params[:limit].presence || DEFAULT_PAGE_SIZE).to_i.clamp(1, MAX_PAGE_SIZE)
    messages = @channel.messages.includes(:sender, :claimed_by, files_attachments: :blob).order(id: :desc).limit(page_size + 1)
    messages = messages.where(id: ...params[:before_id].to_i) if params[:before_id].present?
    page = messages.to_a
    render json: { payload: page.first(page_size).reverse.map(&:push_event_data), meta: { has_more: page.size > page_size } }
  end

  def create
    authorize InternalChat::Message.new(channel: @channel), :create?
    message = InternalChat::Messages::CreateService.new(channel: @channel, sender: Current.user, **message_attributes).perform
    render json: message.push_event_data
  end

  # Downloads one file of a message (the file id is the Active Storage attachment id from `attachments`).
  def download
    authorize @message, :download?
    send_message_file(@message)
  end

  def claim
    authorize @message, :claim?
    result = InternalChat::HelpRequests::ClaimService.new(message: @message, user: Current.user).perform
    render json: { message: result[:message].push_event_data, channel_id: result[:channel].id, joined_conversation: result[:joined_conversation] }
  end

  def resolve
    authorize @message, :resolve?
    @message.resolve!
    InternalChat::Messages::CreateService.broadcast(@message, InternalChat::Messages::CreateService::MESSAGE_UPDATED_EVENT)
    render json: @message.push_event_data
  end

  private

  def fetch_channel
    @channel = InternalChat::Channel.where(account: Current.account).find(params[:internal_channel_id])
  end

  def fetch_message
    @message = @channel.messages.includes(files_attachments: :blob).find(params[:id])
  end

  def render_bad_request(exception)
    log_handled_error(exception)
    render json: { error: exception.message }, status: :bad_request
  end

  def render_invalid_message(exception)
    log_handled_error(exception)
    errors = exception.record.errors
    render json: { error: errors.map(&:message).join(' '), message: errors.full_messages.join(', '), attributes: errors.attribute_names },
           status: :unprocessable_entity
  end

  def message_attributes
    kind = params.fetch(:kind, 'text')
    raise ActionController::ParameterMissing, 'kind must be text or nudge' unless SENDABLE_KINDS.include?(kind)

    files = uploaded_files
    # `urgent` and `mentioned_user_ids` also come as text when the request is a multipart form (message with files).
    attributes = { kind: kind, urgent: ActiveModel::Type::Boolean.new.cast(params[:urgent]) == true,
                   mentioned_user_ids: Array(params[:mentioned_user_ids]).map(&:to_i), files: files }
    attributes[:content] = files.any? ? params[:content].to_s : params.require(:content) unless kind == 'nudge'
    attributes
  end

  # Files only come in text messages, as a multipart form (`files[]`).
  def uploaded_files
    files = Array(params[:files])
    return [] if files.empty?
    raise ActionController::BadRequest, 'files must be uploaded files' unless files.all?(ActionDispatch::Http::UploadedFile)
    raise ActionController::BadRequest, 'only text messages can have files' unless params.fetch(:kind, 'text') == 'text'

    files
  end
end
