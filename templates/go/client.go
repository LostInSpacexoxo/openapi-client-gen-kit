package bridge

import (
    "bytes"
    "context"
    "encoding/json"
    "fmt"
    "io"
    "net/http"
    "net/url"
    "os"
    "strings"
    "time"
)

__MODELS__

type Client struct {
    BaseURL string
    Token string
    http *http.Client
}

func NewClient() *Client {
    base := os.Getenv("SIEBLY_BRIDGE_URL")
    if base == "" { base = "http://127.0.0.1:8765" }
    return &Client{base, os.Getenv("SIEBLY_BRIDGE_TOKEN"), &http.Client{
        CheckRedirect: func(req *http.Request, via []*http.Request) error { return http.ErrUseLastResponse },
    }}
}

type BridgeError struct {
    Status int
    Detail BridgeErrorDetail
}

func (e *BridgeError) Error() string { return e.Detail.Message }

func (c *Client) open(ctx context.Context, method, path string, params any, stream bool) (io.ReadCloser, error) {
    var body io.Reader
    endpoint := strings.TrimRight(c.BaseURL, "/") + path
    if params != nil {
        data, err := json.Marshal(params)
        if err != nil { return nil, err }
        if stream {
            var fields map[string]any
            if err := json.Unmarshal(data, &fields); err != nil { return nil, err }
            query := url.Values{}
            for key, value := range fields { query.Set(key, fmt.Sprint(value)) }
            endpoint += "?" + query.Encode()
        } else { body = bytes.NewReader(data) }
    }
    req, err := http.NewRequestWithContext(ctx, method, endpoint, body)
    if err != nil { return nil, err }
    if c.Token != "" { req.Header.Set("Authorization", "Bearer " + c.Token) }
    if body != nil { req.Header.Set("Content-Type", "application/json") }
    if stream { req.Header.Set("Accept", "text/event-stream") }
    client := *c.http
    if !stream { client.Timeout = 60*time.Second }
    res, err := client.Do(req)
    if err != nil { return nil, err }
    if res.StatusCode/100 != 2 {
        defer res.Body.Close()
        var envelope ErrorResponse
        if err := json.NewDecoder(res.Body).Decode(&envelope); err != nil { return nil, err }
        return nil, &BridgeError{res.StatusCode, envelope.Error}
    }
    return res.Body, nil
}

func decode[T any](body io.ReadCloser, err error) (*T, error) {
    if err != nil { return nil, err }
    defer body.Close()
    var result T
    if err := json.NewDecoder(body).Decode(&result); err != nil { return nil, err }
    return &result, nil
}

__METHODS__
