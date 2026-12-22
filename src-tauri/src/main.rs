// Sem isto o Windows abre um console junto com o app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    outthinker_lib::run()
}
