package com.jerryzwj.jiannav

import android.app.Application
import android.content.Context
import android.content.res.Configuration
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class Group(val name: String, val items: List<Bookmark>)

class NavViewModel(app: Application) : AndroidViewModel(app) {

    private val prefs = app.getSharedPreferences("jiannav", Context.MODE_PRIVATE)

    var loggedIn by mutableStateOf(false)
        private set
    var loading by mutableStateOf(false)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
    var toast by mutableStateOf<String?>(null)

    var categories by mutableStateOf<List<String>>(emptyList())
        private set
    var bookmarks by mutableStateOf<List<Bookmark>>(emptyList())
        private set

    var keyword by mutableStateOf("")
    var selectedCategory by mutableStateOf<String?>(null)
    var collapsed by mutableStateOf<Set<String>>(emptySet())
        private set

    /** 深浅色。首次启动跟随系统，用户手动切换后固定下来。 */
    var dark by mutableStateOf(
        if (prefs.contains(KEY_THEME)) prefs.getBoolean(KEY_THEME, false)
        else (app.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES
    )
        private set

    fun toggleTheme() {
        dark = !dark
        prefs.edit().putBoolean(KEY_THEME, dark).apply()
    }

    init {
        Api.cookie = prefs.getString(KEY_COOKIE, null)
        loggedIn = Api.cookie != null
        collapsed = prefs.getStringSet(KEY_COLLAPSED, emptySet())?.toSet() ?: emptySet()
        if (loggedIn) refresh()
    }

    fun login(password: String) {
        if (password.isBlank() || busy) return
        busy = true
        error = null
        viewModelScope.launch {
            val ok = withContext(Dispatchers.IO) { runCatching { Api.login(password) }.getOrDefault(false) }
            busy = false
            if (ok) {
                prefs.edit().putString(KEY_COOKIE, Api.cookie).apply()
                loggedIn = true
                refresh()
            } else {
                error = "密码不正确或网络异常"
            }
        }
    }

    fun logout() {
        prefs.edit().remove(KEY_COOKIE).apply()
        Api.cookie = null
        loggedIn = false
        bookmarks = emptyList()
        categories = emptyList()
    }

    fun refresh() {
        if (!loggedIn) return
        viewModelScope.launch {
            loading = true
            try {
                val (cats, list) = withContext(Dispatchers.IO) { Api.categories() to Api.bookmarks() }
                categories = cats
                bookmarks = list
                error = null
            } catch (e: AuthRequired) {
                loggedIn = false
                prefs.edit().remove(KEY_COOKIE).apply()
                Api.cookie = null
                error = "登录已失效，请重新输入密码"
            } catch (e: Exception) {
                error = e.message ?: "加载失败"
            } finally {
                loading = false
            }
        }
    }

    fun saveBookmark(
        name: String, url: String, category: String,
        editing: Bookmark?
    ) {
        if (busy) return
        busy = true
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    Api.save(
                        name = name,
                        url = Api.normalizeUrl(url),
                        category = category.ifBlank { "未分类" },
                        isEditing = editing != null,
                        originalName = editing?.name.orEmpty(),
                        originalUrl = editing?.url.orEmpty()
                    )
                }
                toast = if (editing == null) "已添加" else "已保存"
                refresh()
            } catch (e: Exception) {
                toast = e.message ?: "保存失败"
            } finally {
                busy = false
            }
        }
    }

    fun deleteBookmark(item: Bookmark) {
        if (busy) return
        busy = true
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.delete(item.name, item.url, item.category) }
                toast = "已删除"
                refresh()
            } catch (e: Exception) {
                toast = e.message ?: "删除失败"
            } finally {
                busy = false
            }
        }
    }

    fun pinToTop(item: Bookmark) {
        val names = bookmarks.filter { it.category == item.category }.map { it.name }
        val order = listOf(item.name) + names.filter { it != item.name }
        if (order == names) return
        busy = true
        viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { Api.reorder(item.category, order) }
                toast = "已置顶"
                refresh()
            } catch (e: Exception) {
                toast = e.message ?: "置顶失败"
            } finally {
                busy = false
            }
        }
    }

    fun fetchTitle(url: String, onResult: (String) -> Unit) {
        viewModelScope.launch {
            val title = withContext(Dispatchers.IO) {
                runCatching { Api.siteTitle(url) }.getOrDefault("")
            }
            onResult(if (title.isNotEmpty()) title else Api.nameFromUrl(url))
        }
    }

    fun toggleCollapse(name: String) {
        val next = if (collapsed.contains(name)) collapsed - name else collapsed + name
        collapsed = next
        prefs.edit().putStringSet(KEY_COLLAPSED, next).apply()
    }

    fun groups(): List<Group> {
        val k = keyword.trim().lowercase()
        var list = bookmarks
        selectedCategory?.let { cat -> list = list.filter { it.category == cat } }
        if (k.isNotEmpty()) {
            list = list.filter { (it.name + " " + it.url).lowercase().contains(k) }
        }
        val buckets = LinkedHashMap<String, MutableList<Bookmark>>()
        list.forEach { buckets.getOrPut(it.category) { mutableListOf() }.add(it) }
        val ordered = categories.filter { buckets.containsKey(it) } +
            buckets.keys.filter { it !in categories }
        return ordered.map { Group(it, buckets[it].orEmpty()) }
    }

    fun countOf(category: String): Int = bookmarks.count { it.category == category }

    companion object {
        private const val KEY_COOKIE = "cookie"
        private const val KEY_COLLAPSED = "collapsed"
        private const val KEY_THEME = "dark"
    }
}