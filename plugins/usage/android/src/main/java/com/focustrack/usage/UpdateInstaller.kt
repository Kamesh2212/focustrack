package com.focustrack.usage

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Phones: updates from inside FocusTrack (#156). Downloads the new APK into the
 * app's cache, checks it is a newer FocusTrack signed by the same key, and
 * hands it to Android's installer, which always asks the user to confirm.
 */
object UpdateInstaller {
    private const val TIMEOUT_MS = 30_000

    /** Whether Android lets FocusTrack open the installer ("install unknown apps"). */
    fun allowed(ctx: Context): Boolean = Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()

    /** The Android screen that allows it. Android 8+ only. */
    fun allowScreen(ctx: Context): Intent =
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${ctx.packageName}"))

    /** The APK at `url`, downloaded and checked. Not on the main thread. */
    fun fetch(ctx: Context, url: String, progress: (Int) -> Unit): File {
        val file = File(ctx.cacheDir, "update/focustrack.apk")
        file.parentFile?.mkdirs()
        try {
            download(url, file, progress)
            check(ctx, file)
        } catch (e: Exception) {
            file.delete()
            throw e
        }
        return file
    }

    /** Opens Android's "install this update?" screen. */
    fun install(ctx: Context, file: File) {
        val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", file)
        ctx.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK),
        )
    }

    private fun https(url: URL) {
        if (url.protocol != "https") throw IOException("The download link isn't secure (HTTPS)")
    }

    private fun download(url: String, file: File, progress: (Int) -> Unit) {
        val address = URL(url)
        https(address)
        val c = address.openConnection() as HttpURLConnection
        c.connectTimeout = TIMEOUT_MS
        c.readTimeout = TIMEOUT_MS
        try {
            val code = c.responseCode
            https(c.url) // after any redirect
            if (code != HttpURLConnection.HTTP_OK) throw IOException("The download failed (HTTP $code)")
            val total = c.contentLength.toLong()
            var done = 0L
            var shown = -1
            c.inputStream.use { input ->
                file.outputStream().use { out ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buffer)
                        if (n < 0) break
                        out.write(buffer, 0, n)
                        done += n
                        val percent = if (total > 0) (done * 100 / total).toInt() else 0
                        if (percent != shown) {
                            shown = percent
                            progress(percent)
                        }
                    }
                }
            }
            if (total > 0 && done != total) throw IOException("The download stopped early")
        } finally {
            c.disconnect()
        }
    }

    /** Same app, same signer, newer version. */
    private fun check(ctx: Context, file: File) {
        val pm = ctx.packageManager
        val new = pm.getPackageArchiveInfo(file.absolutePath, flags())
            ?: throw IOException("The download isn't a valid app file")
        val installed = pm.getPackageInfo(ctx.packageName, flags())
        if (new.packageName != ctx.packageName) throw IOException("The download isn't FocusTrack")
        val signers = signers(installed)
        if (signers.isEmpty() || signers(new) != signers) {
            throw IOException("The download isn't signed by FocusTrack's key")
        }
        if (PackageInfoCompat.getLongVersionCode(new) <= PackageInfoCompat.getLongVersionCode(installed)) {
            throw IOException("The download isn't newer than this FocusTrack")
        }
    }

    // Both kinds: some Android versions leave `signingInfo` empty for a file.
    @Suppress("DEPRECATION")
    private fun flags(): Int = PackageManager.GET_SIGNATURES or
        (if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else 0)

    @Suppress("DEPRECATION")
    private fun signers(info: PackageInfo): Set<String> {
        val signing = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else null
        return (signing ?: info.signatures)?.map { it.toCharsString() }?.toSet() ?: emptySet()
    }
}
