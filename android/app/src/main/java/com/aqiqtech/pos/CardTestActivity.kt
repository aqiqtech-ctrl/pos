package com.aqiqtech.pos

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import io.nearpay.terminalsdk.SdkEnvironment
import io.nearpay.terminalsdk.Terminal
import io.nearpay.terminalsdk.TerminalConnection
import io.nearpay.terminalsdk.TerminalSDK
import io.nearpay.terminalsdk.User
import io.nearpay.terminalsdk.data.dto.Country
import io.nearpay.terminalsdk.data.dto.EmailLogin
import io.nearpay.terminalsdk.data.dto.LoginData
import io.nearpay.terminalsdk.data.dto.OtpResponse
import io.nearpay.terminalsdk.data.dto.Pagination
import io.nearpay.terminalsdk.data.dto.PurchaseResponse
import io.nearpay.terminalsdk.listeners.ConnectTerminalListener
import io.nearpay.terminalsdk.listeners.GetTerminalsListener
import io.nearpay.terminalsdk.listeners.ReadCardListener
import io.nearpay.terminalsdk.listeners.SendOTPEmailListener
import io.nearpay.terminalsdk.listeners.SendTransactionListener
import io.nearpay.terminalsdk.listeners.TerminalSDKInitializationListener
import io.nearpay.terminalsdk.listeners.VerifyEmailListener
import io.nearpay.terminalsdk.listeners.failures.ConnectTerminalFailure
import io.nearpay.terminalsdk.listeners.failures.GetTerminalsFailure
import io.nearpay.terminalsdk.listeners.failures.OTPEmailFailure
import io.nearpay.terminalsdk.listeners.failures.ReadCardFailure
import io.nearpay.terminalsdk.listeners.failures.SendTransactionFailure
import io.nearpay.terminalsdk.listeners.failures.VerifyEmailFailure
import java.util.UUID

/**
 * Tests a card tap on NearPay's sandbox. It never creates an Aqiq POS order.
 * Temporary: remove it once the cashier's Card button uses NearPay.
 */
class CardTestActivity : ComponentActivity() {

    private var sdk: TerminalSDK? = null
    private var terminal: Terminal? = null

    private lateinit var status: TextView
    private lateinit var email: EditText
    private lateinit var code: EditText
    private lateinit var btnStart: Button
    private lateinit var btnSend: Button
    private lateinit var btnVerify: Button
    private lateinit var btnPay: Button

    private val askPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { start() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        buildScreen()
        start()
    }

