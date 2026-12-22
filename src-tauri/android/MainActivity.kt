package com.leaosa.outthinker

import android.content.Intent
import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import org.json.JSONObject

/** Recebe links pelo Compartilhar do Android e entrega para a interface (window.__share em src/main.ts). */
class MainActivity : TauriActivity() {
  private var web: WebView? = null
  private val shared = ArrayDeque<String>()
  private var delivering = false

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Girar a tela recria a activity com o mesmo intent: não guarda o link de novo.
    if (savedInstanceState == null) receive(intent)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    web = webView
    start()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    receive(intent)
  }

  private fun receive(intent: Intent?) {
    if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("text/") != true) return
    // Aberto pelos apps recentes, o Android repete o último intent.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return
    shared.addLast(text.take(4000))
    start()
  }

  private fun start() {
    if (delivering || web == null) return
    delivering = true
    deliver(100)
  }

  /** A página pode ainda estar carregando: tenta de novo até ela responder. */
  private fun deliver(tries: Int) {
    val view = web
    val text = shared.firstOrNull()
    if (view == null || text == null || tries == 0) {
      delivering = false
      return
    }
    view.evaluateJavascript("window.__share ? window.__share(${JSONObject.quote(text)}) : false") { reply ->
      if (reply == "true") {
        shared.removeFirstOrNull()
        deliver(100)
      } else {
        view.postDelayed({ deliver(tries - 1) }, 200)
      }
    }
  }
}
