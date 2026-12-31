package com.aqiqtech.pos

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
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
import io.nearpay.terminalsdk.data.dto.RefundResponse
import io.nearpay.terminalsdk.listeners.ConnectTerminalListener
import io.nearpay.terminalsdk.listeners.GetTerminalsListener
import io.nearpay.terminalsdk.listeners.ReadCardListener
import io.nearpay.terminalsdk.listeners.RefundTransactionListener
import io.nearpay.terminalsdk.listeners.SendOTPEmailListener
import io.nearpay.terminalsdk.listeners.SendTransactionListener
import io.nearpay.terminalsdk.listeners.TerminalSDKInitializationListener
import io.nearpay.terminalsdk.listeners.VerifyEmailListener
import io.nearpay.terminalsdk.listeners.failures.ConnectTerminalFailure
import io.nearpay.terminalsdk.listeners.failures.GetTerminalsFailure
import io.nearpay.terminalsdk.listeners.failures.OTPEmailFailure
import io.nearpay.terminalsdk.listeners.failures.ReadCardFailure
import io.nearpay.terminalsdk.listeners.failures.RefundTransactionFailure
import io.nearpay.terminalsdk.listeners.failures.SendTransactionFailure
import io.nearpay.terminalsdk.listeners.failures.VerifyEmailFailure
import kotlin.concurrent.thread

/**
 * Takes card taps on top of the cashier's Pay window (assets/card.js), without leaving the app.
 * The page keeps the payment ID until its order is saved, so every answer about a payment says
 * whether the card was charged: "approved", "declined" or "failed" (both not charged) or "unknown" (maybe charged).
 */
