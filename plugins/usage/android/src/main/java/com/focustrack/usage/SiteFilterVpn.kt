package com.focustrack.usage

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.util.Log
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.Executors

/**
 * Blocks websites on the phone (#84) without reading anything on screen: a
 * VPN that carries only DNS lookups. Apps and browsers ask it "where is
 * reddit.com?"; for a site FocusTrack blocks right now (the block plan's
 * `sites`) it answers "no such site", everything else it passes on to the
 * network's own DNS servers. No other traffic goes through it.
 */
class SiteFilterVpn : VpnService() {
    companion object {
        private const val TAG = "FocusTrack"
        private const val PREFS = "focustrack_background"
        private const val KEY_ON = "siteBlocking"
        private const val ACTION_STOP = "com.focustrack.usage.STOP_SITE_FILTER"
        /** The VPN's pretend DNS server (only this address is routed into it). */
        private const val DNS_ADDR = "10.111.0.1"
        private const val OWN_ADDR = "10.111.0.2"

        @Volatile
        var running = false
            private set

        fun wanted(ctx: Context): Boolean =
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_ON, false)

        fun setWanted(ctx: Context, on: Boolean) {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_ON, on).apply()
        }

        /** Starts the filter if the user turned it on and Android's VPN permission is given. */
        fun startIfWanted(ctx: Context) {
            if (running || !wanted(ctx) || VpnService.prepare(ctx) != null) return
            try {
                ctx.startService(Intent(ctx, SiteFilterVpn::class.java))
            } catch (e: Exception) {
                Log.w(TAG, "couldn't start site blocking", e)
            }
        }

        fun stop(ctx: Context) {
            try {
                ctx.startService(Intent(ctx, SiteFilterVpn::class.java).setAction(ACTION_STOP))
            } catch (e: Exception) {
                Log.w(TAG, "couldn't stop site blocking", e)
            }
        }
    }

    private var tun: ParcelFileDescriptor? = null
    private var out: FileOutputStream? = null
    private val pool = Executors.newFixedThreadPool(4)
    private var upstream: List<InetAddress> = emptyList()
    private var upstreamAt = 0L

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            shutdown()
            stopSelf()
            return START_NOT_STICKY
        }
        if (tun == null) startTunnel()
        return START_STICKY
    }

    override fun onRevoke() {
        // Another VPN took over, or the user switched it off in Android's settings.
        setWanted(this, false)
        BlockerWatch.setVpnRevoked(this, true) // FocusTrack warns; it isn't restarted
        shutdown()
        stopSelf()
    }

    override fun onDestroy() {
        shutdown()
        pool.shutdownNow()
        super.onDestroy()
    }

    private fun startTunnel() {
        val b = Builder()
            .setSession("FocusTrack site blocking")
            .addAddress(OWN_ADDR, 32)
            .addDnsServer(DNS_ADDR)
            .addRoute(DNS_ADDR, 32)
            .setBlocking(true)
        try {
            b.addDisallowedApplication(packageName) // FocusTrack's own sync and lookups
        } catch (e: Exception) {
        }
        val fd = try {
            b.establish()
        } catch (e: Exception) {
            Log.w(TAG, "site blocking VPN refused", e)
            null
        } ?: return
        tun = fd
        out = FileOutputStream(fd.fileDescriptor)
        running = true
        BlockerWatch.setVpnRevoked(this, false)
        Thread({ readLoop(fd) }, "focustrack-site-filter").start()
        Log.i(TAG, "site blocking on")
    }

    private fun shutdown() {
        running = false
        try {
            tun?.close()
        } catch (e: IOException) {
        }
        tun = null
        out = null
    }

    private fun readLoop(fd: ParcelFileDescriptor) {
        val input = FileInputStream(fd.fileDescriptor)
        val buf = ByteArray(32767)
        while (running) {
            val n = try {
                input.read(buf)
            } catch (e: IOException) {
                break
            }
            if (n > 0) {
                try {
                    handle(buf.copyOf(n))
                } catch (e: Exception) {
                    Log.w(TAG, "site filter: bad packet", e)
                }
            }
        }
    }

    private fun handle(pkt: ByteArray) {
        val q = Dns.parseQuery(pkt) ?: return
        if (Blocker.siteBlocked(this, q.name)) {
            reply(q, Dns.noSuchName(q.dns))
        } else {
            pool.execute {
                forward(q.dns)?.let { reply(q, it) }
            }
        }
    }

    /** The phone's real DNS servers (Wi-Fi or mobile), refreshed every 30 s. */
    private fun upstreamServers(): List<InetAddress> {
        val now = System.currentTimeMillis()
        if (upstream.isNotEmpty() && now - upstreamAt < 30_000) return upstream
        val cm = getSystemService(ConnectivityManager::class.java)
        var found: List<InetAddress> = emptyList()
        try {
            @Suppress("DEPRECATION")
            for (n in cm.allNetworks) {
                val caps = cm.getNetworkCapabilities(n) ?: continue
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) continue
                if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) continue
                val v4 = cm.getLinkProperties(n)?.dnsServers?.filterIsInstance<Inet4Address>().orEmpty()
                if (v4.isNotEmpty()) {
                    found = v4
                    break
                }
            }
        } catch (e: Exception) {
        }
        upstream = found.ifEmpty { listOf(InetAddress.getByAddress(byteArrayOf(1, 1, 1, 1))) }
        upstreamAt = now
        return upstream
    }

    private fun forward(dns: ByteArray): ByteArray? {
        for (server in upstreamServers()) {
            try {
                DatagramSocket().use { s ->
                    protect(s)
                    s.soTimeout = 3000
                    s.send(DatagramPacket(dns, dns.size, server, 53))
                    val buf = ByteArray(4096)
                    val p = DatagramPacket(buf, buf.size)
                    s.receive(p)
                    return buf.copyOf(p.length)
                }
            } catch (e: Exception) {
                // Try the next server.
            }
        }
        return null
    }

    private fun reply(q: Dns.Query, payload: ByteArray) {
        val packet = Dns.udpPacket(q.dstIp, q.srcIp, 53, q.srcPort, payload)
        synchronized(this) {
            try {
                out?.write(packet)
            } catch (e: IOException) {
            }
        }
    }
}

