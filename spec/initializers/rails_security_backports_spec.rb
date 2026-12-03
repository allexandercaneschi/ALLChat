require 'rails_helper'

# Delete together with config/initializers/rails_security_backports.rb when moving to Rails 8.0.5.2.
RSpec.describe RailsSecurityBackports do
  describe 'safe_constantize (GHSA-8474-xrp6-wh69)' do
    def stub_load_error(constant_name)
      allow(ActiveSupport::Inflector).to receive(:constantize)
        .and_raise(LoadError.new("Unable to autoload constant #{constant_name}"))
    end

    it 'keeps resolving existing constants and ignoring unknown ones' do
      expect('RoomChannel'.safe_constantize).to eq(RoomChannel)
      expect('Nothing::HereChannel'.safe_constantize).to be_nil
    end

    it 'compares the constant name as literal text, not as a pattern' do
      stub_load_error('ExampleXChannel')

      expect { 'Example.Channel'.safe_constantize }.to raise_error(LoadError)
    end

    it 'does not compile a pattern chosen by the caller' do
      stub_load_error('Other')

      expect { '((('.safe_constantize }.to raise_error(LoadError)
    end

    it 'returns nil when the error is about the requested constant' do
      stub_load_error('Example.Channel')

      expect('Example.Channel::Nested'.safe_constantize).to be_nil
    end
  end

  describe 'Action Controller Live buffer (GHSA-rwvh-fw6r-pwvp)' do
    let(:stream) do
      response = ActionController::Live::Response.new
      response.request = ActionDispatch::Request.empty
      response.stream
    end
    let(:threads) { [] }

    around do |example|
      original_size = ActionController::Live::Buffer.queue_size
      ActionController::Live::Buffer.queue_size = 1
      example.run
    ensure
      ActionController::Live::Buffer.queue_size = original_size
    end

    after { threads.each(&:kill) }

    def in_thread(&)
      Thread.new(&).tap { |thread| threads << thread }
    end

    def read_all
      chunks = []
      reader = in_thread { stream.each { |chunk| chunks << chunk } }
      expect(reader.join(5)).to be_present
      chunks
    end

    it 'closes a full buffer without waiting for a reader and keeps the queued content' do
      stream.write('final')

      expect(in_thread { stream.close }.join(5)).to be_present
      expect(read_all).to eq(['final'])
    end

    it 'releases a writer blocked on a full buffer when the client goes away' do
      stream.write('queued')
      writer = in_thread do
        stream.write('blocked')
      rescue ActionController::Live::ClientDisconnected => e
        e
      end
      Timeout.timeout(5) { Thread.pass until writer.status == 'sleep' }

      stream.abort

      expect(writer.join(5)&.value).to be_a(ActionController::Live::ClientDisconnected)
    end

    it 'releases a reader waiting for content when the client goes away' do
      stream
      chunks = []
      reader = in_thread { stream.each { |chunk| chunks << chunk } }
      Timeout.timeout(5) { Thread.pass until reader.status == 'sleep' }

      stream.abort

      expect(reader.join(5)).to be_present
      expect(chunks).to be_empty
    end

    it 'discards late writes silently when disconnects are ignored' do
      stream.ignore_disconnect = true
      stream.abort

      expect { stream.write('late') }.not_to raise_error
    end
  end

  describe 'Active Storage analyzers' do
    it 'keeps only the libvips analyzer among the ones Rails ships' do
      expect(ActiveStorage.analyzers).to include(ActiveStorage::Analyzer::ImageAnalyzer::Vips)
      expect(ActiveStorage.analyzers.map(&:to_s)).not_to include(*described_class::UNUSED_ANALYZERS)
    end
  end
end
