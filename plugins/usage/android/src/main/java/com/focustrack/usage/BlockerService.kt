package com.focustrack.usage

import android.accessibilityservice.AccessibilityService
import android.content.pm.PackageManager
import android.graphics.PixelFormat
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.Toast
import java.util.concurrent.atomic.AtomicBoolean

/**
 * FocusTrack's blocker (#69). Android tells it which app comes to the front;
 * it only reads the app's package name (never window contents), and shows
 * FocusTrack's block screen over apps that are over their limit or blocked
 * by a focus session.
 */
class BlockerService : AccessibilityService() {
    private val handler = Handler(Looper.getMainLooper())
    private var current: String? = null
    private var essentials: Set<String> = emptySet()
    private var essentialsAt = 0L
    private var lastRefresh = 0L
    private val refreshing = AtomicBoolean(false)
    private val warned = HashSet<String>()
    private val recheck = Runnable { check() }
    /** The block screen, drawn over everything by this service (no extra permission needed). */
    private var overlay: BlockScreen? = null
    private var overlayPkg: String? = null
    /** #32: the pause before a distracting app, and the app it's for. */
    private var pauseView: PauseScreen? = null
    private var pausePkg: String? = null
    /** Only switching to an app gets a pause, not staying in it. */
    private var switched = false
    // The "focus is on" notification follows the plan, which FocusTrack rewrites
    // when a session starts or ends.
    private val notice = object : Runnable {
        override fun run() {
            FocusNotice.update(this@BlockerService)
            handler.postDelayed(this, 15_000)
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        essentials = Blocker.essentials(this)
        essentialsAt = System.currentTimeMillis()
        // Website blocking (#84) comes back with the blocker, e.g. after a restart.
        SiteFilterVpn.startIfWanted(this)
        BlockerWatch.clear(this)
        handler.post(notice)
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event?.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return
        // The keyboard and system bars open over the app in front; it's still in front.
        if (pkg == "com.android.systemui" || pkg == Blocker.keyboard(this)) return
        val now = System.currentTimeMillis()
        if (now - essentialsAt > 10 * 60_000) {
            essentials = Blocker.essentials(this) // the default dialer or home screen may change
            essentialsAt = now
        }
        // Left the paused app some other way (Home, Recents): the pause goes too.
        if (pausePkg != null && pkg != pausePkg && pkg != packageName) hidePause()
        switched = pkg != current
        current = pkg
        check()
        switched = false
        refreshSoon(now)
    }

    override fun onInterrupt() {}

    override fun onDestroy() {
        hideOverlay()
        hidePause()
        handler.removeCallbacks(recheck)
        handler.removeCallbacks(notice)
        FocusNotice.cancel(this)
        super.onDestroy()
    }

    private fun label(pkg: String): String = try {
        val pm = packageManager
        @Suppress("DEPRECATION")
        pm.getApplicationLabel(pm.getApplicationInfo(pkg, PackageManager.GET_META_DATA)).toString()
    } catch (e: Exception) {
        pkg
    }

    private fun check() {
        handler.removeCallbacks(recheck)
        val pkg = current ?: return
        val d = try {
            Blocker.decide(this, pkg, label(pkg), System.currentTimeMillis(), essentials)
        } catch (e: Exception) {
            Blocker.Decision.Allow
        }
        handle(d, pkg)
    }

    private fun handle(d: Blocker.Decision, pkg: String) {
        when (d) {
            is Blocker.Decision.Pause -> if (switched && pausePkg != pkg) showPause(d, pkg) else handle(d.otherwise, pkg)
            is Blocker.Decision.Block -> {
                Blocker.urge(this, pkg, label(pkg), "blocked")
                block(d, pkg)
            }
            is Blocker.Decision.Warn -> {
                val key = "${d.limitId}:${java.text.SimpleDateFormat("yyyy-MM-dd").format(java.util.Date())}"
                if (warned.add(key)) Toast.makeText(this, d.message, Toast.LENGTH_LONG).show()
                handler.postDelayed(recheck, d.inMs + 500)
            }
            is Blocker.Decision.Later -> handler.postDelayed(recheck, d.ms)
            Blocker.Decision.Allow -> {}
        }
    }

    /**
     * Leaves the blocked app (to the home screen) and shows the block screen
     * over it. The service draws it itself: some phones (Xiaomi) don't let an
     * app open its own screens from the background, so [BlockActivity] there
     * never appears; it's only the fallback.
     */
    private fun block(d: Blocker.Decision.Block, pkg: String) {
        performGlobalAction(GLOBAL_ACTION_HOME)
        if (!showOverlay(d, pkg)) Blocker.showBlock(this, d, pkg)
    }

    private fun showOverlay(d: Blocker.Decision.Block, pkg: String): Boolean = try {
        val screen = overlay ?: BlockScreen(this, "OK", onClose = { hideOverlay() }, onExtend = { addTime(it) }).also { s ->
            s.root.isFocusableInTouchMode = true
            s.root.setOnKeyListener { _, code, e ->
                if (code == KeyEvent.KEYCODE_BACK && e.action == KeyEvent.ACTION_UP) hideOverlay()
                code == KeyEvent.KEYCODE_BACK
            }
            val lp = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                // Under the status bar too, so nothing of the app or wallpaper shows above it.
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.OPAQUE,
            )
            (getSystemService(WINDOW_SERVICE) as WindowManager).addView(s.root, lp)

            s.root.requestFocus()
            overlay = s
        }
        overlayPkg = pkg
        screen.show(d.title, d.message, d.quote, d.limitId, d.canExtend)
        true
    } catch (e: Exception) {
        Log.w("FocusTrack", "block overlay failed", e)
        overlay = null
        false
    }

