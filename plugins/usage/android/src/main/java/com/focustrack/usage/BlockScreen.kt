package com.focustrack.usage

import android.content.Context
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The block screen's content: shown by the blocker as an overlay (works on every
 * phone, Xiaomi included), or by [BlockActivity] if the overlay can't be shown.
 */
class BlockScreen(
    ctx: Context,
    closeLabel: String,
    onClose: () -> Unit,
    onExtend: (limitId: Long) -> Unit,
) {
    private val res = ctx.resources
    private fun dp(v: Int): Int =
        TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), res.displayMetrics).toInt()

    private val heading = TextView(ctx).apply {
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
        gravity = Gravity.CENTER
    }
    private val message = TextView(ctx).apply {
        setTextColor(Color.rgb(203, 213, 225))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        gravity = Gravity.CENTER
        setPadding(0, dp(12), 0, dp(8))
    }
    private val quote = TextView(ctx).apply {
        setTextColor(Color.rgb(165, 180, 252))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
        setTypeface(typeface, android.graphics.Typeface.ITALIC)
        gravity = Gravity.CENTER
        setPadding(0, dp(8), 0, dp(12))
    }
    private var limitId = -1L
    private val extend: Button

    private fun button(ctx: Context, label: String, primary: Boolean): Button = Button(ctx).apply {
        text = label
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
        val close = button(ctx, closeLabel, true).apply { setOnClickListener { onClose() } }
        extend = button(ctx, "+15 minutes", false).apply {
            setOnClickListener {
                isEnabled = false
                onExtend(limitId)
            }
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
            addView(heading)
            addView(message)
            addView(quote)
            addView(close)
            addView(extend)
        }
    }

    fun show(title: String, text: String, quoteText: String?, limitId: Long, canExtend: Boolean) {
        this.limitId = limitId
        heading.text = title
        message.text = text
        quote.text = quoteText ?: ""
        quote.visibility = if (quoteText.isNullOrEmpty()) View.GONE else View.VISIBLE
        extend.isEnabled = true
        extend.visibility = if (canExtend && limitId >= 0) View.VISIBLE else View.GONE
    }

    /** Adding time failed: the button can be used again. */
    fun extendFailed() {
        extend.isEnabled = true
    }
}
