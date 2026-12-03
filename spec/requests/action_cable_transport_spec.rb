require 'rails_helper'
require 'puma/server'
require 'websocket/driver'

# Channel specs stub the connection, so nothing else exercises the real transport:
# Puma socket hijack -> Rack env -> Action Cable -> websocket-driver.
RSpec.describe 'Action Cable WebSocket transport', type: :request do
  let(:puma) { Puma::Server.new(ActionCable.server, nil, log_writer: Puma::LogWriter.null) }
  let(:port) { puma.add_tcp_listener('127.0.0.1', 0).addr[1] }
  let(:socket) { TCPSocket.new('127.0.0.1', port) }
  # websocket-driver client drivers only need an object that responds to #url and #write
  let(:transport) do
    Struct.new(:url, :io) do
      def write(data)
        io.write(data)
      end
    end.new("ws://127.0.0.1:#{port}/cable", socket)
  end
  let(:driver) { WebSocket::Driver.client(transport, protocols: ['actioncable-v1-json']) }
  let(:events) { [] }

  before do
    port
    puma.run
    driver.on(:message) { |event| events << JSON.parse(event.data)['type'] }
    driver.on(:close) { events << 'closed' }
  end

  after do
    socket.close
    ActionCable.server.restart
    puma.stop(true)
  end

  def read_until(type)
    Timeout.timeout(10) { driver.parse(socket.readpartial(4096)) until events.include?(type) }
  end

  it 'completes the handshake and exchanges frames in both directions' do
    driver.start
    read_until('welcome')
    expect(driver.protocol).to eq('actioncable-v1-json')

    # The close frame is masked by the client, so the reply proves the server parsed it
    driver.close
    read_until('closed')
    expect(events).to include('welcome', 'closed')
  end
end
