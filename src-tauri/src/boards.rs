//! Uma pasta para cada quadro: `quadros/<id>/board.json` e as imagens em `quadros/<id>/media/`.
//! `mini/<imagem>/<largura>` são cópias menores, só para a tela, e `leves.txt` lista as imagens já compactadas.
//! Apagar só muda a pasta para `lixeira/`, para poder voltar atrás.

use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{AppHandle, Manager};

/// Grava num arquivo temporário e troca de uma vez: se o aparelho desligar no meio, o antigo continua inteiro.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let dir = path.parent().ok_or("pasta inválida")?;
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    let result = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, path)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    result.map_err(|e| e.to_string())
}

/// Compactar e tirar um quadro do lugar nunca acontecem ao mesmo tempo.
static MOVING: Mutex<()> = Mutex::new(());

/// Regrava um PNG em menos bytes, com exatamente os mesmos pixels, cores e perfil. Nulo se não der para diminuir.
fn lighter(png: &[u8]) -> Option<Vec<u8>> {
    // Um PNG animado fica como está.
    if png[..png.len().min(4096)].windows(4).any(|w| w == b"acTL") {
        return None;
    }
    let options = oxipng::Options { timeout: Some(std::time::Duration::from_secs(20)), ..oxipng::Options::from_preset(2) };
    oxipng::optimize_from_memory(png, &options).ok().filter(|new| new.len() < png.len())
}

pub struct Boards {
    pub root: PathBuf,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct BoardInfo {
    id: String,
    name: String,
    items: usize,
    /// Cores dos primeiros grupos, para a miniatura da lista.
    colors: Vec<String>,
    readable: bool,
}

#[derive(Serialize, Debug)]
pub struct BoardList {
    current: Option<String>,
    boards: Vec<BoardInfo>,
}

/// Só o que a lista mostra.
#[derive(Deserialize)]
struct Peek {
    #[serde(default)]
    name: String,
    items: Vec<serde::de::IgnoredAny>,
    #[serde(default)]
    groups: Vec<PeekGroup>,
}

#[derive(Deserialize)]
struct PeekGroup {
    #[serde(default)]
    color: String,
}

const TYPES: [(&str, &str); 9] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("gif", "image/gif"),
    ("webp", "image/webp"),
    ("avif", "image/avif"),
    ("svg", "image/svg+xml"),
    ("bmp", "image/bmp"),
    ("mp4", "video/mp4"),
    ("webm", "video/webm"),
];

pub fn mime_of(name: &str) -> &'static str {
    let ext = name.rsplit('.').next().unwrap_or_default();
    TYPES.iter().find(|(e, _)| *e == ext).map_or("application/octet-stream", |(_, m)| m)
}

fn valid_media(name: &str) -> bool {
    name.split_once('.').is_some_and(|(hash, ext)| {
        !hash.is_empty() && hash.len() <= 64 && hash.bytes().all(|b| b.is_ascii_alphanumeric()) && TYPES.iter().any(|(e, _)| *e == ext)
    })
}

impl Boards {
    pub fn of(app: &AppHandle) -> Result<Self, String> {
        Ok(Self { root: app.path().app_data_dir().map_err(|e| e.to_string())? })
    }