    // ---------- 1. start the kit ----------
    private fun start() {
        val missing = PERMISSIONS.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) {
            enable(btnStart)
            say("Allow location and phone access, then press Start. NearPay requires both.")
            return
        }
        enable()
        say("Starting NearPay sandbox…")
        try {
            sdk = TerminalSDK.Builder()
                .activity(this)
                .environment(SdkEnvironment.SANDBOX)
                .googleCloudProjectNumber(GOOGLE_CLOUD_PROJECT)
                .country(Country.SA)
                .initializationListener(object : TerminalSDKInitializationListener {
                    override fun onInitializationSuccess() = ui {
                        if (sdk?.isNfcEnabled(this@CardTestActivity) == false) {
                            enable(btnStart)
                            say("NFC is off, or this phone doesn't have it. Turn it on in Settings, then press Start.")
                        } else {
                            enable(btnSend, btnVerify)
                            say("NearPay started. Enter the email assigned to the test terminal and press Send code.")
                        }
                    }
                    override fun onInitializationFailure(error: Throwable) = failed("NearPay didn't start", error, btnStart)
                })
                .build()
        } catch (e: Throwable) {
            failed("NearPay didn't start", e, btnStart)
        }
    }

    // ---------- 2. sign in with an emailed code ----------
    private fun sendCode() {
        val address = email.text.toString().trim()
        if (address.isEmpty()) return say("Enter the email first.")
        enable()
        say("Sending the code…")
        attempt(btnSend) {
            sdk!!.sendOTP(EmailLogin(address), object : SendOTPEmailListener {
                override fun onSendOTPEmailSuccess(otpResponse: OtpResponse) = ui {
                    enable(btnSend, btnVerify)
                    say("Code sent. Check that email, type the code and press Sign in.")
                }
                override fun onSendOTPEmailFailure(otpEmailFailure: OTPEmailFailure) =
                    failed("Code not sent", otpEmailFailure, btnSend)
            })
        }
    }

    private fun verify() {
        val address = email.text.toString().trim()
        val digits = code.text.toString().trim()
        if (address.isEmpty() || digits.isEmpty()) return say("Enter the email and the code.")
        enable()
        say("Signing in…")
        attempt(btnSend, btnVerify) {
            sdk!!.verify(LoginData(email = address, code = digits), object : VerifyEmailListener {
                override fun onVerifyEmailSuccess(user: User) = ui { findTerminal(user) }
                override fun onVerifyEmailFailure(verifyEmailFailure: VerifyEmailFailure) =
                    failed("Sign-in failed", verifyEmailFailure, btnSend, btnVerify)
            })
        }
    }

    // ---------- 3. connect the test terminal ----------
    private fun findTerminal(user: User) {
        say("Signed in. Looking for the test terminal…")
        attempt(btnSend, btnVerify) {
            user.listTerminals(1, 10, null, object : GetTerminalsListener {
                override fun onGetTerminalsSuccess(terminalsConnection: List<TerminalConnection>, pagination: Pagination) = ui {
                    val first = terminalsConnection.firstOrNull()
                    if (first == null) {
                        enable(btnSend, btnVerify)
                        say("No terminal is assigned to this email. Assign one in the NearPay sandbox, then sign in again.")
                    } else connect(first)
                }
                override fun onGetTerminalsFailure(getTerminalsFailure: GetTerminalsFailure) =
                    failed("Couldn't list the terminals", getTerminalsFailure, btnSend, btnVerify)
            })
        }
    }

    private fun connect(connection: TerminalConnection) {
        say("Connecting the terminal. The first time can take a few minutes…")
        attempt(btnSend, btnVerify) {
            connection.connect(this, object : ConnectTerminalListener {
                override fun onConnectTerminalSuccess(terminal: Terminal) = ui {
                    this@CardTestActivity.terminal = terminal
                    enable(btnPay)
                    say("Ready. Terminal ${terminal.tid}")
                }
                override fun onConnectTerminalFailure(connectTerminalFailure: ConnectTerminalFailure) =
                    failed("Terminal not connected", connectTerminalFailure, btnSend, btnVerify)
            })
        }
    }

    // ---------- 4. tap a test card ----------
    private fun pay() {
        val id = UUID.randomUUID().toString()
        enable()
        say("Hold the test card on the back of the phone…")
        attempt(btnPay) {
            terminal!!.purchase(
                amount = TEST_AMOUNT,
                scheme = null,
                intentUUID = id,
                customerReferenceNumber = "aqiq-test",
                readCardListener = object : ReadCardListener {
                    override fun onReadCardSuccess() = say("Card read. Waiting for the bank's answer…")
                    override fun onReadCardFailure(readCardFailure: ReadCardFailure) = failed("Card not read", readCardFailure, btnPay)
                    override fun onReaderWaiting() = say("Hold the test card on the back of the phone…")
                    override fun onReaderReading() = say("Reading the card, keep it still…")
                    override fun onReaderRetry() = say("Try the card again.")
                    override fun onPinEntering() = say("Enter the test card's PIN.")
                    override fun onReaderError(error: String?) = say("Reader: ${error ?: "unknown error"}")
                    override fun onReaderFinished() = Unit
                    override fun onReadingStarted() = Unit
                    override fun onReaderDisplayed() = Unit
                    override fun onReaderClosed() = ui { enable(btnPay) }
                    override fun onReaderDismissed() = ui { enable(btnPay) }
                },
                sendTransactionListener = object : SendTransactionListener {
                    // "completed" only means the bank answered: a declined card also comes here
                    override fun onSendTransactionCompleted(purchaseResponse: PurchaseResponse) = ui {
                        enable(btnPay)
                        val result = purchaseResponse.status ?: "no status"
                        val approved = result.equals("approved", ignoreCase = true)
                        say("${if (approved) "✅ APPROVED" else "❌ NOT APPROVED"} (sandbox)\nStatus: $result\nAmount: ${purchaseResponse.details.amount}\nID: $id")
                    }
                    override fun onSendTransactionFailure(failure: SendTransactionFailure) =
                        failed("No answer from the bank. ID: $id", failure, btnPay)
                },
            )
        }
    }

    // ---------- helpers ----------
    private fun ui(block: () -> Unit) = runOnUiThread { if (!isDestroyed) block() }
    private fun say(text: String) = ui { status.text = text }
    private fun failed(what: String, why: Any, vararg retry: Button) = ui { enable(*retry); status.text = "$what\n\n$why" }
    private fun attempt(vararg retry: Button, block: () -> Unit) {
        try { block() } catch (e: Throwable) { failed("Something went wrong", e, *retry) }
    }
    private fun enable(vararg on: Button) = listOf(btnStart, btnSend, btnVerify, btnPay).forEach { it.isEnabled = it in on }

    private fun buildScreen() {
        val pad = (16 * resources.displayMetrics.density).toInt()
        fun text(value: String, size: Float) = TextView(this).apply { text = value; textSize = size; setTextColor(Color.BLACK); setPadding(0, pad / 2, 0, pad / 2) }
        fun button(label: String, click: () -> Unit) = Button(this).apply { text = label; isAllCaps = false; setOnClickListener { click() } }
        fun field(label: String, type: Int) = EditText(this).apply { hint = label; inputType = type; setSingleLine() }

        email = field("Email assigned to the terminal", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        code = field("Code from the email", InputType.TYPE_CLASS_NUMBER)
        btnStart = button("Start") { askPermissions.launch(PERMISSIONS) }
        btnSend = button("Send code") { sendCode() }
        btnVerify = button("Sign in") { verify() }
        btnPay = button("Pay with a test card (amount $TEST_AMOUNT)") { pay() }
        status = text("", 18f).apply { setTextIsSelectable(true) }

        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
            listOf<View>(
                text("NearPay card test", 24f), text("Sandbox only. No real money, and no café order is saved.", 15f),
                btnStart, email, btnSend, code, btnVerify, btnPay, status,
            ).forEach(::addView)
        }
        val scroll = ScrollView(this).apply { setBackgroundColor(Color.WHITE); addView(column) }
        ViewCompat.setOnApplyWindowInsetsListener(scroll) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(scroll)
        enable()
    }

    private companion object {
        const val GOOGLE_CLOUD_PROJECT = 909356973142L
        const val TEST_AMOUNT = 100L
        val PERMISSIONS = arrayOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.READ_PHONE_STATE,
        )
    }
}
