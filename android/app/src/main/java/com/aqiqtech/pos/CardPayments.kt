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
import kotlin.concurrent.thread

/**
 * Takes card taps on top of the cashier's Pay window (assets/card.js), without leaving the app.
 * SANDBOX only. Before production, an approved payment must be saved with its order, so that a
 * failed save can never lead to charging the customer twice.
 */
class CardPayments(
    private val activity: ComponentActivity,
    private val askPermissions: (Array<String>) -> Unit,
    private val answer: (state: String, text: String) -> Unit,
) {
    private val saved = activity.getSharedPreferences("nearpay", Context.MODE_PRIVATE)
    private var sdk: TerminalSDK? = null
    private var ready = false
    private var terminal: Terminal? = null
    private var afterStart: (() -> Unit)? = null
    private var paying = false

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
                    saved.edit().putString(USER, user.userUUID()).apply()
                    connect(user) { answer("ready", "Ready. Press Tap card.") }
                }
                override fun onVerifyEmailFailure(verifyEmailFailure: VerifyEmailFailure) = login("Sign-in failed\n$verifyEmailFailure")
            })
        }
    }

    fun pay(amount: Long) {
        if (amount <= 0) return failed("Wrong amount")
        if (paying) return
        whenStarted {
            if (terminal != null) return@whenStarted purchase(amount)
            val id = saved.getString(USER, null)
                ?: return@whenStarted login("Sign in once with the email assigned to the NearPay test terminal.")
            info("Connecting to NearPay…")
            thread {
                try {
                    val user = sdk!!.getUserByUUID(id)
                    ui { connect(user) { purchase(amount) } }
                } catch (e: Throwable) {
                    login("Sign in to NearPay again.\n${e.message}")
                }
            }
        }
    }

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
                .environment(SdkEnvironment.SANDBOX)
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
    private fun purchase(amount: Long) = attempt {
        val id = UUID.randomUUID().toString()
        var cardRead = false
        paying = true
        info("Hold the card on the back of the device…")
        terminal!!.purchase(
            amount = amount,
            scheme = null,
            intentUUID = id,
            customerReferenceNumber = "aqiq-test",
            readCardListener = object : ReadCardListener {
                override fun onReadCardSuccess() = ui { cardRead = true; info("Card read. Waiting for the bank…") }
                override fun onReadCardFailure(readCardFailure: ReadCardFailure) = failed("Card not read\n$readCardFailure")
                override fun onReaderWaiting() = info("Hold the card on the back of the device…")
                override fun onReaderReading() = info("Reading the card, keep it still…")
                override fun onReaderRetry() = info("Try the card again.")
                override fun onPinEntering() = info("Enter the PIN.")
                override fun onReaderError(error: String?) = info("Reader: ${error ?: "unknown error"}")
                override fun onReaderFinished() = Unit
                override fun onReadingStarted() = Unit
                override fun onReaderDisplayed() = Unit
                override fun onReaderClosed() = Unit
                override fun onReaderDismissed() = ui { if (paying && !cardRead) failed("Cancelled. The card was not charged.") }
            },
            sendTransactionListener = object : SendTransactionListener {
                // "completed" only means the bank answered: a declined card also comes here
                override fun onSendTransactionCompleted(purchaseResponse: PurchaseResponse) = ui {
                    paying = false
                    val result = purchaseResponse.status ?: "no status"
                    val details = "Amount: ${purchaseResponse.details.amount}\nID: $id"
                    if (result.equals("approved", ignoreCase = true)) answer("approved", "✅ APPROVED (test)\n$details")
                    else answer("failed", "❌ NOT APPROVED: $result\n$details")
                }
                override fun onSendTransactionFailure(failure: SendTransactionFailure) =
                    failed("No answer from the bank. Check NearPay before charging again.\nID: $id\n$failure")
            },
        )
    }

    // ---------- helpers ----------
    private fun ui(block: () -> Unit) = activity.runOnUiThread { if (!activity.isDestroyed) block() }
    private fun info(text: String) = ui { answer("info", text) }
    private fun login(text: String) = ui { answer("login", text) }
    private fun failed(text: String) = ui { paying = false; answer("failed", text) }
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
