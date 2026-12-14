package com.focustrack.usage

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import android.window.OnBackInvokedDispatcher

/**
 * FocusTrack's screen over a blocked app (#69). The blocker normally shows the
 * same screen as an overlay ([BlockScreen]); this activity is the fallback.
 */
class BlockActivity : Activity() {
    private lateinit var screen: BlockScreen

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        screen = BlockScreen(this, onClose = { goHome() }, onExtend = { addTime(it) })
        setContentView(screen.root)
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goHome() }
        }
        show(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        show(intent)
    }

    private fun show(i: Intent) {
        screen.show(
            i.getStringExtra("package")?.let { label(it) } ?: "This app",
            i.getStringExtra("title") ?: "Blocked",
            i.getStringExtra("message") ?: "",
            i.getStringExtra("quote"),
            i.getLongExtra("limitId", -1),
            i.getBooleanExtra("canExtend", false),
        )
    }

    @Deprecated("Android 12 and older")
    override fun onBackPressed() {
        goHome()
    }

    private fun goHome() {
        startActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        finish()
    }

    private fun addTime(id: Long) {
        Thread {
            val error = Blocker.extendNow(this, id)
            runOnUiThread {
                if (error.isEmpty()) {
                    Toast.makeText(this, "15 more minutes", Toast.LENGTH_SHORT).show()
                    finish() // back to the app
                } else {
                    screen.extendFailed()
                    Toast.makeText(this, error, Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }
}
