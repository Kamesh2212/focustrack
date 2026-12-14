package com.focustrack.usage

import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/**
 * What the block and pause screens share. Colours are in res/values/colors.xml
 * (light) and res/values-night/colors.xml (dark): the app's theme tokens.
 */

fun Context.dp(v: Int): Int =
    TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v.toFloat(), resources.displayMetrics).toInt()

/** The app's name, or its package name if Android won't say. */
fun Context.label(pkg: String): String = try {
    @Suppress("DEPRECATION")
    packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, PackageManager.GET_META_DATA)).toString()
} catch (e: Exception) {
    pkg
}

/** A centred line of text that wraps. */
fun Context.text(sp: Float, color: Int): TextView = TextView(this).apply {
    setTextColor(getColor(color))
    setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
    gravity = Gravity.CENTER
}

fun Context.heading(sp: Float): TextView = text(sp, R.color.focustrack_ink).apply {
    typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
}

/** A full-width button, at least 52 dp high (taller with a large font). */
fun Context.button(primary: Boolean): Button = Button(this).apply {
    isAllCaps = false
    stateListAnimator = null
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
    setTextColor(getColor(if (primary) R.color.focustrack_on_focus else R.color.focustrack_ink))
    background = GradientDrawable().apply {
        cornerRadius = dp(14).toFloat()
        if (primary) {
            setColor(getColor(R.color.focustrack_focus))
        } else {
            setStroke(dp(1), getColor(R.color.focustrack_line_strong))
        }
    }
    minHeight = dp(52)
    minimumHeight = dp(52)
    setPadding(dp(16), dp(8), dp(16), dp(8))
}

/** Adds a view under the previous one, `gap` dp apart. */
fun LinearLayout.add(v: View, gap: Int = 16, width: Int = ViewGroup.LayoutParams.MATCH_PARENT) {
    addView(
        v,
        LinearLayout.LayoutParams(width, ViewGroup.LayoutParams.WRAP_CONTENT).apply {
            topMargin = if (childCount == 0) 0 else context.dp(gap)
            gravity = Gravity.CENTER_HORIZONTAL
        },
    )
}

/** A full screen with its content centred; it scrolls when the content doesn't fit. */
fun Context.screen(content: LinearLayout.() -> Unit): ScrollView {
    val column = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        setPadding(dp(16), dp(48), dp(16), dp(48))
        content()
    }
    return ScrollView(this).apply {
        isFillViewport = true
        // The screen itself takes the focus, so that Back reaches its key listener.
        descendantFocusability = ViewGroup.FOCUS_BEFORE_DESCENDANTS
        setBackgroundColor(getColor(R.color.focustrack_canvas))
        val night = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        if (!night) {
            @Suppress("DEPRECATION")
            systemUiVisibility = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or
                (if (Build.VERSION.SDK_INT >= 26) View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR else 0)
        }
        addView(column)
    }
}
