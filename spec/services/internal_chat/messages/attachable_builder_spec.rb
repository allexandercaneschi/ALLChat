require 'rails_helper'

RSpec.describe InternalChat::Messages::AttachableBuilder do
  def upload(name, type, original_filename: name)
    Rack::Test::UploadedFile.new(Rails.root.join('spec/assets', name), type, original_filename: original_filename)
  end

  def content_type_of(uploaded)
    described_class.new([uploaded]).perform.first[:content_type]
  end

  it 'returns Active Storage attachables that keep the file name and skip a second detection' do
    attachable = described_class.new([upload('avatar.png', 'image/png')]).perform.first

    expect(attachable).to include(filename: 'avatar.png', content_type: 'image/png', identify: false)
    expect(attachable[:io].read(4)).to eq("\x89PNG".b)
  end

  it 'trusts the content of the file over what the client declared' do
    expect(content_type_of(upload('avatar.png', 'application/pdf', original_filename: 'fatura.pdf'))).to eq('image/png')
  end

  it 'keeps the audio type of a recording that is detected as a video container' do
    expect(content_type_of(upload('sample.mp4', 'audio/mp4;codecs=mp4a.40.2'))).to eq('audio/mp4')
  end

  it 'does not turn a real video into audio when the client does not say it is audio' do
    expect(content_type_of(upload('sample.mp4', 'video/mp4'))).to eq('video/mp4')
  end

  it 'does not accept an audio type for something that is not a media container' do
    expect(content_type_of(upload('sample.pdf', 'audio/webm'))).to eq('application/pdf')
  end
end
