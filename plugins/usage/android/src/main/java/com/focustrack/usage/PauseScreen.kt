package com.focustrack.usage

import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.FrameLayout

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
    private val handler = Handler(Looper.getMainLooper())

    private val opening = ctx.text(13f, R.color.focustrack_muted)
    private val phase = ctx.text(14f, R.color.focustrack_focus_ink)
    private val open: Button = ctx.button(false).apply {
        setOnClickListener { stop(); onOpen() }
    }
    private var left = 0
    private var name = ""
    private var allowMins = 15
    private var pulse: ObjectAnimator? = null

    val root: View

    init {
        fun disc(alpha: Int) = View(ctx).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(ctx.getColor(R.color.focustrack_focus_soft))
                this.alpha = alpha
            }
        }
        // The two circles breathe; the words on them stay still.
        val circles = FrameLayout(ctx).apply {
            addView(disc(128), FrameLayout.LayoutParams(ctx.dp(180), ctx.dp(180), Gravity.CENTER))
            addView(disc(255), FrameLayout.LayoutParams(ctx.dp(120), ctx.dp(120), Gravity.CENTER))
        }
        val breathing = FrameLayout(ctx).apply {
            minimumHeight = ctx.dp(180)
            addView(circles, FrameLayout.LayoutParams(ctx.dp(180), ctx.dp(180), Gravity.CENTER))
            addView(phase, FrameLayout.LayoutParams(ctx.dp(140), FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        }
        pulse = ObjectAnimator.ofFloat(circles, View.SCALE_X, 0.75f, 1f).apply {
            duration = 4000
            repeatMode = ValueAnimator.REVERSE
            repeatCount = ValueAnimator.INFINITE
            addUpdateListener { circles.scaleY = circles.scaleX }
        }
        val notNow = ctx.button(true).apply {
            text = "Not now"
            setOnClickListener { stop(); onNotNow() }
        }
        root = ctx.screen {
            add(opening)
            add(breathing)
            add(ctx.heading(22f).apply { text = "Do you really want to?" })
            add(notNow)
            add(open)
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
                phase.text = "Your call"
            }
        }
    }

    fun show(label: String, secs: Int, allowMins: Int) {
        stop()
        name = label
        this.allowMins = allowMins
        left = secs
        opening.text = "You're opening $label"
        phase.text = "Breathe in… and out"
        pulse?.start()
        handler.post(tick)
    }

    fun stop() {
        handler.removeCallbacks(tick)
        pulse?.cancel()
    }
}