    /** #32: the breathing pause over the app; "Not now" goes to the home screen. */
    private fun showPause(d: Blocker.Decision.Pause, pkg: String) {
        val name = label(pkg)
        try {
            val screen = pauseView ?: PauseScreen(
                this,
                onNotNow = {
                    pausePkg?.let { Blocker.urge(this, it, label(it), "resisted") }
                    hidePause()
                    performGlobalAction(GLOBAL_ACTION_HOME)
                },
                onOpen = {
                    pausePkg?.let {
                        Blocker.allowAfterPause(it, d.allowMins, System.currentTimeMillis())
                        Blocker.urge(this, it, label(it), "opened")
                    }
                    hidePause()
                },
            ).also { s ->
                // Back means "Not now".
                s.root.isFocusableInTouchMode = true
                s.root.setOnKeyListener { _, code, e ->
                    if (code == KeyEvent.KEYCODE_BACK && e.action == KeyEvent.ACTION_UP) {
                        pausePkg?.let { Blocker.urge(this, it, label(it), "resisted") }
                        hidePause()
                        performGlobalAction(GLOBAL_ACTION_HOME)
                    }
                    code == KeyEvent.KEYCODE_BACK
                }
                val lp = WindowManager.LayoutParams(
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.MATCH_PARENT,
                    WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                    PixelFormat.OPAQUE,
                )
                (getSystemService(WINDOW_SERVICE) as WindowManager).addView(s.root, lp)
                s.root.requestFocus()
                pauseView = s
            }
            pausePkg = pkg
            screen.show(name, d.secs, d.allowMins)
        } catch (e: Exception) {
            Log.w("FocusTrack", "pause overlay failed", e)
            pauseView = null
            pausePkg = null
        }
    }

    private fun hidePause() {
        val s = pauseView ?: return
        s.stop()
        pauseView = null
        pausePkg = null
        try {
            (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(s.root)
        } catch (e: Exception) {
        }
    }

    private fun hideOverlay() {
        val s = overlay ?: return
        overlay = null
        try {
            (getSystemService(WINDOW_SERVICE) as WindowManager).removeView(s.root)
        } catch (e: Exception) {
        }
    }

    /** "+15 minutes" on the overlay: adds the time, then reopens the app (where allowed). */
    private fun addTime(limitId: Long) {
        val pkg = overlayPkg
        Thread {
            val error = Blocker.extendNow(this, limitId)
            handler.post {
                if (error.isEmpty()) {
                    hideOverlay()
                    Toast.makeText(this, "15 more minutes", Toast.LENGTH_SHORT).show()
                    pkg?.let { p ->
                        try {
                            packageManager.getLaunchIntentForPackage(p)?.let { startActivity(it.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
                        } catch (e: Exception) {
                        }
                    }
                } else {
                    overlay?.extendFailed()
                    Toast.makeText(this, error, Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    /**
     * Every couple of minutes while the phone is in use, import screen time,
     * sync and rewrite the plan (FocusTrack may be closed), then check again.
     */
    private fun refreshSoon(now: Long) {
        if (now - lastRefresh < 2 * 60_000 || !refreshing.compareAndSet(false, true)) return
        lastRefresh = now
        Thread {
            try {
                BackgroundImport.runNow(applicationContext)
            } finally {
                refreshing.set(false)
                handler.post {
                    check()
                    SiteFilterVpn.startIfWanted(this)
                    FocusNotice.update(this)
                }
            }
        }.start()
    }
}
