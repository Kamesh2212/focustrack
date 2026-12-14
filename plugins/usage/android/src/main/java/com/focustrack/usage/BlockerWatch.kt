package com.focustrack.usage

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings

/**
 * Keeps an eye on the blocker. Android stops it when it kills FocusTrack (on
 * Xiaomi, swiping FocusTrack away in Recents does that) and doesn't start it
 * again while its switch stays on. Checked when FocusTrack opens and by the
 * background job: restarts it where FocusTrack may, otherwise says so.
 */
object BlockerWatch {
    private const val CHANNEL = "focustrack_blocker_stopped"
    private const val ID = 4202
    private const val PREFS = "focustrack_blocker_watch"
    private const val NOTIFY_EVERY_MS = 3 * 60 * 60_000L

    /** Not on the main thread (may wait a few seconds). */
    fun check(ctx: Context) {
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

    /** The blocker runs (again): the "stopped" warning goes. */
    fun clear(ctx: Context) {
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.cancel(ID)
    }

    private fun notifyStopped(ctx: Context) {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (now - prefs.getLong("notified", 0) < NOTIFY_EVERY_MS) return
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        if (Build.VERSION.SDK_INT >= 33 &&
            ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "App blocking stopped", NotificationManager.IMPORTANCE_DEFAULT).apply {
                    description = "When Android stops FocusTrack's app blocking"
                },
            )
        }
        val open = PendingIntent.getActivity(
            ctx, ID,
            Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val text = "Android stopped it" + (if (Blocker.xiaomi()) " (on Xiaomi, swiping FocusTrack away in Recents does that)" else "") +
            ". Tap, open FocusTrack app blocking, and turn it off and on again."
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else {
            @Suppress("DEPRECATION")
            Notification.Builder(ctx)
        }
        val n = b.setSmallIcon(R.drawable.focustrack_notify)
            .setColor(ctx.getColor(R.color.focustrack_focus))
            .setContentTitle("FocusTrack app blocking stopped")
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
        try {
            nm.notify(ID, n)
            prefs.edit().putLong("notified", now).apply()
        } catch (e: SecurityException) {
        }
    }
}
