package com.aqiqtech.pos

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** Shows the Aqiq POS website as an app, and lets it use the printer and take card payments. */
class MainActivity : ComponentActivity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(it.resultCode, it.data))
        fileCallback = null
    }

    private var page: JavaScriptReplyProxy? = null
    private val askCardPermissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { cards.onPermissionsAnswered() }
    private val cards: CardPayments by lazy {
        CardPayments(this, { askCardPermissions.launch(it) }) { state, text, id, tid ->
            page?.postMessage(JSONObject().put("state", state).put("text", text).put("id", id).put("tid", tid).toString())
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        web = WebView(this)
        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#C2410C"))
            addView(web)
        }
        setContentView(root)
        // keep the page clear of the status bar, navigation bar and keyboard
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // keeps the cashier signed in
            allowFileAccess = false
            allowContentAccess = false
        }
        web.webViewClient = PosClient()
        web.webChromeClient = PosChrome()
        connectPage()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() = goBack()
        })
        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) web.loadUrl(HOME)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onDestroy() {
        web.destroy()
        super.onDestroy()
    }

    // ---------- printing and card payments ----------
    // window.print() does nothing inside an Android app, so it is passed to Android's printing.
    // Only pages from pos.aqiqtech.com can reach this.
    private fun connectPage() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        ) {
            Toast.makeText(this, "Update Android System WebView to print and take cards", Toast.LENGTH_LONG).show()
            return
        }
        val origins = setOf(ORIGIN)
        WebViewCompat.addWebMessageListener(web, "AqiqAndroid", origins) { _, message, _, isMainFrame, reply ->
            if (!isMainFrame) return@addWebMessageListener
            val data = runCatching { JSONObject(message.data ?: "") }.getOrNull() ?: return@addWebMessageListener
            when (data.optString("type")) {
                "print" -> print(data.optDouble("w", 80.0), data.optDouble("h", 200.0))
                "card-code" -> { page = reply; cards.sendCode(data.optString("email")) }
                "card-login" -> { page = reply; cards.signIn(data.optString("email"), data.optString("code")) }
                "card-pay" -> { page = reply; cards.pay(data.optString("id"), data.optLong("amount")) }
                "card-refund" -> { page = reply; cards.refund(data.optString("id"), data.optString("paymentId"), data.optLong("amount")) }
                "card-cancel" -> cards.cancel(data.optString("id"))
            }
        }
        WebViewCompat.addDocumentStartJavaScript(web, PRINT_SCRIPT, origins)
        val cardScript = assets.open("card.js").bufferedReader().use { it.readText() }
        WebViewCompat.addDocumentStartJavaScript(web, "window.AQIQ_CARD_LIVE = ${BuildConfig.CARD_LIVE};\n$cardScript", origins)
    }

    private fun print(widthMm: Double, heightMm: Double) {
        fun mils(mm: Double) = (mm / 25.4 * 1000).toInt().coerceIn(1000, 200_000)
        val attributes = PrintAttributes.Builder()
            .setMediaSize(PrintAttributes.MediaSize("receipt", "Receipt", mils(widthMm), mils(heightMm)))
            .setColorMode(PrintAttributes.COLOR_MODE_MONOCHROME)
            .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
            .build()
        val manager = getSystemService(Context.PRINT_SERVICE) as PrintManager
        runCatching { manager.print("Aqiq POS receipt", web.createPrintDocumentAdapter("receipt"), attributes) }
            .onFailure { Toast.makeText(this, "Couldn't open the printer", Toast.LENGTH_LONG).show() }
    }

    // ---------- back button ----------
    // Closes the open window on the page. Never throws away an order: otherwise it only hides the app.
    private fun goBack() {
        web.evaluateJavascript(BACK_SCRIPT) { closed -> if (closed != "true") moveTaskToBack(true) }
    }

    // ---------- web page ----------
    private inner class PosClient : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val url = request.url
            if (url.scheme == "https" && url.host == HOST) return false
            // anything else opens outside the app
            if (url.scheme in setOf("https", "tel", "mailto")) {
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, url)) }
            }
            return true
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (request.isForMainFrame) view.loadDataWithBaseURL(null, OFFLINE_PAGE, "text/html", "utf-8", null)
        }
    }

    private inner class PosChrome : WebChromeClient() {
        override fun onShowFileChooser(
            view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams,
        ): Boolean {
            fileCallback?.onReceiveValue(null)
            fileCallback = callback
            return runCatching { pickFile.launch(params.createIntent()) }.onFailure {
                fileCallback = null
            }.isSuccess
        }
    }

    private companion object {
        const val HOST = "pos.aqiqtech.com"
        const val ORIGIN = "https://$HOST"
        const val HOME = "$ORIGIN/index.html"

        // receipt.js writes the paper size as "@page { size: 80mm 143mm; ... }"
        const val PRINT_SCRIPT = """
            window.print = function () {
              var css = (document.getElementById('receipt-page') || {}).textContent || '';
              var m = css.match(/size:\s*([\d.]+)mm\s+([\d.]+)mm/) || [0, 80, 200];
              AqiqAndroid.postMessage(JSON.stringify({ type: 'print', w: Number(m[1]), h: Number(m[2]) }));
            };
        """

        const val BACK_SCRIPT = """
            (function () {
              var open = Array.prototype.slice.call(document.querySelectorAll('.modal:not(.hidden)')).pop();
              if (open) { open.click(); return true; }
              return false;
            })()
        """

        const val OFFLINE_PAGE = """
            <meta name="viewport" content="width=device-width">
            <body style="font-family:sans-serif;text-align:center;padding:30vh 24px 0">
            <h2>No internet connection</h2><p dir="rtl">لا يوجد اتصال بالإنترنت</p>
            <a href="$HOME" style="display:inline-block;padding:14px 28px;border-radius:10px;background:#c2410c;color:#fff;text-decoration:none">Try again</a>
        """
    }
}
