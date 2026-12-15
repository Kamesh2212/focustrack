package com.focustrack.usage

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import android.provider.Settings

/**
 * Keeps an eye on blocking. Checked when FocusTrack opens and by the background
 * job.
 *
 * - Android stops the blocker when it kills FocusTrack (on Xiaomi, swiping
 *   FocusTrack away in Recents does that) and doesn't start it again while its
 *   switch stays on: restarts it where FocusTrack may, otherwise says so.
 * - App blocking, usage access or website blocking that was on and was switched
 *   off outside FocusTrack (Android's settings, another VPN, a force stop): says
 *   so, unless the user turned those reminders off. Never blocks the way there.
 */
object BlockerWatch {
    private const val CHANNEL = "focustrack_blocker_stopped"
    private const val ID = 4202
    private const val PREFS = "focustrack_blocker_watch"
    private const val STOPPED_STAMP = "notified"
    private const val NOTIFY_EVERY_MS = 3 * 60 * 60_000L
    private const val OFF_CHANNEL = "focustrack_protection_off"
    private const val OFF_ID = 4204
    const val APPS = "apps"
    const val USAGE = "usage"
    const val SITES = "sites"
    private const val WAS_APPS = "wasAppBlocking"
    private const val WAS_USAGE = "wasUsageAccess"
    private const val VPN_REVOKED = "vpnRevoked"
    private const val REMINDERS = "offReminders"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun reminders(ctx: Context): Boolean = prefs(ctx).getBoolean(REMINDERS, true)

    fun setReminders(ctx: Context, on: Boolean) {
        prefs(ctx).edit().putBoolean(REMINDERS, on).apply()
        if (!on) cancel(ctx, OFF_ID)
    }

    /** Android or another VPN took website blocking away, or it's back / turned off in FocusTrack. */
    fun setVpnRevoked(ctx: Context, revoked: Boolean) {
        prefs(ctx).edit().putBoolean(VPN_REVOKED, revoked).apply()
    }

    /**
     * What was on and no longer is ([APPS], [USAGE], [SITES]); also remembers
     * what is on now. Something never turned on isn't listed.
     */
    fun off(ctx: Context): List<String> {
        val p = prefs(ctx)
        val off = ArrayList<String>()
        fun track(on: Boolean, key: String, name: String) {
            if (on) {
                if (!p.getBoolean(key, false)) p.edit().putBoolean(key, true).apply()
            } else if (p.getBoolean(key, false)) {
                off.add(name)
            }
        }
        // Not while a repair has the blocker out of the list for a moment.
        track(synchronized(Blocker) { Blocker.enabled(ctx) }, WAS_APPS, APPS)
        track(UsageReader.granted(ctx), WAS_USAGE, USAGE)
        val siteOff = if (SiteFilterVpn.wanted(ctx)) {
            // Android's VPN permission is gone (another VPN has it now).
            !SiteFilterVpn.running && VpnService.prepare(ctx) != null
        } else {
            p.getBoolean(VPN_REVOKED, false)
        }
        if (siteOff) off.add(SITES)
        if (off.isEmpty()) cancel(ctx, OFF_ID)
        return off
    }

    /** Not on the main thread (may wait a few seconds). */
    fun check(ctx: Context) {
        val off = off(ctx)
        if (off.isNotEmpty() && reminders(ctx)) notifyOff(ctx, off)
        if (!Blocker.enabled(ctx) || Blocker.running(ctx)) {
            clear(ctx)
            return
        }
        // Just started (e.g. after a restart of the phone): give Android a moment to start it.
        Thread.sleep(15_000)
        if (Blocker.running(ctx) || !Blocker.enabled(ctx)) {
            clear(ctx)
            return
        }
        if (Blocker.repair(ctx) && Blocker.running(ctx)) {
            clear(ctx)
            return
        }
        notifyStopped(ctx)
    }

    /** The blocker isn't running and can't be restarted by FocusTrack: says so now, not after the next job. */
    fun warnStopped(ctx: Context) {
        prefs(ctx).edit().remove(STOPPED_STAMP).apply()
        notifyStopped(ctx)
    }

    /** The blocker runs (again): the "stopped" warning goes, and the next stop warns at once. */
    fun clear(ctx: Context) {
        cancel(ctx, ID)
        prefs(ctx).edit().remove(STOPPED_STAMP).apply()
    }

    private fun cancel(ctx: Context, id: Int) {
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.cancel(id)
    }

    private fun notifyStopped(ctx: Context) {
        val text = "Android stopped it" + (if (Blocker.xiaomi()) " (on Xiaomi, swiping FocusTrack away in Recents does that)" else "") +
            ". Tap, open FocusTrack app blocking, and turn it off and on again. " +
            "To keep it running, see Stay running in FocusTrack's settings."
        post(
            ctx, ID, CHANNEL, "App blocking stopped", "When Android stops FocusTrack's app blocking",
            STOPPED_STAMP, "FocusTrack app blocking stopped", text, Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),
        )
    }

    /** Tapping it opens the screen that turns the first of them back on. */
    private fun notifyOff(ctx: Context, off: List<String>) {
        val names = off.joinToString(", ") {
            when (it) {
                APPS -> "app blocking"
                USAGE -> "usage access"
                else -> "website blocking"
            }
        }
        val open = when (off.first()) {
            APPS -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            USAGE -> Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
            // Website blocking's switch is in FocusTrack, not in Android's settings.
            else -> ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return
        }
        post(
            ctx, OFF_ID, OFF_CHANNEL, "Protection is off", "When blocking you turned on has been switched off",
            "offNotified", "FocusTrack protection is off", "Switched off: $names. Tap to turn it back on.", open,
        )
    }

    /** A warning, at most every few hours (`stamp` remembers when). */
    private fun post(
        ctx: Context, id: Int, channel: String, channelName: String, about: String,
        stamp: String, title: String, text: String, tap: Intent,
    ) {
        val prefs = prefs(ctx)
        val now = System.currentTimeMillis()
        if (now - prefs.getLong(stamp, 0) < NOTIFY_EVERY_MS) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (Build.VERSION.SDK_INT >= 33 &&
            ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(channel) == null) {
            nm.createNotificationChannel(
                NotificationChannel(channel, channelName, NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = about
                },
            )
        }
        val open = PendingIntent.getActivity(
            ctx, id, tap.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, channel) else {
            @Suppress("DEPRECATION")
            Notification.Builder(ctx)
        }
        val n = b.setSmallIcon(R.drawable.focustrack_notify)
            .setColor(ctx.getColor(R.color.focustrack_focus))
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try {
            nm.notify(id, n)
            prefs.edit().putLong(stamp, now).apply()
        } catch (e: SecurityException) {
        }
    }
}
