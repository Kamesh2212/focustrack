package com.focustrack.usage

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Helps the blocker stay running (#155): swiping FocusTrack away in Recents
 * makes some phones (Xiaomi) stop it.
 */
object StayRunning {
    private const val PREFS = "focustrack_stay_running"
    private const val HIDE = "hideFromRecents"

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun hideFromRecents(ctx: Context): Boolean = prefs(ctx).getBoolean(HIDE, true)

    fun setHideFromRecents(activity: Activity, on: Boolean) {
        prefs(activity).edit().putBoolean(HIDE, on).apply()
        apply(activity)
    }

    /**
     * Keeps FocusTrack's own screen out of Recents while app blocking is on and
     * the switch is on. The launcher and notifications still open it.
     */
    fun apply(activity: Activity) {
        val hide = hideFromRecents(activity) && Blocker.enabled(activity)
        val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return
        for (task in am.appTasks) {
            try {
                val info = task.taskInfo ?: continue
                @Suppress("DEPRECATION")
                val id = if (Build.VERSION.SDK_INT >= 29) info.taskId else info.id
                // Only this screen's task: the block screen is never in Recents anyway.
                if (id == activity.taskId) task.setExcludeFromRecents(hide)
            } catch (e: IllegalArgumentException) {
                // The task has just gone.
            }
        }
    }

    /** MIUI / HyperOS: the list of apps allowed to start by themselves. */
    fun autostartScreen(): Intent = Intent().setComponent(
        ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"),
    )
}
