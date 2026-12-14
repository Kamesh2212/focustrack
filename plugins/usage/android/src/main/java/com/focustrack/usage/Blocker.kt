package com.focustrack.usage

import android.accessibilityservice.AccessibilityServiceInfo
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import android.telecom.TelecomManager
import org.json.JSONObject
import java.io.File
import java.text.DateFormat
import java.util.Calendar
import java.util.Date

/**
 * Decides what the phone blocks (#69). FocusTrack's Rust code writes the plan
 * (`blocks.json` next to the database): the running focus session, and each
 * limit with the usage counted so far. This adds the time Android recorded
 * since, so limits apply on time even while FocusTrack is closed.
 */
object Blocker {
    /** Implemented in Rust (`phone.rs`): adds 15 minutes to a limit today. Returns "" or the reason it couldn't. */
    @JvmStatic
    external fun extend(dataDir: String, limitId: Long): String

    class FocusRule(
        val label: String,
        val until: Long,
        val allowOnly: Boolean,
        val packages: Set<String>,
        val note: String?,
        /** Motivational quotes for the "focus is on" notification, shown in turn. */
        val quotes: List<String> = emptyList(),
    )

    class LimitRule(
        val id: Long,
        val name: String,
        val packages: Set<String>,
        val allowedSecs: Long,
        val usedSecs: Long,
        val warnFirst: Boolean,
    )

    /** #32: apps that get a breathing pause first. */
    class PauseRule(val packages: Set<String>, val secs: Int, val allowMins: Int)

    class Plan(
        val countedUntil: Long,
        val dayStart: Long,
        val focus: FocusRule?,
        val limits: List<LimitRule>,
        val extensionsLeft: Long,
        /** Websites blocked right now (for the DNS filter, #84). */
        val sites: Set<String>,
        val pause: PauseRule? = null,
        /** Paused times not counted in `usedSecs`, as (from, to) (#151). */
        val uncounted: List<Pair<Long, Long>> = emptyList(),
    )

    sealed class Decision {
        object Allow : Decision()
        /** Check again after this long (a limit or session is running out). */
        class Later(val ms: Long) : Decision()
        class Block(
            val title: String,
            val message: String,
            val limitId: Long,
            val canExtend: Boolean,
            /** A motivational quote (focus blocks). */
            val quote: String? = null,
        ) : Decision()
        class Warn(val message: String, val limitId: Long, val inMs: Long) : Decision()
        /** #32: pause before this app; `otherwise` is what applies if no pause is shown. */
        class Pause(val secs: Int, val allowMins: Int, val otherwise: Decision) : Decision()
    }

    /** Apps opened anyway after a pause, until when (ms). */
    private val pauseAllowed = HashMap<String, Long>()

    @Synchronized
    fun allowAfterPause(pkg: String, mins: Int, now: Long) {
        pauseAllowed[pkg.lowercase()] = now + mins * 60_000L
    }

    @Synchronized
    private fun pausedAllowed(pkg: String, now: Long): Boolean = (pauseAllowed[pkg] ?: 0L) > now

    /**
     * #32: an urge (blocked, let go after a pause, opened anyway), appended to
     * `urges.jsonl` next to the database; FocusTrack records it in its Reports.
     */
    @Synchronized
    fun urge(ctx: Context, pkg: String, name: String, outcome: String) {
        val dir = dataDir(ctx) ?: return
        try {
            val line = JSONObject()
                .put("at", System.currentTimeMillis())
                .put("key", pkg.lowercase())
                .put("name", name)
                .put("outcome", outcome)
                .toString()
            File(dir, "urges.jsonl").appendText(line + "\n")
        } catch (e: Exception) {
        }
    }

    private var cached: Plan? = null
    private var cachedStamp = 0L

    fun dataDir(ctx: Context): String? =
        ctx.getSharedPreferences("focustrack_background", Context.MODE_PRIVATE).getString("dataDir", null)

