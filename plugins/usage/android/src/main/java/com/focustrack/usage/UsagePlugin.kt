package com.focustrack.usage

import android.app.Activity
import android.content.Context
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.provider.MediaStore
import android.provider.Settings
import android.webkit.WebView
import android.widget.Toast
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Channel
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin

@InvokeArg
class FileArgs {
    var path: String = ""
}

@InvokeArg
class EventsArgs {
    var since: Long = 0
    var until: Long = 0
}

@InvokeArg
class UpdateArgs {
    var url: String = ""
    lateinit var onProgress: Channel
}

/**
 * FocusTrack's view of Android screen time: foreground and screen events from
 * UsageStatsManager. Needs "Usage access", which only the user can grant.
 */
@TauriPlugin
class UsagePlugin(private val activity: Activity) : Plugin(activity) {

    /** Status-bar and navigation-bar heights in CSS pixels (dp). */
    @Volatile private var insetTop = 0f
    @Volatile private var insetBottom = 0f

    /**
     * Android draws the app edge to edge, but the WebView doesn't report the
     * system bars to CSS (env(safe-area-inset-*) stays 0), so measure them here.
     */
    override fun load(webView: WebView) {
        super.load(webView)
        SiteFilterVpn.startIfWanted(activity)
        // Android may have stopped the blocker while FocusTrack was closed.
        val ctx = activity.applicationContext
        Thread { BlockerWatch.check(ctx) }.start()
        ViewCompat.setOnApplyWindowInsetsListener(webView) { v, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val density = v.resources.displayMetrics.density
            insetTop = bars.top / density
            insetBottom = bars.bottom / density
            insets
        }
        webView.requestApplyInsets()
        StayRunning.apply(activity)
    }

    // The version with an activity needs AppCompat, which this plugin doesn't include.
    @Suppress("OVERRIDE_DEPRECATION", "DEPRECATION")
    override fun onResume() {
        StayRunning.apply(activity)
    }

    @Command
    fun insets(invoke: Invoke) {
        val ret = JSObject()
        ret.put("top", insetTop.toDouble())
        ret.put("bottom", insetBottom.toDouble())
        invoke.resolve(ret)
    }

    private fun granted(): Boolean = UsageReader.granted(activity)

    @Command
    fun hasAccess(invoke: Invoke) {
        BlockerWatch.off(activity) // remembers it's on, for a later warning
        val ret = JSObject()
        ret.put("granted", granted())
        invoke.resolve(ret)
    }

