<?php
declare(strict_types=1);

namespace SieblyBridge;

use JsonSerializable;
use RuntimeException;

__MODELS__

final class BridgeException extends RuntimeException {
    public function __construct(public readonly int $status, public readonly BridgeErrorDetail $detail) {
        parent::__construct($detail->message);
    }
}

final class Client {
    private function request(string $method, string $path, ?JsonSerializable $params, ?callable $onBytes = null): array {
        $base = getenv('SIEBLY_BRIDGE_URL') ?: 'http://127.0.0.1:8765';
        $headers = ['Content-Type: application/json'];
        $token = getenv('SIEBLY_BRIDGE_TOKEN');
        if ($token !== false && $token !== '') {
            if (preg_match('/[[:cntrl:]]/', $token)) throw new RuntimeException('Invalid bearer header');
            $headers[] = 'Authorization: Bearer ' . $token;
        }
        if ($onBytes !== null) {
            $headers[] = 'Accept: text/event-stream';
            $path .= '?' . http_build_query($params->jsonSerialize());
        }
        $curl = curl_init(rtrim($base, '/') . $path);
        $body = '';
        curl_setopt_array($curl, [
            CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 10, CURLOPT_TIMEOUT => $onBytes === null ? 60 : 0,
            CURLOPT_WRITEFUNCTION => static function ($handle, string $bytes) use (&$body, $onBytes): int {
                if ($onBytes !== null && intdiv(curl_getinfo($handle, CURLINFO_RESPONSE_CODE), 100) === 2) {
                    $onBytes($bytes);
                } else { $body .= $bytes; }
                return strlen($bytes);
            }
        ]);
        if ($onBytes === null && $params !== null) {
            $data = json_encode($params, JSON_THROW_ON_ERROR);
            $fields = json_decode($data, true, flags: JSON_THROW_ON_ERROR);
            array_walk_recursive($fields, static function ($v, $k) {
                if (preg_match('/api.?key|secret|passphrase|password|private.?key|token/i', (string)$k))
                    throw new RuntimeException('Exchange credentials belong on the bridge');
            });
            curl_setopt($curl, CURLOPT_POSTFIELDS, $data);
        }
        if (curl_exec($curl) === false) throw new RuntimeException('Bridge transport failed');
        $status = curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        if (intdiv($status, 100) !== 2) {
            $error = ErrorResponse::fromWire(json_decode($body, true, flags: JSON_THROW_ON_ERROR));
            throw new BridgeException($status, $error->error);
        }
        return $onBytes === null ? json_decode($body, true, flags: JSON_THROW_ON_ERROR) : [];
    }

__METHODS__
}
