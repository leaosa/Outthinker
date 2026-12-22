//! Página do player no Linux.
//!
//! O YouTube recusa o player (erro 153) quando a página não diz de onde vem, e no Linux o app abre em
//! `tauri://localhost`, um endereço que o WebKit não informa. Este servidor só responde neste computador, numa
//! porta sorteada, e só entrega uma página fixa com o player oficial dentro. A tela conversa com ela por mensagens.

use std::{
    io::{BufRead, BufReader, Write},
    net::{TcpListener, TcpStream},
    sync::OnceLock,
    thread,
    time::Duration,
};

const PAGE: &str = r#"<!doctype html><meta charset="utf-8"><meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body,iframe{margin:0;border:0;width:100%;height:100%;background:#000;display:block;overflow:hidden}</style>
<script>
const q = new URLSearchParams(location.search), id = q.get("v") || "", start = parseInt(q.get("start")) || 0;
if (/^[\w-]{11}$/.test(id)) {
  const f = document.createElement("iframe");
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
  f.allowFullscreen = true;
  f.referrerPolicy = "strict-origin-when-cross-origin";
  f.src = "https://www.youtube-nocookie.com/embed/" + id + "?" + new URLSearchParams({ autoplay: 1, playsinline: 1, rel: 0, iv_load_policy: 3, enablejsapi: 1, origin: location.origin, start });
  f.onload = () => f.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
  onmessage = (e) => { if (e.source === f.contentWindow) parent.postMessage(e.data, "*"); else if (e.source === parent) f.contentWindow.postMessage(e.data, "https://www.youtube-nocookie.com"); };
  document.documentElement.append(f);
}
</script>"#;

fn answer(stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    let mut line = String::new();
    BufReader::new(&stream).read_line(&mut line)?;
    let (status, body) = if line.starts_with("GET /player?") { ("200 OK", PAGE) } else { ("404 Not Found", "") };
    write!(
        &stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

/// Liga o servidor na primeira vez e devolve o endereço dele.
pub fn origin() -> Option<String> {
    static ORIGIN: OnceLock<Option<String>> = OnceLock::new();
    ORIGIN
        .get_or_init(|| {
            let listener = TcpListener::bind("127.0.0.1:0").ok()?;
            let port = listener.local_addr().ok()?.port();
            thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    thread::spawn(move || answer(stream));
                }
            });
            Some(format!("http://127.0.0.1:{port}"))
        })
        .clone()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn entrega_so_a_pagina_do_player() {
        let host = origin().unwrap().replace("http://", "");
        let get = |path: &str| {
            let mut s = TcpStream::connect(&host).unwrap();
            write!(s, "GET {path} HTTP/1.1\r\n\r\n").unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        assert!(get("/player?v=dQw4w9WgXcQ").contains("youtube-nocookie"));
        assert!(get("/etc/passwd").starts_with("HTTP/1.1 404"));
    }
}
