require 'json'
require 'net/http'
require 'uri'

module SieblyBridge
__MODELS__

  REQUEST_TYPES = {
__REQUEST_TYPES__
  }.freeze

  class BridgeError < StandardError
    attr_reader :status, :detail
    def initialize(status, detail)
      super(detail.message)
      @status = status
      @detail = detail
    end
  end

  class Client
__METHODS__

    private

    def wire(type, value)
      if type.is_a?(Array)
        raise TypeError, 'Expected array' unless value.is_a?(Array)
        return value.map { |item| wire(type.first, item) }
      end
      if type == :bool
        raise TypeError, 'Expected boolean' unless [true, false].include?(value)
        return value
      end
      raise TypeError, "Expected #{type}" unless value.instance_of?(type)
      fields = REQUEST_TYPES[type]
      return value unless fields
      fields.each_with_object({}) do |(key, field_type), json|
        item = value.public_send(key)
        json[key] = wire(field_type, item) unless item.nil?
      end
    end

    def request(method, path, data)
      base = ENV.fetch('SIEBLY_BRIDGE_URL', 'http://127.0.0.1:8765')
      uri = URI.join(base, path)
      uri.query = URI.encode_www_form(data) if block_given?
      req = Net::HTTPGenericRequest.new(method, !data.nil? && !block_given?, true, uri.request_uri)
      req['Authorization'] = 'Bearer ' + ENV['SIEBLY_BRIDGE_TOKEN'] if ENV['SIEBLY_BRIDGE_TOKEN']
      req['Accept'] = block_given? ? 'text/event-stream' : 'application/json'
      if data && !block_given?
        req['Content-Type'] = 'application/json'
        req.body = JSON.generate(data)
      end
      Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https') do |http|
        http.request(req) do |res|
          unless res.is_a?(Net::HTTPSuccess)
            raise BridgeError.new(res.code.to_i, ErrorResponse.from_wire(JSON.parse(res.body)).error)
          end
          return res.read_body { |chunk| yield chunk } if block_given?
          return JSON.parse(res.body)
        end
      end
    end
  end
end