    fn dir(&self, place: &str, id: &str) -> Result<PathBuf, String> {
        if id.is_empty() || id.len() > 40 || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err("quadro inválido".into());
        }
        Ok(self.root.join(place).join(id))
    }

    fn file(&self, id: &str) -> Result<PathBuf, String> {
        Ok(self.dir("quadros", id)?.join("board.json"))
    }

    fn media_file(&self, id: &str, name: &str) -> Result<PathBuf, String> {
        if !valid_media(name) {
            return Err("arquivo inválido".into());
        }
        Ok(self.dir("quadros", id)?.join("media").join(name))
    }

    pub fn list(&self) -> Result<BoardList, String> {
        let mut boards = Vec::new();
        match fs::read_dir(self.root.join("quadros")) {
            Ok(dir) => {
                for entry in dir {
                    let path = entry.map_err(|e| e.to_string())?.path();
                    let Some(id) = path.file_name().and_then(|s| s.to_str()) else { continue };
                    let Ok(bytes) = fs::read(path.join("board.json")) else { continue };
                    let peek = serde_json::from_slice::<Peek>(&bytes).ok();
                    boards.push(BoardInfo {
                        id: id.to_owned(),
                        readable: peek.is_some(),
                        items: peek.as_ref().map_or(0, |p| p.items.len()),
                        colors: peek.as_ref().map_or_else(Vec::new, |p| p.groups.iter().take(3).map(|g| g.color.clone()).collect()),
                        name: peek.map(|p| p.name).unwrap_or_default(),
                    });
                }
            }
            Err(e) if e.kind() == ErrorKind::NotFound => {}
            Err(e) => return Err(e.to_string()),
        }
        boards.sort_by(|a, b| a.id.cmp(&b.id));
        Ok(BoardList { current: fs::read_to_string(self.root.join("atual.txt")).ok(), boards })
    }

    /// Ao abrir, joga fora as imagens que o quadro não usa mais (de itens apagados em outra vez).
    pub fn load(&self, id: &str) -> Result<String, String> {
        let json = fs::read_to_string(self.file(id)?).map_err(|e| e.to_string())?;
        if serde_json::from_str::<serde::de::IgnoredAny>(&json).is_ok()
            && let Ok(dir) = fs::read_dir(self.dir("quadros", id)?.join("media"))
        {
            for entry in dir.flatten() {
                if entry.file_name().to_str().is_some_and(|n| !json.contains(n)) {
                    let _ = fs::remove_file(entry.path());
                }
            }
            for entry in fs::read_dir(self.dir("quadros", id)?.join("mini")).into_iter().flatten().flatten() {
                if entry.file_name().to_str().is_some_and(|n| !json.contains(n)) {
                    let _ = fs::remove_dir_all(entry.path());
                }
            }
        }
        Ok(json)
    }

    pub fn save(&self, id: &str, json: &str) -> Result<(), String> {
        write_atomic(&self.file(id)?, json.as_bytes())
    }

    pub fn set_current(&self, id: &str) -> Result<(), String> {
        self.file(id)?;
        write_atomic(&self.root.join("atual.txt"), id.as_bytes())
    }

    pub fn save_media(&self, id: &str, name: &str, bytes: &[u8]) -> Result<(), String> {
        let path = self.media_file(id, name)?;
        // O nome vem do conteúdo: se já existe, é a mesma imagem.
        if path.exists() { Ok(()) } else { write_atomic(&path, bytes) }
    }

    pub fn media(&self, id: &str, name: &str) -> Result<Vec<u8>, String> {
        fs::read(self.media_file(id, name)?).map_err(|e| e.to_string())
    }

    fn mini_file(&self, id: &str, name: &str, width: u32) -> Result<PathBuf, String> {
        if !valid_media(name) {
            return Err("arquivo inválido".into());
        }
        Ok(self.dir("quadros", id)?.join("mini").join(name).join(width.to_string()))
    }

    /// As cópias que existem, como `<imagem>/<largura>`.
    pub fn minis(&self, id: &str) -> Result<Vec<String>, String> {
        let names = |dir: PathBuf| fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok());
        let root = self.dir("quadros", id)?.join("mini");
        Ok(names(root.clone())
            .flat_map(|image| names(root.join(&image)).filter(|w| w.parse::<u32>().is_ok()).map(move |w| format!("{image}/{w}")).collect::<Vec<_>>())
            .collect())
    }

    pub fn save_mini(&self, id: &str, name: &str, width: u32, bytes: &[u8]) -> Result<(), String> {
        let path = self.mini_file(id, name, width)?;
        let _still = MOVING.lock().map_err(|e| e.to_string())?;
        // A imagem ou o quadro pode ter sumido enquanto a cópia era feita.
        if self.media_file(id, name)?.exists() { write_atomic(&path, bytes) } else { Err("a imagem não existe mais".into()) }
    }

    pub fn mini(&self, id: &str, name: &str, width: u32) -> Result<Vec<u8>, String> {
        fs::read(self.mini_file(id, name, width)?).map_err(|e| e.to_string())
    }

    /// Compacta um PNG que ainda não passou por aqui, do quadro `first` ou de qualquer outro. Falso quando não falta nenhum.
    /// O nome do arquivo não muda: o quadro continua abrindo em todos os sistemas e versões do app.
    pub fn compact_next(&self, first: &str) -> Result<bool, String> {
        let mut ids: Vec<String> = fs::read_dir(self.root.join("quadros")).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).collect();
        ids.sort_by_key(|id| id != first);
        for id in ids {
            let Ok(dir) = self.dir("quadros", &id) else { continue };
            let list = dir.join("leves.txt");
            let done = fs::read_to_string(&list).unwrap_or_default();
            let next = fs::read_dir(dir.join("media")).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).find(|n| n.ends_with(".png") && valid_media(n) && !done.lines().any(|l| l == n));
            let Some(name) = next else { continue };
            let path = self.media_file(&id, &name)?;
            let Ok(old) = fs::read(&path) else { return Ok(true) }; // apagada agora mesmo
            let new = lighter(&old);
            let _still = MOVING.lock().map_err(|e| e.to_string())?;
            if path.exists() {
                if let Some(new) = new {
                    write_atomic(&path, &new)?;
                }
                write_atomic(&list, format!("{done}{name}\n").as_bytes())?;
            }
            return Ok(true);
        }
        Ok(false)
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let _still = MOVING.lock().map_err(|e| e.to_string())?;
        let (from, to) = (self.dir("quadros", id)?, self.dir("lixeira", id)?);
        if !from.exists() {
            return Ok(()); // um quadro vazio que nunca foi gravado
        }
        fs::create_dir_all(self.root.join("lixeira")).map_err(|e| e.to_string())?;
        fs::rename(from, to).map_err(|e| e.to_string())
    }

    pub fn restore(&self, id: &str) -> Result<(), String> {
        fs::rename(self.dir("lixeira", id)?, self.dir("quadros", id)?).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> Boards {
        Boards { root: std::env::temp_dir().join(format!("outthinker-{name}-{}", std::process::id())) }
    }

    #[test]
    fn grava_e_troca_o_arquivo() {
        let b = temp("troca");
        b.save("abc", "um").unwrap();
        b.save("abc", "dois").unwrap();
        assert_eq!(b.load("abc").unwrap(), "dois");
        assert!(!b.file("abc").unwrap().with_extension("tmp").exists());
        fs::remove_dir_all(b.root).unwrap();
    }

    #[test]
    fn lista_apaga_e_traz_de_volta() {
        let b = temp("lista");
        assert!(b.list().unwrap().boards.is_empty());
        b.save("q1", r#"{"name":"Filme","groups":[{"color":"roxo"}],"items":[{},{}]}"#).unwrap();
        b.save("q2", "estragado").unwrap();
        b.set_current("q1").unwrap();
        let list = b.list().unwrap();
        assert_eq!(list.current.as_deref(), Some("q1"));
        assert_eq!(
            list.boards,
            [
                BoardInfo { id: "q1".into(), name: "Filme".into(), items: 2, colors: vec!["roxo".into()], readable: true },
                BoardInfo { id: "q2".into(), name: String::new(), items: 0, colors: vec![], readable: false },
            ]
        );
        b.save_media("q1", "a1.png", b"img").unwrap();
        b.remove("q1").unwrap();
        assert_eq!(b.list().unwrap().boards.len(), 1);
        b.restore("q1").unwrap();
        assert_eq!(b.media("q1", "a1.png").unwrap(), b"img");
        fs::remove_dir_all(b.root).unwrap();
    }

    #[test]
    fn limpa_so_as_imagens_sem_uso() {
        let b = temp("limpa");
        b.save_media("q", "aa.png", b"1").unwrap();
        b.save_media("q", "bb.gif", b"2").unwrap();
        b.save("q", r#"{"items":[{"src":"media/aa.png"}]}"#).unwrap();
        b.load("q").unwrap();
        assert!(b.media("q", "aa.png").is_ok() && b.media("q", "bb.gif").is_err());
        // Um arquivo que não dá para entender não apaga nada.
        b.save_media("q", "cc.gif", b"3").unwrap();
        b.save("q", "estragado").unwrap();
        b.load("q").unwrap();
        assert!(b.media("q", "cc.gif").is_ok());
        fs::remove_dir_all(b.root).unwrap();
    }

    #[test]
    fn compacta_quadros_antigos_sem_mudar_um_pixel() {
        let b = temp("leve");
        let print = include_bytes!("../../tests/fixtures/print-notas.png");
        let pixels = |bytes: &[u8]| {
            let mut r = png::Decoder::new(std::io::Cursor::new(bytes.to_vec()));
            r.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
            let mut r = r.read_info().unwrap();
            let mut out = vec![0; r.output_buffer_size().unwrap()];
            let info = r.next_frame(&mut out).unwrap();
            let gray = info.color_type == png::ColorType::GrayscaleAlpha;
            (info.width, info.height, if gray { out.chunks(2).flat_map(|p| [p[0], p[0], p[0], p[1]]).collect() } else { out })
        };
        // Com transparência, a cor escondida também tem de continuar.
        let mut clear = Vec::new();
        {
            let mut e = png::Encoder::new(&mut clear, 64, 64);
            e.set_color(png::ColorType::Rgba);
            e.set_compression(png::Compression::NoCompression);
            e.write_header().unwrap().write_image_data(&(0..64 * 64u32).flat_map(|i| [i as u8, 90, 200, if i % 3 == 0 { 0 } else { 180 }]).collect::<Vec<_>>()).unwrap();
        }
        for id in ["q1", "q2"] {
            b.save(id, r#"{"items":["aa.png","bb.png","cc.jpg","dd.png"]}"#).unwrap();
            b.save_media(id, "aa.png", print).unwrap();
            b.save_media(id, "bb.png", &clear).unwrap();
            b.save_media(id, "cc.jpg", b"foto").unwrap();
            b.save_media(id, "dd.png", b"estragada").unwrap();
        }
        assert!(b.compact_next("q2").unwrap());
        assert!(!b.root.join("quadros/q1/leves.txt").exists());
        let mut times = 1;
        while b.compact_next("q2").unwrap() {
            times += 1;
        }
        assert_eq!(times, 6);
        for id in ["q1", "q2"] {
            for (name, old) in [("aa.png", &print[..]), ("bb.png", &clear)] {
                let new = b.media(id, name).unwrap();
                assert!(new.len() < old.len());
                assert!(pixels(&new) == pixels(old));
            }
            assert_eq!(b.media(id, "cc.jpg").unwrap(), b"foto");
            assert_eq!(b.media(id, "dd.png").unwrap(), b"estragada");
        }
        fs::remove_dir_all(b.root).unwrap();
    }

    #[test]
    fn copias_para_a_tela_somem_com_a_imagem() {
        let b = temp("mini");
        b.save("q", r#"{"items":[{"src":"media/aa.png"}]}"#).unwrap();
        b.save_media("q", "aa.png", b"1").unwrap();
        b.save_media("q", "bb.png", b"2").unwrap();
        b.save_mini("q", "aa.png", 512, b"m").unwrap();
        b.save_mini("q", "bb.png", 256, b"m").unwrap();
        assert!(b.save_mini("q", "cc.png", 256, b"m").is_err() && b.save_mini("q", "../x", 256, b"m").is_err());
        b.load("q").unwrap();
        assert_eq!(b.minis("q").unwrap(), ["aa.png/512"]);
        assert_eq!(b.mini("q", "aa.png", 512).unwrap(), b"m");
        assert!(b.minis("novo").unwrap().is_empty());
        fs::remove_dir_all(b.root).unwrap();
    }

    #[test]
    fn recusa_caminhos_estranhos() {
        let b = temp("caminhos");
        assert!(b.load("../q").is_err() && b.save("", "x").is_err());
        assert!(b.media("q", "../board.json").is_err() && b.save_media("q", "a.exe", b"").is_err() && b.media("q", "a/b.png").is_err());
    }
}
