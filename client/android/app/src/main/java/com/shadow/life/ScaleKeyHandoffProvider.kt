package com.shadow.life

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import org.json.JSONObject

/** Same-device Binder handoff of the S400 device key to the signed Shadow host. */
class ScaleKeyHandoffProvider : ContentProvider() {
    override fun onCreate() = true

    override fun call(method: String, arg: String?, extras: Bundle?): Bundle {
        val app = requireNotNull(context).applicationContext as ShadowApp
        if (callingPackage != LIFE_TARGET_PACKAGE ||
            app.packageManager.getPackagesForUid(Binder.getCallingUid())?.contains(LIFE_TARGET_PACKAGE) != true ||
            !handoffTrusted(app, LIFE_TARGET_PACKAGE)) throw SecurityException("未授权的应用")
        require(method == "copy_s400" && arg == null)
        val expected = JSONObject(requireNotNull(extras?.getString("owner")))
        val reply = Bundle()
        val owner = app.sessions.active()
        if (owner == null || !matchesHandoffOwner(owner, expected)) {
            reply.putString("status", "account")
            return reply
        }
        val key = ScalePreferences(app).s400Bindkey()
        if (key.isNullOrEmpty()) {
            reply.putString("status", "empty")
        } else if (!key.matches(Regex("[0-9a-fA-F]{32}"))) {
            reply.putString("status", "invalid")
        } else if (app.sessions.active()?.let { it.generation == owner.generation && matchesHandoffOwner(it, expected) } == true) {
            reply.putByteArray("s400", key.chunked(2).map { it.toInt(16).toByte() }.toByteArray())
            reply.putString("status", "ok")
        } else {
            reply.putString("status", "account")
        }
        return reply
    }

    override fun getType(uri: Uri): String? = null
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = throw UnsupportedOperationException()
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = throw UnsupportedOperationException()
}