    /** The current plan; re-read when FocusTrack rewrites it. */
    @Synchronized
    fun plan(ctx: Context): Plan? {
        val dir = dataDir(ctx) ?: return null
        val file = File(dir, "blocks.json")
        val stamp = file.lastModified()
        if (stamp == 0L) return null
        if (stamp == cachedStamp) return cached
        cached = try {
            parse(JSONObject(file.readText()))
        } catch (e: Exception) {
            null
        }
        cachedStamp = stamp
        return cached
    }

    private fun strings(o: JSONObject, key: String, lower: Boolean = true): Set<String> {
        val a = o.optJSONArray(key) ?: return emptySet()
        return (0 until a.length()).map { if (lower) a.getString(it).lowercase() else a.getString(it) }.toCollection(LinkedHashSet())
    }

    fun parse(o: JSONObject): Plan {
        val f = o.optJSONObject("focus")
        val focus = f?.let {
            FocusRule(
                it.optString("label"),
                it.optLong("until"),
                it.optString("mode") == "allow_only",
                strings(it, "packages"),
                it.optString("note").ifEmpty { null },
                strings(it, "quotes", lower = false).toList(),
            )
        }
        val arr = o.optJSONArray("limits")
        val limits = (0 until (arr?.length() ?: 0)).map {
            val l = arr!!.getJSONObject(it)
            LimitRule(
                l.optLong("id"),
                l.optString("name"),
                strings(l, "packages"),
                l.optLong("allowedSecs"),
                l.optLong("usedSecs"),
                l.optString("action") == "warn_then_block",
            )
        }
        val p = o.optJSONObject("pause")
        val pause = p?.let { PauseRule(strings(it, "packages"), it.optInt("secs", 10), it.optInt("allowMins", 15)) }
        val u = o.optJSONArray("uncounted")
        val uncounted = (0 until (u?.length() ?: 0)).map { u!!.getJSONArray(it).let { p -> p.getLong(0) to p.getLong(1) } }
        return Plan(o.optLong("countedUntil"), o.optLong("dayStart"), focus, limits, o.optLong("extensionsLeft"), strings(o, "sites"), pause, uncounted)
    }

    /**
     * Apps that are never blocked: FocusTrack, the phone and emergency calls,
     * Settings (to undo blocking), the home screen, the keyboard and system screens.
     */
    fun essentials(ctx: Context): Set<String> {
        val s = hashSetOf(
            ctx.packageName, "android", "com.android.systemui", "com.android.settings",
            "com.android.phone", "com.android.server.telecom", "com.android.emergency",
            "com.google.android.dialer", "com.android.dialer", "com.samsung.android.dialer",
            "com.android.permissioncontroller", "com.google.android.permissioncontroller",
            "com.android.packageinstaller", "com.google.android.packageinstaller",
        )
        try {
            (ctx.getSystemService(Context.TELECOM_SERVICE) as? TelecomManager)?.defaultDialerPackage?.let { s.add(it) }
        } catch (e: Exception) {
        }
        keyboard(ctx)?.let { s.add(it) }
        val home = UsageReader.homeApps(ctx.packageManager)
        for (i in 0 until home.length()) s.add(home.getString(i))
        return s
    }

    /** The current keyboard: its windows come and go over other apps. */
    fun keyboard(ctx: Context): String? =
        Settings.Secure.getString(ctx.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)?.substringBefore('/')

