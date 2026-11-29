package com.focustrack.usage

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import java.text.DateFormat
import java.util.Date

/**
 * The "focus is on" notification: while a focus session or Focus first blocks
 * things, a quiet ongoing notification says so, with a motivational quote.
 * Tapping it opens FocusTrack. Gone when the session ends.
 */
object FocusNotice {
    private const val CHANNEL = "focustrack_focus_on"
    private const val ID = 4201
    private const val QUOTE_MS = 10 * 60_000L

    /** What's shown now (to skip re-posting the same thing, and to respect a swipe-away). */
    private var shown: String? = null

    @Synchronized
    fun update(ctx: Context, now: Long = System.currentTimeMillis()) {
        val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
        val f = try {
            Blocker.plan(ctx)?.focus
        } catch (e: Exception) {
            null
        }
        if (f == null || now >= f.until) {
            if (shown != null) {
                nm.cancel(ID)
                shown = null
            }
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        // A session: a live countdown and the quote. Focus first (until midnight):
        // its progress note and the quote.
        val timer = f.note == null
        // A new quote every 10 minutes.
        val quote = if (f.quotes.isEmpty()) null else f.quotes[((now / QUOTE_MS) % f.quotes.size).toInt()]
        val key = "${f.label}|${f.until}|${f.note}|$quote"
        // Swiped away (Android 14+ allows that even for ongoing ones): put it back.
        if (key == shown && isShowing(nm)) return

        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            val ch = NotificationChannel(CHANNEL, "Focus is on", NotificationManager.IMPORTANCE_DEFAULT)
            ch.description = "Shows while a focus session or Focus first is blocking distracting apps and sites"
            // Shown in the status bar, but silent.
            ch.setSound(null, null)
            ch.enableVibration(false)
            ch.setShowBadge(false)
            nm.createNotificationChannel(ch)
        }
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else {
            @Suppress("DEPRECATION")
            Notification.Builder(ctx).setPriority(Notification.PRIORITY_LOW)
        }
        val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
            PendingIntent.getActivity(ctx, ID, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        }
        val ends = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(f.until))
        val text = listOfNotNull(f.note, quote).joinToString("\n\n").ifEmpty { "Until $ends" }
        val title = if (f.label.endsWith(" is on")) f.label else "${f.label} is on"
        b.setSmallIcon(R.drawable.focustrack_notify)
            .setContentTitle(if (timer) "$title · until $ends" else title)
            .setContentText(quote ?: text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setDeleteIntent(
                PendingIntent.getBroadcast(
                    ctx, ID, Intent(ctx, FocusNoticeReceiver::class.java),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                ),
            )
        if (timer) {
            // Counts down to the end of the session, in the notification's header.
            b.setWhen(f.until).setShowWhen(true).setUsesChronometer(true)
            if (Build.VERSION.SDK_INT >= 24) b.setChronometerCountDown(true)
        } else {
            b.setShowWhen(false)
        }
        val n = b
            .setCategory(Notification.CATEGORY_STATUS)
            .setContentIntent(open)
            .build()
        try {
            nm.notify(ID, n)
            shown = key
        } catch (e: SecurityException) {
        }
    }

    private fun isShowing(nm: NotificationManager): Boolean =
        Build.VERSION.SDK_INT < 23 || nm.activeNotifications.any { it.id == ID }

    /** Swiped away during a session: show it again. */
    @Synchronized
    fun dismissed(ctx: Context) {
        shown = null
        update(ctx)
    }

    fun cancel(ctx: Context) {
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager)?.cancel(ID)
        shown = null
    }
}

/** Told when the "focus is on" notification is swiped away; puts it back while focus is on. */
class FocusNoticeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        FocusNotice.dismissed(context.applicationContext)
    }
}
