//! Salvar uma cópia `.board`. O arquivo chega em pedaços, para um quadro grande não ocupar a memória duas vezes.

use crate::{boards::write_atomic, preview::from_base64};
use std::{fs, io::Write, path::PathBuf, sync::Mutex};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::{FsExt, OpenOptions};

struct Open {
    file: fs::File,
    /// No computador grava ao lado e só troca no fim. No Android o destino é um `content://`, gravado direto.
    swap: Option<(PathBuf, PathBuf)>,
}

#[derive(Default)]
pub struct Export(Mutex<Option<Open>>);

/// Pergunta onde salvar. Falso se a pessoa desistir.
#[tauri::command(async)]
pub fn export_start(app: AppHandle, state: State<Export>, name: String) -> Result<bool, String> {
    let dialog = app.dialog().file().set_file_name(name);
    #[cfg(desktop)]
    let dialog = {
        use tauri::Manager;
        let dialog = dialog.add_filter("Quadro do Outthinker", &["board"]);
        match app.get_webview_window("main") {
            Some(w) => dialog.set_parent(&w),
            None => dialog,
        }
    };
    let Some(path) = dialog.blocking_save_file() else { return Ok(false) };
    let open = if let Some(path) = path.as_path() {
        let to = if path.extension().is_some() { path.to_path_buf() } else { path.with_extension("board") };
        let tmp = to.with_extension("board.tmp");
        // Confere antes se dá para gravar nessa pasta.
        write_atomic(&tmp, b"")?;
        Open { file: fs::File::create(&tmp).map_err(|e| e.to_string())?, swap: Some((tmp, to)) }
    } else {
        let mut options = OpenOptions::new();
        options.write(true).create(true).truncate(true);
        Open { file: app.fs().open(path, options).map_err(|e| e.to_string())?, swap: None }
    };
    *state.0.lock().map_err(|e| e.to_string())? = Some(open);
    Ok(true)
}

#[tauri::command(async)]
pub fn export_chunk(state: State<Export>, data: String) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    let open = slot.as_mut().ok_or("nenhum arquivo aberto")?;
    open.file.write_all(&from_base64(&data)?).map_err(|e| e.to_string())
}

/// `ok = false` desiste: o arquivo que já existia no destino continua como estava.
#[tauri::command(async)]
pub fn export_end(state: State<Export>, ok: bool) -> Result<(), String> {
    let Some(mut open) = state.0.lock().map_err(|e| e.to_string())?.take() else { return Ok(()) };
    let done = open.file.flush().and_then(|()| open.file.sync_all());
    drop(open.file);
    let Some((tmp, to)) = open.swap else { return done.map_err(|e| e.to_string()) };
    let result = if ok { done.and_then(|()| fs::rename(&tmp, to)) } else { Ok(()) };
    let _ = fs::remove_file(tmp);
    result.map_err(|e| e.to_string())
}