    /** Milliseconds any of `packages` was in front between `from` and `now`. */
    fun foregroundMs(ctx: Context, from: Long, now: Long, packages: Set<String>): Long {
        if (from >= now) return 0
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val events = usm.queryEvents(from, now)
        val e = UsageEvents.Event()
        var current: String? = null
        var since = from
        var sawResume = false
        var total = 0L
        while (events.hasNextEvent()) {
            events.getNextEvent(e)
            val pkg = e.packageName?.lowercase()
            when (e.eventType) {
                1 -> { // ACTIVITY_RESUMED
                    if (current != null && current in packages) total += e.timeStamp - since
                    current = pkg
                    since = e.timeStamp
                    sawResume = true
                }
                2 -> { // ACTIVITY_PAUSED
                    if (current == null && !sawResume && pkg in packages) {
                        total += e.timeStamp - from // in front since before `from`
                    } else if (current == pkg) {
                        if (pkg in packages) total += e.timeStamp - since
                        current = null
                    }
                    sawResume = true
                }
                16 -> { // SCREEN_NON_INTERACTIVE
                    if (current != null && current in packages) total += e.timeStamp - since
                    current = null
                }
            }
        }
        if (current != null && current in packages) total += now - since
        return total
    }

    private fun clock(ms: Long): String = DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(ms))

    private fun duration(secs: Long): String {
        val h = secs / 3600
        val m = (secs % 3600) / 60
        return when {
            h > 0 && m > 0 -> "${h} h ${m} min"
            h > 0 -> "${h} h"
            else -> "${m} min"
        }
    }

    private fun startOfToday(now: Long): Long {
        val c = Calendar.getInstance()
        c.timeInMillis = now
        c.set(Calendar.HOUR_OF_DAY, 0)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    fun decide(ctx: Context, pkg: String, label: String, now: Long, essentials: Set<String>): Decision {
        val app = pkg.lowercase()
        if (app in essentials) return Decision.Allow
        val plan = plan(ctx) ?: return Decision.Allow
        var next = Long.MAX_VALUE
        val f = plan.focus
        if (f != null && now < f.until) {
            val listed = app in f.packages
            if (if (f.allowOnly) !listed else listed) {
                return Decision.Block(
                    if (f.note != null) f.label else "Focus session",
                    f.note ?: "\"${f.label}\" is on until ${clock(f.until)}. $label opens again when it ends.",
                    -1,
                    false,
                    quoteNow(f, now),
                )
            }
            next = minOf(next, f.until - now)
        }
        // After midnight, until FocusTrack writes a new plan: only today's time counts.
        val today = startOfToday(now)
        val fresh = plan.dayStart >= today
        val from = if (fresh) maxOf(plan.countedUntil, plan.dayStart) else today
        for (l in plan.limits) {
            if (app !in l.packages) continue
            // Limits count paused time too: Android has it, the database doesn't.
            val counted = if (fresh) {
                l.usedSecs * 1000 + plan.uncounted.sumOf { (a, b) -> foregroundMs(ctx, a, b, l.packages) }
            } else 0L
            val used = counted + foregroundMs(ctx, from, now, l.packages)
            val left = l.allowedSecs * 1000 - used
            if (left <= 0) {
                return Decision.Block(
                    "Daily limit reached",
                    "You've used ${l.name} for ${duration(l.allowedSecs)} today, your limit. It opens again tomorrow.",
                    l.id,
                    plan.extensionsLeft > 0,
                )
            }
            if (l.warnFirst && left <= 60_000L) {
                return Decision.Warn("1 minute left on ${l.name} today.", l.id, left)
            }
            next = minOf(next, if (l.warnFirst) left - 60_000L else left)
        }
        // Re-check at least every minute: the plan and the usage keep changing.
        val otherwise = if (next == Long.MAX_VALUE) Decision.Allow else Decision.Later(minOf(next, 60_000L) + 500L)
        val pause = plan.pause
        if (pause != null && app in pause.packages && !pausedAllowed(app, now)) {
            return Decision.Pause(pause.secs, pause.allowMins, otherwise)
        }
        return otherwise
    }

    /** A website (or one of its subdomains) the plan blocks right now. */
    fun siteBlocked(ctx: Context, name: String): Boolean {
        val sites = plan(ctx)?.sites ?: return false
        var n = name.trimEnd('.').lowercase()
        while (true) {
            if (n in sites) return true
            val dot = n.indexOf('.')
            if (dot < 0) return false
            n = n.substring(dot + 1)
        }
    }

    /** The session's quote for now: the next one every 10 minutes. */
    fun quoteNow(f: FocusRule, now: Long): String? =
        if (f.quotes.isEmpty()) null else f.quotes[((now / (10 * 60_000L)) % f.quotes.size).toInt()]

    /** Adds 15 minutes to a limit today (Rust). Returns "" or why it couldn't. Not on the main thread. */
    fun extendNow(ctx: Context, limitId: Long): String {
        val dir = dataDir(ctx) ?: return "FocusTrack couldn't add the time"
        if (limitId < 0) return "FocusTrack couldn't add the time"
        return try {
            System.loadLibrary("focustrack_lib")
            extend(dir, limitId)
        } catch (e: Throwable) {
            "FocusTrack couldn't add the time"
        }
    }

    fun showBlock(ctx: Context, d: Decision.Block, pkg: String) {
        val i = Intent(ctx, BlockActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("title", d.title)
            .putExtra("message", d.message)
            .putExtra("quote", d.quote)
            .putExtra("limitId", d.limitId)
            .putExtra("canExtend", d.canExtend)
            .putExtra("package", pkg)
        ctx.startActivity(i)
    }

    private fun isMe(ctx: Context, entry: String): Boolean {
        val me = "${ctx.packageName}/${BlockerService::class.java.name}"
        val short = "${ctx.packageName}/.${BlockerService::class.java.simpleName}"
        return entry.equals(me, true) || entry.equals(short, true)
    }

    /** The blocker is switched on in Settings > Accessibility. */
    fun enabled(ctx: Context): Boolean {
        val list = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
        return list.split(':').any { isMe(ctx, it) }
    }

    /**
     * The blocker is actually running. Switched on isn't enough: when Android
     * kills FocusTrack (swiped away from Recents on Xiaomi, or low memory), it
     * counts the blocker as crashed and doesn't start it again by itself, while
     * the switch stays on. Android lists only running (bound) services here.
     */
    fun running(ctx: Context): Boolean {
        val am = ctx.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager ?: return false
        return am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).any {
            val s = it.resolveInfo?.serviceInfo ?: return@any false
            s.packageName == ctx.packageName && s.name == BlockerService::class.java.name
        }
    }

    /**
     * FocusTrack may switch its own blocker off and on again (to restart it):
     * only with "WRITE_SECURE_SETTINGS", which Android gives only over USB
     * (`adb shell pm grant com.focustrack.app android.permission.WRITE_SECURE_SETTINGS`).
     */
    fun canRepair(ctx: Context): Boolean =
        ctx.checkSelfPermission("android.permission.WRITE_SECURE_SETTINGS") == PackageManager.PERMISSION_GRANTED

    /**
     * Restarts a blocker Android stopped: takes it out of the list of switched-on
     * accessibility services and puts it back; other apps' services aren't
     * touched. Blocks for about two seconds. False if not allowed or not needed.
     */
    @Synchronized
    fun repair(ctx: Context): Boolean {
        if (!canRepair(ctx) || !enabled(ctx) || running(ctx)) return false
        return try {
            val cr = ctx.contentResolver
            val key = Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            val others = (Settings.Secure.getString(cr, key) ?: "").split(':').filter { it.isNotBlank() && !isMe(ctx, it) }
            val me = ComponentName(ctx, BlockerService::class.java).flattenToString()
            Settings.Secure.putString(cr, key, others.joinToString(":"))
            Thread.sleep(1500)
            Settings.Secure.putString(cr, key, (others + me).joinToString(":"))
            Thread.sleep(500)
            true
        } catch (e: Exception) {
            false
        }
    }

    /** Xiaomi, Redmi and POCO phones (MIUI / HyperOS): extra steps keep the blocker alive. */
    fun xiaomi(): Boolean =
        listOf(Build.MANUFACTURER, Build.BRAND).any { it.equals("xiaomi", true) || it.equals("redmi", true) || it.equals("poco", true) }
}
