package com.example.thermalphoto

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.UUID

/** Jembatan JS -> Bluetooth Classic (SPP/RFCOMM). Dipanggil dari web sebagai window.AndroidPrinter. */
class PrinterBridge(private val activity: Activity, private val onDisconnected: () -> Unit) {
    private val sppUuid: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    @Volatile private var socket: BluetoothSocket? = null

    private val adapter: BluetoothAdapter?
        get() = (activity.getSystemService(Activity.BLUETOOTH_SERVICE) as BluetoothManager).adapter

    private fun ok(extra: JSONObject.() -> Unit = {}) = JSONObject().put("ok", true).apply(extra).toString()
    private fun fail(code: String, msg: String = "") =
        JSONObject().put("ok", false).put("code", code).put("error", msg).toString()

    private fun hasPermission() = Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
        ContextCompat.checkSelfPermission(activity, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    @JavascriptInterface
    fun status(): String {
        val a = adapter ?: return fail("unsupported")
        if (!a.isEnabled) return fail("off")
        if (!hasPermission()) return fail("security")
        return ok()
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun listPairedDevices(): String {
        val arr = JSONArray()
        if (adapter?.isEnabled == true && hasPermission()) {
            adapter!!.bondedDevices.forEach { arr.put(JSONObject().put("name", it.name ?: "").put("address", it.address)) }
        }
        return arr.toString()
    }

    @SuppressLint("MissingPermission")
    @JavascriptInterface
    fun connect(address: String, timeoutMs: Int): String {
        val a = adapter ?: return fail("unsupported")
        if (!a.isEnabled) return fail("off")
        if (!hasPermission()) return fail("security")
        closeQuietly()
        val device = try { a.getRemoteDevice(address) } catch (e: IllegalArgumentException) { return fail("notfound", "Alamat tidak valid") }
        a.cancelDiscovery()
        val s = device.createRfcommSocketToServiceRecord(sppUuid)
        var error: Exception? = null
        val t = Thread { try { s.connect() } catch (e: Exception) { error = e } }
        t.start(); t.join(timeoutMs.toLong())
        if (t.isAlive) { try { s.close() } catch (_: IOException) {}; return fail("timeout") }
        error?.let { try { s.close() } catch (_: IOException) {}; return fail("notfound", it.message ?: "") }
        socket = s
        return ok { put("name", device.name ?: address) }
    }

    @JavascriptInterface
    fun write(base64: String): String {
        val s = socket ?: return fail("notconnected")
        return try {
            s.outputStream.write(Base64.decode(base64, Base64.DEFAULT)); s.outputStream.flush(); ok()
        } catch (e: IOException) {
            closeQuietly(); onDisconnected(); fail("lost", e.message ?: "")
        }
    }

    @JavascriptInterface
    fun disconnect(): String { closeQuietly(); return ok() }

    private fun closeQuietly() { try { socket?.close() } catch (_: IOException) {}; socket = null }
}