/** The bits of IPv4/UDP/DNS the site filter needs. */
object Dns {
    class Query(val srcIp: ByteArray, val dstIp: ByteArray, val srcPort: Int, val dns: ByteArray, val name: String)

    private fun u16(b: ByteArray, i: Int): Int = ((b[i].toInt() and 0xff) shl 8) or (b[i + 1].toInt() and 0xff)

    /** A DNS query to port 53 inside an IPv4/UDP packet, or null. */
    fun parseQuery(pkt: ByteArray): Query? {
        if (pkt.size < 28 || (pkt[0].toInt() shr 4) and 0xf != 4 || pkt[9].toInt() != 17) return null
        val ihl = (pkt[0].toInt() and 0xf) * 4
        if (pkt.size < ihl + 8 + 12 || u16(pkt, ihl + 2) != 53) return null
        val dns = pkt.copyOfRange(ihl + 8, pkt.size)
        val name = questionName(dns) ?: return null
        return Query(pkt.copyOfRange(12, 16), pkt.copyOfRange(16, 20), u16(pkt, ihl), dns, name)
    }

    /** The first question's name, lower case ("www.reddit.com"). */
    fun questionName(dns: ByteArray): String? {
        if (dns.size < 13 || u16(dns, 4) < 1) return null
        val labels = ArrayList<String>()
        var i = 12
        while (i < dns.size) {
            val len = dns[i].toInt() and 0xff
            if (len == 0) return labels.joinToString(".").lowercase()
            if (len > 63 || i + 1 + len > dns.size) return null
            labels.add(String(dns, i + 1, len, Charsets.US_ASCII))
            i += 1 + len
        }
        return null
    }

    /** "No such site" for a query: the question echoed back with NXDOMAIN. */
    fun noSuchName(dns: ByteArray): ByteArray {
        var i = 12
        while (i < dns.size && dns[i].toInt() != 0) i += 1 + (dns[i].toInt() and 0xff)
        val end = minOf(i + 5, dns.size) // name's last zero byte + type + class
        val out = dns.copyOf(end)
        out[2] = (0x80 or (dns[2].toInt() and 0x01)).toByte() // a response; keep "recursion desired"
        out[3] = 0x83.toByte() // recursion available, NXDOMAIN
        out[4] = 0; out[5] = 1 // one question
        for (k in 6..11) out[k] = 0 // no answers
        return out
    }

    /** An IPv4/UDP packet carrying `payload`. */
    fun udpPacket(src: ByteArray, dst: ByteArray, srcPort: Int, dstPort: Int, payload: ByteArray): ByteArray {
        val total = 20 + 8 + payload.size
        val p = ByteArray(total)
        p[0] = 0x45
        p[2] = (total shr 8).toByte(); p[3] = total.toByte()
        p[6] = 0x40 // don't fragment
        p[8] = 64 // TTL
        p[9] = 17 // UDP
        System.arraycopy(src, 0, p, 12, 4)
        System.arraycopy(dst, 0, p, 16, 4)
        var sum = 0
        for (k in 0 until 20 step 2) sum += u16(p, k)
        while (sum shr 16 != 0) sum = (sum and 0xffff) + (sum shr 16)
        val ck = sum.inv() and 0xffff
        p[10] = (ck shr 8).toByte(); p[11] = ck.toByte()
        p[20] = (srcPort shr 8).toByte(); p[21] = srcPort.toByte()
        p[22] = (dstPort shr 8).toByte(); p[23] = dstPort.toByte()
        val ulen = 8 + payload.size
        p[24] = (ulen shr 8).toByte(); p[25] = ulen.toByte()
        // UDP checksum 0: optional over IPv4.
        System.arraycopy(payload, 0, p, 28, payload.size)
        return p
    }
}