    @Command
    fun openAccessSettings(invoke: Invoke) {
        try {
            activity.startActivity(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
            invoke.resolve()
        } catch (e: Exception) {
            invoke.reject("Couldn't open the usage access settings: ${e.message}")
        }
    }

    @InvokeArg
    class BackgroundArgs {
        var dataDir: String = ""
    }

    @Command
    fun enableBackground(invoke: Invoke) {
        val args = invoke.parseArgs(BackgroundArgs::class.java)
        if (args.dataDir.isEmpty()) {
            invoke.reject("No data folder")
            return
        }
        BackgroundImport.schedule(activity.applicationContext, args.dataDir)
        invoke.resolve()
    }

    /** Blocking that was on and was switched off outside FocusTrack, and whether to remind. */
    @Command
    fun protectionStatus(invoke: Invoke) {
        val ret = JSObject()
        ret.put("off", JSArray(BlockerWatch.off(activity)))
        ret.put("reminders", BlockerWatch.reminders(activity))
        invoke.resolve(ret)
    }

    @InvokeArg
    class RemindersArgs {
        var on: Boolean = true
    }

    @Command
    fun setProtectionReminders(invoke: Invoke) {
        BlockerWatch.setReminders(activity, invoke.parseArgs(RemindersArgs::class.java).on)
        invoke.resolve()
    }

    /** Website blocking on the phone (#84): wanted, and whether its VPN runs. */
    @Command
    fun siteBlockingStatus(invoke: Invoke) {
        val ret = JSObject()
        ret.put("enabled", SiteFilterVpn.wanted(activity))
        ret.put("running", SiteFilterVpn.running)
        invoke.resolve(ret)
    }

    /** Turns website blocking on: Android asks once to allow the VPN. */
    @Command
    fun enableSiteBlocking(invoke: Invoke) {
        SiteFilterVpn.setWanted(activity, true)
        val consent = android.net.VpnService.prepare(activity)
        if (consent != null) {
            startActivityForResult(invoke, consent, "vpnConsent")
            return
        }
        SiteFilterVpn.startIfWanted(activity)
        val ret = JSObject()
        ret.put("enabled", true)
        invoke.resolve(ret)
    }

    @app.tauri.annotation.ActivityCallback
    private fun vpnConsent(invoke: Invoke, result: androidx.activity.result.ActivityResult) {
        val ok = result.resultCode == Activity.RESULT_OK
        SiteFilterVpn.setWanted(activity, ok)
        if (ok) SiteFilterVpn.startIfWanted(activity)
        val ret = JSObject()
        ret.put("enabled", ok)
        invoke.resolve(ret)
    }

    @Command
    fun disableSiteBlocking(invoke: Invoke) {
        SiteFilterVpn.setWanted(activity, false)
        BlockerWatch.setVpnRevoked(activity, false)
        SiteFilterVpn.stop(activity)
        invoke.resolve()
    }

    /**
     * FocusTrack's blocker (an accessibility service, #69): switched on, actually
     * running (Android stops it when it kills FocusTrack), whether FocusTrack may
     * restart it itself, and whether this is a Xiaomi phone (extra setup).
     */
    @Command
    fun blockingStatus(invoke: Invoke) {
        BlockerWatch.off(activity)
        val ret = JSObject()
        ret.put("enabled", Blocker.enabled(activity))
        ret.put("running", Blocker.running(activity))
        ret.put("canRepair", Blocker.canRepair(activity))
        ret.put("xiaomi", Blocker.xiaomi())
        ret.put("hideRecents", StayRunning.hideFromRecents(activity))
        invoke.resolve(ret)
    }

    @InvokeArg
    class HideRecentsArgs {
        var on: Boolean = true
    }

    @Command
    fun setHideRecents(invoke: Invoke) {
        val on = invoke.parseArgs(HideRecentsArgs::class.java).on
        activity.runOnUiThread {
            StayRunning.setHideFromRecents(activity, on)
            invoke.resolve()
        }
    }

    /** Where Autostart is allowed: MIUI's own list on Xiaomi, else App info. */
    @Command
    fun openAutostart(invoke: Invoke) {
        if (Blocker.xiaomi()) {
            try {
                activity.startActivity(StayRunning.autostartScreen())
                invoke.resolve()
                return
            } catch (e: Exception) {
                // Not on this MIUI version: App info has the switch too.
            }
        }
        openAppInfo(invoke)
    }

    /** Restarts a blocker Android stopped (where FocusTrack may); resolves with whether it runs now. */
    @Command
    fun repairBlocking(invoke: Invoke) {
        val ctx = activity.applicationContext
        Thread {
            Blocker.repair(ctx)
            val ret = JSObject()
            ret.put("running", Blocker.running(ctx))
            invoke.resolve(ret)
        }.start()
    }

    @Command
    fun openBlockingSettings(invoke: Invoke) {
        try {
            activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            invoke.resolve()
        } catch (e: Exception) {
            invoke.reject("Couldn't open the accessibility settings: ${e.message}")
        }
    }

    /**
     * Moves an export out of FocusTrack's own folder, which no file manager can
     * open (Android 11+), into the phone's Downloads. Resolves with where it is.
     */
    @Command
    fun publishDownload(invoke: Invoke) {
        val file = java.io.File(invoke.parseArgs(FileArgs::class.java).path)
        if (Build.VERSION.SDK_INT < 29) {
            invoke.resolve(JSObject().apply { put("path", file.absolutePath) })
            return
        }
        try {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, file.name)
                put(MediaStore.Downloads.MIME_TYPE, if (file.extension == "csv") "text/csv" else "application/json")
            }
            val resolver = activity.contentResolver
            val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw java.io.IOException("Android refused the file")
            resolver.openOutputStream(uri).use { out ->
                file.inputStream().use { it.copyTo(out!!) }
            }
            file.delete()
            invoke.resolve(JSObject().apply { put("path", "Downloads/${file.name}") })
        } catch (e: Exception) {
            invoke.reject("Couldn't save to Downloads: ${e.message}")
        }
    }

    /**
     * FocusTrack's App info page. For an APK installed outside the Play Store,
     * Android 13+ greys out the Accessibility switch until "Allow restricted
     * settings" (in this page's menu) is chosen (#84).
     */
    @Command
    fun openAppInfo(invoke: Invoke) {
        try {
            val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:${activity.packageName}"))
            activity.startActivity(i)
            invoke.resolve()
        } catch (e: Exception) {
            invoke.reject("Couldn't open App info: ${e.message}")
        }
    }

    @Volatile private var updating = false

    /**
     * Downloads the new APK, checks it and opens Android's installer (#156).
     * Without "install unknown apps", opens that screen and says why.
     */
    @Command
    fun installUpdate(invoke: Invoke) {
        val args = invoke.parseArgs(UpdateArgs::class.java)
        if (!UpdateInstaller.allowed(activity)) {
            val why = "Allow FocusTrack to install its updates, then tap Update again."
            try {
                activity.startActivity(UpdateInstaller.allowScreen(activity))
                Toast.makeText(activity, why, Toast.LENGTH_LONG).show()
                invoke.reject(why)
            } catch (e: Exception) {
                invoke.reject("Android won't let FocusTrack install updates: ${e.message}")
            }
            return
        }
        if (updating) {
            invoke.reject("The update is already downloading")
            return
        }
        updating = true
        val ctx = activity.applicationContext
        Thread {
            try {
                val file = UpdateInstaller.fetch(ctx, args.url) { percent ->
                    args.onProgress.send(JSObject().apply { put("percent", percent) })
                }
                UpdateInstaller.install(activity, file)
                invoke.resolve()
            } catch (e: Exception) {
                invoke.reject("Couldn't update: ${e.message}")
            } finally {
                updating = false
            }
        }.start()
    }

    @Command
    fun events(invoke: Invoke) {
        if (!granted()) {
            invoke.reject("Usage access isn't granted")
            return
        }
        val args = invoke.parseArgs(EventsArgs::class.java)
        val read = UsageReader.read(activity, args.since, args.until)
        val ret = JSObject()
        ret.put("events", read.getJSONArray("events"))
        ret.put("labels", read.getJSONObject("labels"))
        ret.put("home", read.getJSONArray("home"))
        invoke.resolve(ret)
    }
}