class CardPayments(
    private val activity: ComponentActivity,
    private val askPermissions: (Array<String>) -> Unit,
    private val answer: (state: String, text: String, id: String?, tid: String?) -> Unit,
) {
    private val saved = activity.getSharedPreferences("nearpay", Context.MODE_PRIVATE)
    private var sdk: TerminalSDK? = null
    private var ready = false
    private var terminal: Terminal? = null
    private var afterStart: (() -> Unit)? = null
    private var reading = false
    private var paying: String? = null // the payment ID the page is waiting for

    // ---------- called by the page ----------
    fun sendCode(email: String) {
        if (email.isEmpty()) return login("Enter the email first.")
        whenStarted {
            info("Sending the code…")
            sdk!!.sendOTP(EmailLogin(email), object : SendOTPEmailListener {
                override fun onSendOTPEmailSuccess(otpResponse: OtpResponse) = login("Code sent. Type it here and press Sign in.")
                override fun onSendOTPEmailFailure(otpEmailFailure: OTPEmailFailure) = login("Code not sent\n$otpEmailFailure")
            })
        }
    }

    fun signIn(email: String, code: String) {
        if (email.isEmpty() || code.isEmpty()) return login("Enter the email and the code.")
        whenStarted {
            info("Signing in…")
            sdk!!.verify(LoginData(email = email, code = code), object : VerifyEmailListener {
                override fun onVerifyEmailSuccess(user: User) = ui {
                    saved.edit().putString(USER, user.userUUID).apply()
                    connect(user) { answer("ready", "Ready. Press Pay now.", null, null) }
                }
                override fun onVerifyEmailFailure(verifyEmailFailure: VerifyEmailFailure) = login("Sign-in failed\n$verifyEmailFailure")
            })
        }
    }

    fun pay(id: String, amount: Long) = begin(id, amount) { purchase(id, amount) }

    /** Gives a payment back to the card that made it. The answer is "refunded", "declined", "failed" or "unknown". */
    fun refund(id: String, paymentId: String, amount: Long) = begin(id, amount) { giveBack(id, paymentId, amount) }

    private fun begin(id: String, amount: Long, tap: () -> Unit) {
        if (paying != null) return answer("failed", "Another card payment is still open.", id, null)
        paying = id
        if (amount <= 0) return failed("Wrong amount")
        whenStarted {
            if (terminal != null) return@whenStarted tap()
            val userId = saved.getString(USER, null)
                ?: return@whenStarted login("Sign in once with the email assigned to this shop's ${if (BuildConfig.CARD_LIVE) "" else "sandbox "}terminal in NearPay.")
            info("Connecting to NearPay…")
            thread {
                try {
                    val user = sdk!!.getUserByUUID(userId)
                    ui { connect(user) { tap() } }
                } catch (e: Throwable) {
                    login("Sign in to NearPay again.\n${e.message}")
                }
            }
        }
    }

    /** Drops a payment that has not reached the card reader yet. */
    fun cancel(id: String) { if (paying == id && !reading) paying = null }

    // ---------- start ----------
    private fun whenStarted(next: () -> Unit) {
        if (ready) return attempt(next)
        val starting = afterStart != null
        afterStart = next
        if (starting) return
        if (missing().isEmpty()) start() else {
            info("Allow location and phone access. NearPay requires both.")
            askPermissions(PERMISSIONS)
        }
    }

    fun onPermissionsAnswered() {
        if (missing().isEmpty()) start() else notStarted("NearPay needs location and phone access. Allow both in Settings.")
    }

    private fun missing() = PERMISSIONS.filter { activity.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }

    private fun start() {
        info("Starting NearPay…")
        try {
            sdk = TerminalSDK.Builder()
                .activity(activity)
                .environment(if (BuildConfig.CARD_LIVE) SdkEnvironment.PRODUCTION else SdkEnvironment.SANDBOX)
                .googleCloudProjectNumber(GOOGLE_CLOUD_PROJECT)
                .country(Country.SA)
                .initializationListener(object : TerminalSDKInitializationListener {
                    override fun onInitializationSuccess() = ui {
                        if (sdk?.isNfcEnabled(activity) == false) {
                            notStarted("NFC is off. Turn it on in Settings, then try again.")
                        } else {
                            ready = true
                            val next = afterStart
                            afterStart = null
                            if (next != null) attempt(next)
                        }
                    }
                    override fun onInitializationFailure(error: Throwable) = notStarted("NearPay didn't start\n$error")
                })
                .build()
        } catch (e: Throwable) {
            notStarted("NearPay didn't start\n$e")
        }
    }

    private fun notStarted(text: String) = ui { afterStart = null; failed(text) }

    // ---------- terminal ----------
    private fun connect(user: User, next: () -> Unit) = attempt {
        info("Connecting the terminal. The first time can take a few minutes…")
        user.listTerminals(1, 10, null, object : GetTerminalsListener {
            override fun onGetTerminalsSuccess(terminalsConnection: List<TerminalConnection>, pagination: Pagination) = ui {
                val first = terminalsConnection.firstOrNull()
                if (first == null) failed("No terminal is assigned to this email in NearPay.")
                // each terminal pays into its own bank account, so never guess between two
                else if (terminalsConnection.size > 1) failed("More than one terminal is assigned to this email. Keep only this shop's terminal on it in NearPay.")
                else attempt {
                    first.connect(activity, object : ConnectTerminalListener {
                        override fun onConnectTerminalSuccess(terminal: Terminal) = ui {
                            this@CardPayments.terminal = terminal
                            next()
                        }
                        override fun onConnectTerminalFailure(connectTerminalFailure: ConnectTerminalFailure) =
                            failed("Terminal not connected\n$connectTerminalFailure")
                    })
                }
            }
            override fun onGetTerminalsFailure(getTerminalsFailure: GetTerminalsFailure) =
                failed("Couldn't find the terminal\n$getTerminalsFailure")
        })
    }

    // ---------- the tap ----------
    private fun cardListener(id: String) = object : ReadCardListener {
        private var cardRead = false
        override fun onReadCardSuccess() = ui { cardRead = true; info("Card read. Waiting for the bank…") }
        override fun onReadCardFailure(readCardFailure: ReadCardFailure) = ui { if (!cardRead) failed("Card not read\n$readCardFailure") }
        override fun onReaderWaiting() = info("Hold the card on the back of the device…")
        override fun onReaderReading() = info("Reading the card, keep it still…")
        override fun onReaderRetry() = info("Try the card again.")
        override fun onPinEntering() = info("Enter the PIN.")
        override fun onReaderError(error: String?) = info("Reader: ${error ?: "unknown error"}")
        override fun onReaderFinished() = Unit
        override fun onReadingStarted() = Unit
        override fun onReaderDisplayed() = Unit
        override fun onReaderClosed() = Unit
        override fun onReaderDismissed() = ui { if (paying == id && !cardRead) failed("") } // closed or timed out: nothing happened
    }

    private fun giveBack(id: String, paymentId: String, amount: Long) {
        if (paying != id) return
        reading = true
        info("Hold the same card on the back of the device…")
        try { terminal!!.refund(
            amount = amount,
            scheme = null,
            intentUUID = paymentId,
            refundUUID = id,
            customerReferenceNumber = paymentId,
            readCardListener = cardListener(id),
            refundTransactionListener = object : RefundTransactionListener {
                override fun onRefundTransactionCompleted(refundResponse: RefundResponse) = ui {
                    val result = refundResponse.status
                    if (result.equals("approved", ignoreCase = true)) finished("refunded", "Refunded")
                    else if (result.equals("declined", ignoreCase = true)) declined()
                    else unknown(id)
                }
                override fun onRefundTransactionFailure(refundTransactionFailure: RefundTransactionFailure) = unknown(id)
            },
        ) } catch (e: Throwable) { unknown(id) }
    }

    private fun purchase(id: String, amount: Long) {
        if (paying != id) return
        reading = true
        info("Hold the card on the back of the device…")
        try { terminal!!.purchase(
            amount = amount,
            scheme = null,
            intentUUID = id,
            customerReferenceNumber = id,
            readCardListener = cardListener(id),
            sendTransactionListener = object : SendTransactionListener {
                // "completed" only means the bank answered: a declined card also comes here
                override fun onSendTransactionCompleted(purchaseResponse: PurchaseResponse) = ui {
                    val result = purchaseResponse.status
                    if (result.equals("approved", ignoreCase = true)) {
                        paying = null
                        reading = false
                        answer("approved", "Approved", id, terminal?.tid)
                    } else if (result.equals("declined", ignoreCase = true)) declined()
                    else unknown(id)
                }
                override fun onSendTransactionFailure(failure: SendTransactionFailure) =
                    unknown(id)
            },
        ) } catch (e: Throwable) { unknown(id) }
    }

    // ---------- helpers ----------
    private fun ui(block: () -> Unit) = activity.runOnUiThread { if (!activity.isDestroyed) block() }
    private fun info(text: String) = ui { answer("info", text, paying, null) }
    private fun login(text: String) = finished("login", text)
    private fun failed(text: String) = finished("failed", text)
    private fun declined() = finished("declined", "❌ Card declined. Not charged. Try another card.\nالبطاقة مرفوضة ولم يتم الخصم. جرّب بطاقة أخرى")
    private fun unknown(id: String) = ui { paying = null; reading = false; answer("unknown", "No clear answer", id, null) }
    private fun finished(state: String, text: String) = ui {
        val id = paying
        paying = null
        reading = false
        answer(state, text, id, terminal?.tid)
    }
    private fun attempt(block: () -> Unit) {
        try { block() } catch (e: Throwable) { failed("Something went wrong\n$e") }
    }

    private companion object {
        const val GOOGLE_CLOUD_PROJECT = 909356973142L
        const val USER = "user"
        val PERMISSIONS = arrayOf(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.READ_PHONE_STATE,
        )
    }
}
