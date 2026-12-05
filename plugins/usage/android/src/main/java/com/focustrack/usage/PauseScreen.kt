package com.focustrack.usage

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The pause before a distracting app (#32): a breathing circle, "Do you really
 * want to open it?", and after a few seconds the choice. Drawn by the blocker
 * as an overlay over the app.
 */
class PauseScreen(
    ctx: Context,
    private val onNotNow: () -> Unit,
    private val onOpen: () -> Unit,
) {
    private val res = ctx.resources
    private val handler = Handler(Looper.getMainLooper())
    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), res.displayMetrics).toInt()

    private val phase = TextView(ctx).apply {
        setTextColor(Color.rgb(148, 163, 184))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        letterSpacing = 0.12f
        gravity = Gravity.CENTER
        setPadding(0, dp(20), 0, dp(8))
    }
    private val heading = TextView(ctx).apply {
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
        gravity = Gravity.CENTER
    }
    private val open: Button
    private var left = 0
    private var name = ""
    private var allowMins = 15
    private var pulse: ObjectAnimator? = null

    private fun button(ctx: Context, primary: Boolean): Button = Button(ctx).apply {
        isAllCaps = false
        setTextColor(if (primary) Color.WHITE else Color.rgb(199, 210, 254))
        background = GradientDrawable().apply {
            cornerRadius = dp(10).toFloat()
            if (primary) setColor(Color.rgb(79, 70, 229)) else setStroke(dp(1), Color.rgb(99, 102, 241))
        }
        layoutParams = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(48)).apply { topMargin = dp(12) }
    }

    val root: LinearLayout

    init {
        val circle = View(ctx).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.argb(90, 99, 102, 241))
            }
        }
        val holder = FrameLayout(ctx).apply {
            layoutParams = LinearLayout.LayoutParams(dp(120), dp(120)).apply { gravity = Gravity.CENTER_HORIZONTAL }
            addView(circle, FrameLayout.LayoutParams(dp(120), dp(120)))
        }
        pulse = ObjectAnimator.ofFloat(circle, View.SCALE_X, 0.75f, 1f).apply {
            duration = 4000
            repeatMode = ValueAnimator.REVERSE
            repeatCount = ValueAnimator.INFINITE
            addUpdateListener { circle.scaleY = circle.scaleX }
        }
        val notNow = button(ctx, true).apply {
            text = "Not now"
            setOnClickListener { stop(); onNotNow() }
        }
        open = button(ctx, false).apply {
            setOnClickListener { stop(); onOpen() }
        }
        val brand = TextView(ctx).apply {
            text = "FocusTrack"
            setTextColor(Color.rgb(129, 140, 248))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dp(24))
        }
        root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.rgb(15, 23, 42))
            setPadding(dp(32), dp(32), dp(32), dp(32))
            addView(brand)
            addView(holder)
            addView(phase)
            addView(heading)
            addView(notNow)
            addView(open)
        }
    }

    private val tick = object : Runnable {
        override fun run() {
            if (left > 0) {
                open.isEnabled = false
                open.alpha = 0.55f
                open.text = "You can open it in $left s"
                left -= 1
                handler.postDelayed(this, 1000)
            } else {
                open.isEnabled = true
                open.alpha = 1f
                open.text = "Open $name for $allowMins min"
                phase.text = "YOUR CALL"
            }
        }
    }

    fun show(label: String, secs: Int, allowMins: Int) {
        stop()
        name = label
        this.allowMins = allowMins
        left = secs
        heading.text = "Do you really want to open $label?"
        phase.text = "BREATHE IN… AND OUT"
        pulse?.start()
        handler.post(tick)
    }

    fun stop() {
        handler.removeCallbacks(tick)
        pulse?.cancel()
    }
}
