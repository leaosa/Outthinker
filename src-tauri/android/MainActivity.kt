package com.leaosa.outthinker

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import kotlin.concurrent.thread

/**
 * Recebe textos, links e imagens pelo Compartilhar do Android e entrega para a interface (window.__shareImage e
 * window.__share em src/main.ts). Tudo passa de um lado para o outro dentro do app, sem rede.
 */
class MainActivity : TauriActivity() {
  private class Share(val text: String, val images: List<Uri>, val type: String, val dropped: Int)

  private var web: WebView? = null
  private val shared = ArrayDeque<Share>()
  private var delivering = false

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    // Girar a tela recria a activity com o mesmo intent: não guarda de novo.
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
    if (intent?.action != Intent.ACTION_SEND && intent?.action != Intent.ACTION_SEND_MULTIPLE) return
    // Aberto pelos apps recentes, o Android repete o último intent.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val type = intent.type ?: ""
    val all = if (type.startsWith("text/")) emptyList() else streams(intent)
    // Só arquivos de outros apps: um file:// ou um endereço do próprio app não é aceito.
    val images = all.filter { it.scheme == "content" && it.authority?.startsWith(packageName) != true }
    val body = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString() ?: ""
    // O Keep manda o título da nota separado do texto.
    val title = intent.getStringExtra(Intent.EXTRA_SUBJECT) ?: ""
    val text = if (title.isBlank() || body.isBlank() || body.startsWith(title)) body else "$title\n$body"
    if (text.isBlank() && all.isEmpty()) return
    val taken = images.take(MAX_IMAGES)
    shared.addLast(Share(text.take(MAX_TEXT), taken, type, all.size - taken.size))
    start()
  }

  @Suppress("DEPRECATION")
  private fun streams(intent: Intent): List<Uri> = try {
    val new = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
    if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
      (if (new) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM))?.filterNotNull() ?: emptyList()
    } else {
      listOfNotNull(if (new) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
    }
  } catch (e: RuntimeException) {
    emptyList()
  }

  private fun start() {
    if (delivering || web == null || shared.isEmpty()) return
    delivering = true
    waitPage(100)
  }

  /** A página pode ainda estar carregando: tenta de novo até ela responder. */
  private fun waitPage(tries: Int) {
    val view = web
    if (view == null || tries == 0) {
      delivering = false
      return
    }
    view.evaluateJavascript("!!window.__share") { reply ->
      if (reply == "true") sendNext() else view.postDelayed({ waitPage(tries - 1) }, 200)
    }
  }

  private fun sendNext() {
    val share = shared.removeFirstOrNull()
    if (share == null) {
      delivering = false
      return
    }
    sendImages(share, 0, share.dropped)
  }

  /** Uma imagem por vez, lida fora da tela para o app não travar. */
  private fun sendImages(share: Share, index: Int, failed: Int) {
    val uri = share.images.getOrNull(index)
    if (uri == null) {
      web?.evaluateJavascript("window.__share(${JSONObject.quote(share.text)}, $failed)") { sendNext() } ?: run { delivering = false }
      return
    }
    thread {
      val bytes = read(uri)
      val type = typeOf(uri, share.type)
      runOnUiThread {
        if (bytes == null || bytes.isEmpty()) sendImages(share, index + 1, failed + 1)
        else sendChunk(bytes, type, 0) { sendImages(share, index + 1, failed) }
      }
    }
  }

  private fun sendChunk(bytes: ByteArray, type: String, from: Int, done: () -> Unit) {
    val view = web
    if (view == null) {
      delivering = false
      return
    }
    val size = minOf(CHUNK, bytes.size - from)
    val last = from + size >= bytes.size
    val data = Base64.encodeToString(bytes, from, size, Base64.NO_WRAP)
    view.evaluateJavascript("window.__shareImage(${JSONObject.quote(type)}, \"$data\", $last)") {
      if (last) done() else sendChunk(bytes, type, from + size, done)
    }
  }

  private fun typeOf(uri: Uri, fallback: String): String = try {
    contentResolver.getType(uri) ?: fallback
  } catch (e: Exception) {
    fallback
  }

  /** Nulo quando o outro app não deixa ler ou quando a imagem é grande demais. */
  private fun read(uri: Uri): ByteArray? {
    try {
      contentResolver.openInputStream(uri)?.use { input ->
        val out = ByteArrayOutputStream()
        val part = ByteArray(64 * 1024)
        var n = input.read(part)
        while (n >= 0) {
          if (out.size() + n > MAX_BYTES) return null
          out.write(part, 0, n)
          n = input.read(part)
        }
        return out.toByteArray()
      }
    } catch (e: Exception) {
      return null
    }
    return null
  }

  private companion object {
    const val MAX_TEXT = 100_000
    const val MAX_IMAGES = 20
    const val MAX_BYTES = 30 * 1024 * 1024
    /** Múltiplo de 3: cada pedaço é um base64 completo. */
    const val CHUNK = 384 * 1024
  }
}
