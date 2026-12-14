package com.focustrack.usage

import android.content.Context
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView

/**
 * The block screen's content: shown by the blocker as an overlay (works on every
 * phone, Xiaomi included), or by [BlockActivity] if the overlay can't be shown.
 */
class BlockScreen(
    ctx: Context,
    onClose: () -> Unit,
    onExtend: (limitId: Long) -> Unit,
) {
    private val reason = ctx.text(12f, R.color.focustrack_distraction_ink).apply {
        background = GradientDrawable().apply {
            cornerRadius = ctx.dp(999).toFloat()
            setColor(ctx.getColor(R.color.focustrack_distraction_soft))
        }
        setPadding(ctx.dp(10), ctx.dp(6), ctx.dp(10), ctx.dp(6))
    }
    private val heading: TextView = ctx.heading(28f)
    private val message = ctx.text(14f, R.color.focustrack_muted)
    private val quote = ctx.text(14f, R.color.focustrack_muted).apply {
        setTypeface(typeface, Typeface.ITALIC)
    }
    private var limitId = -1L
    private val extend: Button = ctx.button(false).apply {
        text = "+15 min"
        setOnClickListener {
            isEnabled = false
            onExtend(limitId)
        }
    }

    val root: View

    init {
        val close = ctx.button(true).apply {
            text = "Go to home screen"
            setOnClickListener { onClose() }
        }
        root = ctx.screen {
            add(reason, width = ViewGroup.LayoutParams.WRAP_CONTENT)
            add(heading)
            add(message)
            add(quote)
            add(extend)
            add(close)
        }
    }

    /** `app` is the blocked app's name; a limit (`limitId` >= 0) lasts for the day. */
    fun show(app: String, title: String, text: String, quoteText: String?, limitId: Long, canExtend: Boolean) {
        this.limitId = limitId
        reason.text = title
        heading.text = if (limitId >= 0) "$app is done for today" else "$app is blocked"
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
