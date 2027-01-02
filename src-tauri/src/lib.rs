//! Lado nativo do Outthinker: guarda os quadros, entrega as imagens para a tela e busca prévias de links.
//!
//! A rede só é usada por `fetch_preview` (página, oEmbed ou imagem de um link que a pessoa guardou) e por
//! `open_url`, que abre o navegador quando ela pede.

mod boards;
mod export;
#[cfg(target_os = "linux")]
mod player;
mod preview;

use boards::{BoardList, Boards};
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager, State, http};

#[tauri::command(async)]
fn list_boards(app: AppHandle) -> Result<BoardList, String> {
    Boards::of(&app)?.list()
}

#[tauri::command(async)]
fn load_board(app: AppHandle, id: String) -> Result<String, String> {
    Boards::of(&app)?.load(&id)
}

#[tauri::command(async)]
fn save_board(app: AppHandle, id: String, json: String) -> Result<(), String> {
    Boards::of(&app)?.save(&id, &json)
}

#[tauri::command(async)]
fn set_current_board(app: AppHandle, id: String) -> Result<(), String> {
    Boards::of(&app)?.set_current(&id)
}

#[tauri::command(async)]
fn remove_board(app: AppHandle, id: String) -> Result<(), String> {
    Boards::of(&app)?.remove(&id)
}

#[tauri::command(async)]
fn restore_board(app: AppHandle, id: String) -> Result<(), String> {
    Boards::of(&app)?.restore(&id)
}

/// A imagem vem em base64: no Android, o corpo binário não atravessa a ponte entre a tela e o Rust.
#[tauri::command(async)]
fn save_media(app: AppHandle, id: String, name: String, data: String) -> Result<(), String> {
    Boards::of(&app)?.save_media(&id, &name, &preview::from_base64(&data)?)
}

#[tauri::command(async)]
fn list_minis(app: AppHandle, id: String) -> Result<Vec<String>, String> {
    Boards::of(&app)?.minis(&id)
}

#[tauri::command(async)]
fn save_mini(app: AppHandle, id: String, name: String, width: u32, data: String) -> Result<(), String> {
    Boards::of(&app)?.save_mini(&id, &name, width, &preview::from_base64(&data)?)
}

#[tauri::command(async)]
fn compact_next(app: AppHandle, first: String) -> Result<bool, String> {
    Boards::of(&app)?.compact_next(&first)
}

/// Endereço do player do YouTube no Linux (ver player.rs). Nos outros sistemas ele abre direto.
#[tauri::command]
fn player_origin() -> Option<String> {
    #[cfg(target_os = "linux")]
    return player::origin();
    #[cfg(not(target_os = "linux"))]
    None
}

#[tauri::command]
fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let u = url::Url::parse(&url).map_err(|_| "endereço inválido".to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("só http e https".into());
    }
    app.opener().open_url(u.as_str(), None::<&str>).map_err(|e| e.to_string())
}

/// Arquivo `.board` com que o app foi aberto, entregue uma vez só.
struct Waiting(Mutex<Option<PathBuf>>);

fn board_arg(args: &[String], cwd: &Path) -> Option<PathBuf> {
    args.iter().skip(1).map(|a| cwd.join(a)).find(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("board")) && p.is_file())
}

#[tauri::command(async)]
fn take_file(waiting: State<Waiting>) -> Result<Option<(String, String)>, String> {
    let Some(path) = waiting.0.lock().map_err(|e| e.to_string())?.take() else { return Ok(None) };
    let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
    Ok(Some((name, preview::to_base64(&std::fs::read(path).map_err(|e| e.to_string())?))))
}

/// `media://localhost/<quadro>/<arquivo>`: a tela pede só as imagens que vão aparecer. Com `/<largura>` no fim, a cópia menor.
fn media(app: &AppHandle, path: &str) -> http::Response<Vec<u8>> {
    let mut parts = path.trim_start_matches('/').splitn(3, '/');
    let (id, name) = (parts.next().unwrap_or_default(), parts.next().unwrap_or_default());
    let reply = http::Response::builder().header("Access-Control-Allow-Origin", "*");
    let found = Boards::of(app).and_then(|b| match parts.next() {
        Some(width) => {
            let bytes = b.mini(id, name, width.parse().map_err(|_| "largura inválida")?)?;
            Ok((if bytes.starts_with(b"RIFF") { "image/webp" } else { "image/png" }, bytes))
        }
        None => Ok((boards::mime_of(name), b.media(id, name)?)),
    });
    match found {
        Ok((mime, bytes)) => reply.header("Content-Type", mime).header("Cache-Control", "max-age=31536000, immutable").body(bytes),
        Err(_) => reply.status(404).body(Vec::new()),
    }
    .unwrap_or_default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let cwd = std::env::current_dir().unwrap_or_default();
    let builder = tauri::Builder::default();
    // Duas janelas gravariam uma por cima da outra: abrir de novo só traz a que existe.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        use tauri::Emitter;
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
        if let Some(file) = board_arg(&args, Path::new(&cwd)) {
            if let Ok(mut slot) = app.state::<Waiting>().0.lock() {
                *slot = Some(file);
            }
            let _ = app.emit("open-file", ());
        }
    }));
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(Waiting(Mutex::new(board_arg(&args, &cwd))))
        .manage(export::Export::default())
        .register_asynchronous_uri_scheme_protocol("media", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || responder.respond(media(&app, request.uri().path())));
        })
        .invoke_handler(tauri::generate_handler![
            list_boards,
            load_board,
            save_board,
            set_current_board,
            remove_board,
            restore_board,
            save_media,
            list_minis,
            save_mini,
            compact_next,
            player_origin,
            open_url,
            take_file,
            preview::fetch_preview,
            export::export_start,
            export::export_chunk,
            export::export_end
        ])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o app");
}
