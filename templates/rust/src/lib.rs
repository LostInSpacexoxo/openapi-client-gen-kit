use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::{self, BufRead, BufReader, Write};
use std::net::TcpStream;
use std::time::Duration;

__MODELS__

#[derive(Debug)]
pub enum ClientError {
    Http(u16, BridgeErrorDetail),
    Io(io::Error),
    Json(serde_json::Error),
}

impl std::fmt::Display for ClientError {
    fn fmt(&self, out: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Http(status, detail) => write!(out, "HTTP {}: {}", status, detail.message),
            Self::Io(error) => error.fmt(out),
            Self::Json(error) => error.fmt(out),
        }
    }
}
impl std::error::Error for ClientError {}
impl From<io::Error> for ClientError {
    fn from(error: io::Error) -> Self {
        Self::Io(error)
    }
}
impl From<serde_json::Error> for ClientError {
    fn from(error: serde_json::Error) -> Self {
        Self::Json(error)
    }
}

pub struct Client {
    pub base_url: String,
    pub token: Option<String>,
}
impl Default for Client {
    fn default() -> Self {
        Self {
            base_url: std::env::var("SIEBLY_BRIDGE_URL")
                .unwrap_or_else(|_| "http://127.0.0.1:8765".into()),
            token: std::env::var("SIEBLY_BRIDGE_TOKEN").ok(),
        }
    }
}

fn invalid(message: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

fn escape(s: &str) -> String {
    s.bytes()
        .map(|b| {
            if b.is_ascii_alphanumeric() || b"-_.~".contains(&b) {
                char::from(b).to_string()
            } else {
                format!("%{:02X}", b)
            }
        })
        .collect()
}

impl Client {
    // HTTP/1.0 requests make the local bridge delimit streamed bodies by EOF.
    fn open(
        &self,
        method: &str,
        path: &str,
        params: Value,
        stream: bool,
    ) -> Result<BufReader<TcpStream>, ClientError> {
        let authority = self
            .base_url
            .trim_end_matches('/')
            .strip_prefix("http://")
            .ok_or_else(|| invalid("Expected an http:// bridge origin"))?;
        if authority.is_empty()
            || authority.contains(['/', '@', '?', '#'])
            || authority.chars().any(char::is_whitespace)
        {
            return Err(invalid("Invalid HTTP authority").into());
        }
        let address = if authority.ends_with(']') || !authority.contains(':') {
            format!("{}:80", authority)
        } else {
            authority.into()
        };
        let mut path = path.to_owned();
        let data = if stream {
            let fields = params
                .as_object()
                .ok_or_else(|| invalid("Expected query parameters"))?;
            let query = fields
                .iter()
                .map(|(key, value)| {
                    let text = value
                        .as_str()
                        .map(str::to_owned)
                        .unwrap_or_else(|| value.to_string());
                    format!("{}={}", escape(key), escape(&text))
                })
                .collect::<Vec<_>>()
                .join("&");
            path.push('?');
            path.push_str(&query);
            Vec::new()
        } else if params.is_null() {
            Vec::new()
        } else {
            serde_json::to_vec(&params)?
        };
        let mut socket = TcpStream::connect(address)?;
        socket.set_read_timeout(Some(Duration::from_secs(60)))?;
        socket.set_write_timeout(Some(Duration::from_secs(60)))?;
        write!(
            socket,
            "{} {} HTTP/1.0\r\nHost: {}\r\nConnection: close\r\n",
            method, path, authority
        )?;
        if let Some(token) = self.token.as_ref().filter(|s| !s.is_empty()) {
            if token.chars().any(char::is_control) {
                return Err(invalid("Invalid bearer header").into());
            }
            write!(socket, "Authorization: Bearer {}\r\n", token)?;
        }
        if stream {
            write!(socket, "Accept: text/event-stream\r\n")?;
        }
        write!(
            socket,
            "Content-Type: application/json\r\nContent-Length: {}\r\n\r\n",
            data.len()
        )?;
        socket.write_all(&data)?;
        let mut reader = BufReader::new(socket);
        let mut line = String::new();
        reader.read_line(&mut line)?;
        let status: u16 = line
            .split_whitespace()
            .nth(1)
            .and_then(|s| s.parse().ok())
            .ok_or_else(|| invalid("Invalid HTTP status"))?;
        loop {
            line.clear();
            if reader.read_line(&mut line)? == 0 {
                return Err(invalid("Truncated HTTP headers").into());
            }
            if line == "\r\n" {
                break;
            }
        }
        if !(200..300).contains(&status) {
            let envelope: ErrorResponse = serde_json::from_reader(reader)?;
            return Err(ClientError::Http(status, envelope.error));
        }
        Ok(reader)
    }

__METHODS__
}
