//! Busca o que a prévia de um link precisa: o HTML da página, a resposta oEmbed ou a imagem.
//! Fica no Rust porque o navegador embutido bloquearia essas buscas (CORS).

use base64::{Engine, engine::general_purpose::STANDARD};
use std::time::Duration;

pub fn to_base64(bytes: &[u8]) -> String {
    STANDARD.encode(bytes)
}

pub fn from_base64(data: &str) -> Result<Vec<u8>, String> {
    STANDARD.decode(data).map_err(|e| e.to_string())
}

const MAX_HTML: usize = 3 * 1024 * 1024; // a descrição de um vídeo pode vir depois do primeiro 1 MB da página
const MAX_IMAGE: usize = 25 * 1024 * 1024; // GIFs são grandes

/// Só http(s) e nunca endereços da rede local.
fn check_url(raw: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(raw).map_err(|_| "endereço inválido".to_string())?;
    if u.scheme() != "http" && u.scheme() != "https" {
        return Err("só http e https".into());
    }
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let local = host == "localhost"
        || host.ends_with(".local")
        || host.starts_with("127.")
        || host.starts_with("10.")
        || host.starts_with("192.168.")
        || host.starts_with("169.254.")
        || (host.starts_with("172.")
            && host
                .split('.')
                .nth(1)
                .and_then(|n| n.parse::<u8>().ok())
                .is_some_and(|n| (16..=31).contains(&n)))
        || host.starts_with('[');
    if local {
        return Err("endereço local".into());
    }
    Ok(u)
}

/// Lê o corpo até `max` bytes. `strict`: passar do limite é erro (imagem cortada não abre).
async fn read_limited(mut res: reqwest::Response, max: usize, strict: bool) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    while let Some(chunk) = res.chunk().await.map_err(|e| e.to_string())? {
        if buf.len() + chunk.len() > max {
            if strict {
                return Err("arquivo grande demais".into());
            }
            buf.extend_from_slice(&chunk[..max - buf.len()]);
            break;
        }
        buf.extend_from_slice(&chunk);
    }
    Ok(buf)
}

/// Texto da página no encoding certo (muito site brasileiro ainda usa ISO-8859-1).
fn decode_html(bytes: &[u8], content_type: &str) -> String {
    let from_header = content_type
        .split(';')
        .find_map(|p| p.trim().strip_prefix("charset="))
        .map(|c| c.trim_matches('"').to_string());
    let from_meta = || {
        let head = String::from_utf8_lossy(&bytes[..bytes.len().min(4096)]).to_ascii_lowercase();
        let i = head.find("charset=")? + 8;
        let rest = head[i..].trim_start_matches(['"', '\'']);
        let end = rest.find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_'))?;
        Some(rest[..end].to_string())
    };
    let label = from_header.or_else(from_meta).unwrap_or_else(|| "utf-8".into());
    let enc = encoding_rs::Encoding::for_label(label.as_bytes()).unwrap_or(encoding_rs::UTF_8);
    enc.decode(bytes).0.into_owned()
}

/// `kind = "html"` devolve o texto da página; `"json"` o texto (oEmbed);
/// `"image"` devolve um data: URL.
#[tauri::command]
pub async fn fetch_preview(url: String, kind: String) -> Result<String, String> {
    let u = check_url(&url)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        // Cada redirecionamento passa pela mesma checagem (nunca cai na rede local).
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 5 {
                attempt.error("redirecionamentos demais")
            } else if check_url(attempt.url().as_str()).is_err() {
                attempt.stop()
            } else {
                attempt.follow()
            }
        }))
        // Navegador comum: muitos sites recusam ou escondem as tags de prévia para robôs.
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Outthinker/0.1")
        .build()
        .map_err(|e| e.to_string())?;
    let accept = match kind.as_str() {
        "image" => "image/avif,image/webp,image/*,*/*;q=0.8",
        "json" => "application/json,*/*;q=0.5",
        _ => "text/html,application/xhtml+xml,*/*;q=0.8",
    };
    let res = client
        .get(u)
        .header("Accept", accept)
        .header("Accept-Language", "pt-BR,pt;q=0.9,en;q=0.8")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("HTTP {}", res.status()));
    }
    let content_type = res
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let mime = content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase();

    match kind.as_str() {
        "image" => {
            if !mime.starts_with("image/") && !mime.starts_with("video/") {
                return Err("não é imagem".into());
            }
            let bytes = read_limited(res, MAX_IMAGE, true).await?;
            Ok(format!("data:{mime};base64,{}", to_base64(&bytes)))
        }
        "json" => {
            let bytes = read_limited(res, MAX_HTML, true).await?;
            Ok(String::from_utf8_lossy(&bytes).into_owned())
        }
        _ => {
            if !mime.is_empty() && !mime.contains("html") {
                return Err("não é página".into());
            }
            let bytes = read_limited(res, MAX_HTML, false).await?;
            Ok(decode_html(&bytes, &content_type))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodifica_latin1_e_utf8() {
        let latin1 = b"<meta charset=\"iso-8859-1\"><title>Cora\xe7\xe3o</title>";
        assert!(decode_html(latin1, "text/html").contains("Coração"));
        assert!(decode_html("<title>Coração</title>".as_bytes(), "text/html; charset=utf-8").contains("Coração"));
        assert!(decode_html(b"<title>Cora\xe7\xe3o</title>", "text/html; charset=ISO-8859-1").contains("Coração"));
    }

    #[test]
    fn bloqueia_rede_local() {
        assert!(check_url("http://192.168.0.1/").is_err());
        assert!(check_url("file:///etc/passwd").is_err());
        assert!(check_url("https://example.com/").is_ok());
    }

    /// Precisa de internet: `cargo test --lib -- --ignored`.
    #[test]
    #[ignore]
    fn busca_uma_pagina_e_um_video_de_verdade() {
        let get = |url: &str, kind: &str| tauri::async_runtime::block_on(fetch_preview(url.into(), kind.into())).unwrap();
        assert!(get("https://example.com/", "html").contains("Example Domain"));
        assert!(get("https://www.youtube.com/oembed?format=json&url=https://youtu.be/jNQXAC9IVRw", "json").contains("title"));
    }
}
