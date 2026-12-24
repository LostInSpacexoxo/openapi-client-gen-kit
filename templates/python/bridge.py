from __future__ import annotations

import json
import os
from dataclasses import dataclass, fields, is_dataclass
from functools import lru_cache
from http.client import HTTPResponse
from types import UnionType
from typing import get_args, get_origin, get_type_hints
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener


__MODELS__


class BridgeError(Exception):
    def __init__(self, status: int, detail: BridgeErrorDetail):
        super().__init__(detail.message)
        self.status = status
        self.detail = detail


_hints = lru_cache(None)(get_type_hints)


def _convert(t, value, encode):
    if get_origin(t) is UnionType:
        if value is None:
            return None
        t = next(v for v in get_args(t) if v is not type(None))
    if get_origin(t) is list:
        if not isinstance(value, list):
            raise TypeError("Expected list")
        return [_convert(get_args(t)[0], v, encode) for v in value]
    if is_dataclass(t):
        if encode and type(value) is not t:
            raise TypeError("Expected " + t.__name__)
        hints = _hints(t)
        if encode:
            return {f.name: _convert(hints[f.name], getattr(value, f.name), True)
                    for f in fields(t) if getattr(value, f.name) is not None}
        return t(**{k: _convert(v, value[k], False) for k, v in hints.items() if k in value})
    if not isinstance(value, t):
        raise TypeError("Expected " + t.__name__)
    return value


def _encode(t, value):
    return _convert(t, value, True)


def _decode(t, value):
    return _convert(t, value, False)


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


class Client:
    def __init__(self, base_url: str | None = None, token: str | None = None):
        self.base_url = (base_url or os.getenv("SIEBLY_BRIDGE_URL", "http://127.0.0.1:8765")).rstrip("/")
        self._token = os.getenv("SIEBLY_BRIDGE_TOKEN") if token is None else token
        self._opener = build_opener(_NoRedirect())

    def _request(self, method, path, body, stream):
        headers = {"Accept": "text/event-stream" if stream else "application/json"}
        data = None
        if self._token:
            headers["Authorization"] = "Bearer " + self._token
        if stream:
            path += "?" + urlencode(body)
        elif body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        try:
            return self._opener.open(Request(self.base_url + path, data=data, headers=headers, method=method), timeout=60)
        except HTTPError as exc:
            with exc:
                detail = _decode(ErrorResponse, json.load(exc)).error
            raise BridgeError(exc.code, detail) from None

__METHODS__
