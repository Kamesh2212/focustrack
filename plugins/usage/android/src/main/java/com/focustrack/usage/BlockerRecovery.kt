package com.focustrack.usage

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * What to do about app blocking right after FocusTrack was updated or the phone started.
 * Android stops accessibility services when their app is replaced (Xiaomi lists it as crashed)
 * and leaves the switch on, so the blocker would stay off until the 15-minute job or the user noticed.
 */
object BlockerRecovery {
    enum class Action { NOTHING, REPAIR, WARN }

    /**
     * [switchedOn]: the blocker is still in Android's list of switched-on services, i.e. the user
     * had it on and didn't turn it off. If they had turned it off it is never turned on here.
     */
    fun decide(switchedOn: Boolean, running: Boolean, canRepair: Boolean): Action = when {
        !switchedOn || running -> Action.NOTHING
        canRepair -> Action.REPAIR
        else -> Action.WARN
    }

    /** Not on the main thread (waits a few seconds). */
    fun run(ctx: Context) {
        // Android often starts the blocker again by itself a moment after the update: give it that.
        if (waitUntilRunning(ctx, 4_000)) return BlockerWatch.clear(ctx)
        when (decide(Blocker.enabled(ctx), Blocker.running(ctx), Blocker.canRepair(ctx))) {
            Action.NOTHING -> BlockerWatch.clear(ctx)
            Action.REPAIR -> if (Blocker.repair(ctx) && Blocker.running(ctx)) BlockerWatch.clear(ctx) else BlockerWatch.warnStopped(ctx)
            Action.WARN -> BlockerWatch.warnStopped(ctx)
        }
    }

    private fun waitUntilRunning(ctx: Context, ms: Long): Boolean {
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end) {
            if (Blocker.running(ctx)) return true
            Thread.sleep(500)
        }
        return Blocker.running(ctx)
    }
}

/** FocusTrack was replaced (an update) or the phone started: bring app blocking back where it was on. */
class BlockerRecoveryReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED && intent.action != Intent.ACTION_BOOT_COMPLETED) return
        val app = context.applicationContext
        val pending = goAsync()
        Thread {
            try {
                BlockerRecovery.run(app)
            } finally {
                pending.finish()
            }
        }.start()
    }
}
