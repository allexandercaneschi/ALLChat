# ALLChat: security fixes that Rails released only for the 8.x series, brought to 7.2.3.1 until the
# application moves to Rails 8.0.5.2. Nothing here applies from that version on: delete this file and
# its spec as part of the upgrade.
#
# bundle-audit keeps reporting these advisories, because it only looks at the installed version.
module RailsSecurityBackports
  FIXED_IN = Gem::Version.new('8.0.5.2')

  def self.needed?
    Rails.gem_version < FIXED_IN
  end

  # GHSA-8474-xrp6-wh69: safe_constantize compiled a Regexp from the constant name, and Action Cable
  # passes it the channel name sent by any client of /cable.
  # Copy of https://github.com/rails/rails/commit/210ac22d446c8e2625b091e79256806b836eee20
  module SafeConstantize
    def safe_constantize(camel_cased_word)
      constantize(camel_cased_word)
    rescue NameError => e
      raise if e.name && !(camel_cased_word.to_s.split('::').include?(e.name.to_s) ||
        e.name.to_s == camel_cased_word.to_s)
    rescue LoadError => e
      message = e.respond_to?(:original_message) ? e.original_message : e.message
      constant_name = camel_cased_word.split('::').find { |part| !part.empty? } || camel_cased_word
      raise unless message.include?("Unable to autoload constant #{constant_name}")
    end
  end

  # GHSA-rwvh-fw6r-pwvp: closing a full streaming buffer could block forever, holding web server
  # threads (internal chat downloads and Active Storage proxy routes stream this way).
  # Same changes as https://github.com/rails/rails/commit/27ad18ed5900dee28ba20e9c6fc718ff751fa215
  module LiveBuffer
    def write(string)
      super
    rescue ClosedQueueError
      raise IOError, 'closed stream' if connected?

      @buf.clear
      raise ActionController::Live::ClientDisconnected, 'client disconnected' unless @ignore_disconnect
    end

    # Replaces the 7.2 method, which pushed an end marker and waited for room in the queue. The call
    # to the parent class is the `super` of the original method.
    def close
      synchronize do
        ActionDispatch::Response::Buffer.instance_method(:close).bind_call(self)
        @buf.close
        @cv.broadcast
      end
    end

    def abort
      synchronize do
        @aborted = true
        @buf.close
        @buf.clear
        @cv.broadcast
      end
    end
  end

  # GHSA-f3w6-w445-fwh9 and GHSA-v924-7rp8-4mxh are not reachable in the ALLChat image: images are
  # processed by libvips, there are no previewers and ffmpeg is not installed, so these analyzers
  # never run a tool. Unregistering them keeps it that way if the image or the configuration changes.
  UNUSED_ANALYZERS = %w[
    ActiveStorage::Analyzer::ImageAnalyzer::ImageMagick
    ActiveStorage::Analyzer::VideoAnalyzer
    ActiveStorage::Analyzer::AudioAnalyzer
  ].freeze
end

if RailsSecurityBackports.needed?
  ActiveSupport::Inflector.singleton_class.prepend(RailsSecurityBackports::SafeConstantize)

  Rails.application.config.active_storage.analyzers.reject! do |analyzer|
    RailsSecurityBackports::UNUSED_ANALYZERS.include?(analyzer.to_s)
  end

  Rails.application.config.after_initialize do
    ActionController::Live::Buffer.prepend(RailsSecurityBackports::LiveBuffer)
  end
end
