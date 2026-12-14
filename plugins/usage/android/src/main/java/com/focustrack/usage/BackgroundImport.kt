package com.focustrack.usage

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Imports screen time (and syncs) about every 15 minutes, also while the app
 * is closed. Android reads the events; FocusTrack's Rust code (the same code
 * the app uses) records and syncs them.
 */
class BackgroundImport(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {

    companion object {
        private const val TAG = "FocusTrack"
        private const val PREFS = "focustrack_background"
        private const val WORK = "focustrack-usage-import"
        private const val WEEK_MS = 7L * 24 * 60 * 60 * 1000
        private const val BREAK_CHANNEL = "focustrack_break"
        private const val BREAK_ID = 4203

        /** Implemented in Rust: `phone.rs`, `Java_com_focustrack_usage_BackgroundImport_run`. */
        @JvmStatic
        external fun run(dataDir: String, input: String): String

        /** Remembers where the app's data is and schedules the job (kept if already scheduled). */
        fun schedule(ctx: Context, dataDir: String) {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("dataDir", dataDir).apply()
            val request = PeriodicWorkRequestBuilder<BackgroundImport>(15, TimeUnit.MINUTES).build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        /**
         * Imports, syncs and rewrites the blocker's plan now. Also used by the
         * blocker while the phone is in use. False if it failed (try again later).
         */
        @Synchronized
        fun runNow(ctx: Context): Boolean {
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val dir = prefs.getString("dataDir", null) ?: return true // app never opened
            if (!UsageReader.granted(ctx)) return true
            val now = System.currentTimeMillis()
            val since = prefs.getLong("since", now - WEEK_MS)
            return try {
                System.loadLibrary("focustrack_lib")
                val out = JSONObject(run(dir, UsageReader.read(ctx, since, now).toString()))
                if (out.optLong("nextSince", 0) > 0) prefs.edit().putLong("since", out.getLong("nextSince")).apply()
                Log.i(TAG, "background import: $out")
                out.optJSONObject("notice")?.let { notifyBreak(ctx, it.getString("title"), it.getString("body")) }
                true
            } catch (e: Throwable) {
                Log.w(TAG, "background import failed", e)
                false
            }
        }

        /** The break reminder (#152). Rust decides when; tapping it opens FocusTrack. */
        private fun notifyBreak(ctx: Context, title: String, text: String) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (Build.VERSION.SDK_INT >= 33 &&
                ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) return
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(BREAK_CHANNEL) == null) {
                nm.createNotificationChannel(
                    NotificationChannel(BREAK_CHANNEL, "Break reminders", NotificationManager.IMPORTANCE_DEFAULT).apply {
                        description = "When you've used your phone for a long time without a break"
                    },
                )
            }
            val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
                PendingIntent.getActivity(ctx, BREAK_ID, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            }
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, BREAK_CHANNEL) else {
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
                nm.notify(BREAK_ID, n)
            } catch (e: SecurityException) {
            }
        }
    }

    override fun doWork(): Result {
        val ok = runNow(applicationContext)
        // Android may have stopped the blocker (it does when it kills FocusTrack).
        try {
            BlockerWatch.check(applicationContext)
        } catch (e: Exception) {
            Log.w(TAG, "blocker check failed", e)
        }
        return if (ok) Result.success() else Result.retry()
    }
}
