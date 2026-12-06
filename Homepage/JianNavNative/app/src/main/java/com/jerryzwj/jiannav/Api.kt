package com.jerryzwj.jiannav

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/** 未登录或 Cookie 失效 */
class AuthRequired : IOException("需要登录")

data class Bookmark(
    val name: String,
    val url: String,
    val category: String
)

/**
 * 直接对接 Worker 的 JSON 接口，不依赖 OkHttp。
 * 双域名互为备份：win.wenjun.eu.org 优先，失败自动切 win.zhangwenjun.eu.org。
 */
object Api {

    private val HOSTS = listOf(
        "https://win.wenjun.eu.org",
        "https://win.zhangwenjun.eu.org"
    )

    @Volatile
    private var index = 0

    /** 服务端只校验值等于 valid，这里存这个字符串即可 */
    @Volatile
    var cookie: String? = null

    val currentHost: String get() = HOSTS[index]

    private fun once(path: String, method: String, body: String?): Pair<Int, String> {
        val conn = URL(HOSTS[index] + path).openConnection() as HttpURLConnection
        conn.requestMethod = method
        conn.connectTimeout = 8_000
        conn.readTimeout = 15_000
        conn.setRequestProperty("Accept", "application/json, text/plain, */*")
        conn.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9")
        cookie?.let { conn.setRequestProperty("Cookie", "bookmark_page_auth=$it") }
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
        return try {
            if (body != null) conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            code to text
        } finally {
            conn.disconnect()
        }
    }

    /** 依次尝试两个域名，成功即返回；401 直接抛 AuthRequired 不换域名 */
    private fun call(path: String, method: String = "GET", body: String? = null): String {
        var last: Exception? = null
        repeat(HOSTS.size) {
            try {
                val (code, text) = once(path, method, body)
                when {
                    code == 401 -> throw AuthRequired()
                    code in 200..299 -> return text
                    else -> last = IOException("HTTP $code")
                }
            } catch (e: AuthRequired) {
                throw e
            } catch (e: Exception) {
                last = e
            }
            index = (index + 1) % HOSTS.size
        }
        throw last ?: IOException("网络异常")
    }

    private fun ensureSuccess(text: String): JSONObject {
        val obj = JSONObject(text)
        if (!obj.optBoolean("success")) {
            throw IOException(obj.optString("msg").ifBlank { "操作失败" })
        }
        return obj
    }

    fun login(password: String): Boolean {
        cookie = null
        val body = JSONObject().put("password", password).toString()
        return try {
            val obj = JSONObject(call("/auth-login", "POST", body))
            if (obj.optBoolean("success")) {
                cookie = "valid"
                true
            } else false
        } catch (e: AuthRequired) {
            false
        }
    }

    fun categories(): List<String> {
        val arr = JSONArray(call("/api/get-categories"))
        return (0 until arr.length()).map { arr.getString(it) }
    }

    fun bookmarks(): List<Bookmark> {
        val arr = JSONArray(call("/api/get-bookmarks"))
        return (0 until arr.length()).mapNotNull { i ->
            val o = arr.optJSONObject(i) ?: return@mapNotNull null
            val url = o.optString("url").trim()
            if (url.isEmpty()) null
            else Bookmark(
                name = o.optString("name").ifBlank { url },
                url = url,
                category = o.optString("category").ifBlank { "未分类" }
            )
        }
    }

    fun save(
        name: String, url: String, category: String,
        isEditing: Boolean, originalName: String, originalUrl: String
    ) {
        val body = JSONObject()
            .put("name", name)
            .put("url", url)
            .put("category", category)
            .put("isEditing", isEditing)
            .put("originalName", originalName)
            .put("originalUrl", originalUrl)
            .toString()
        ensureSuccess(call("/api/save-bookmark", "POST", body))
    }

    fun delete(name: String, url: String, category: String) {
        val body = JSONObject()
            .put("name", name)
            .put("url", url)
            .put("category", category)
            .toString()
        ensureSuccess(call("/api/delete-bookmark", "POST", body))
    }

    fun reorder(category: String, names: List<String>) {
        val body = JSONObject()
            .put("category", category)
            .put("order", JSONArray(names))
            .toString()
        ensureSuccess(call("/api/reorder-bookmarks", "POST", body))
    }

    /** 服务端抓网页标题；拿不到返回空串 */
    fun siteTitle(rawUrl: String): String {
        val abs = normalizeUrl(rawUrl)
        if (abs.isEmpty()) return ""
        val text = try {
            call("/api/site-title?url=" + URLEncoder.encode(abs, "UTF-8"))
        } catch (e: Exception) {
            return ""
        }
        val obj = try { JSONObject(text) } catch (e: Exception) { return "" }
        return if (obj.optBoolean("success")) obj.optString("title").trim() else ""
    }

    fun normalizeUrl(raw: String): String {
        val s = raw.trim()
        if (s.isEmpty()) return ""
        if (s.contains("://")) return s
        return "https://$s"
    }

    /** 拿不到标题时按域名兜底 */
    fun nameFromUrl(raw: String): String {
        val abs = normalizeUrl(raw)
        if (abs.isEmpty()) return ""
        val host = try {
            URL(abs).host.orEmpty().lowercase()
        } catch (e: Exception) {
            return ""
        }
        var h = if (host.startsWith("www.")) host.substring(4) else host
        if (h.isEmpty()) return ""
        if (h.matches(Regex("^\\d{1,3}(\\.\\d{1,3}){3}$"))) return h
        if (h in setOf("github.com", "gitee.com", "gitlab.com")) {
            val segs = try { URL(abs).path.split("/").filter { it.isNotEmpty() } } catch (e: Exception) { emptyList() }
            if (segs.size >= 2) return segs[0] + "/" + segs[1]
        }
        val multi = setOf("com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn", "co.uk", "co.jp", "com.hk", "com.tw", "com.au", "co.kr")
        val parts = h.split(".")
        return when {
            parts.size > 3 && parts.takeLast(2).joinToString(".") in multi -> parts.dropLast(3).joinToString(".")
            parts.size > 2 -> parts.dropLast(2).joinToString(".")
            else -> parts.firstOrNull().orEmpty()
        }
    }
}