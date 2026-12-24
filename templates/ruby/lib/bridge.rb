require 'json'
require 'net/http'
require 'uri'

module SieblyBridge
__MODELS__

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

    def wire(value)
      case value
      when Data then value.to_h.compact.transform_values { |v| wire(v) }
      when Array then value.map { |v| wire(v) }
      when String, Integer, TrueClass, FalseClass, NilClass then value
      else raise TypeError, 'Expected a bridge DTO or scalar'
      end
    end

    def request(method, path, params)
      base = ENV.fetch('SIEBLY_BRIDGE_URL', 'http://127.0.0.1:8765')
      uri = URI.join(base, path)
      data = wire(params)
      uri.query = URI.encode_www_form(data) if block_given?
      req = Net::HTTPGenericRequest.new(method, !params.nil? && !block_given?, true, uri.request_uri)
      req['Authorization'] = 'Bearer ' + ENV['SIEBLY_BRIDGE_TOKEN'] if ENV['SIEBLY_BRIDGE_TOKEN']
      req['Accept'] = block_given? ? 'text/event-stream' : 'application/json'
      if params && !block_given?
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
