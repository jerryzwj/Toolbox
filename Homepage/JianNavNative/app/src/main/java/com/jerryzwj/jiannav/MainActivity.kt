package com.jerryzwj.jiannav

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.ArrowUpward
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Folder
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.Logout
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.ViewModule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch

/** 一套配色。浅色是白底蓝卡，深色是近黑底深蓝卡，其余语义一致。 */
private data class Palette(
    val primary: Color,
    val bg: Color,
    val card: Color,
    val surface: Color,
    val textMain: Color,
    val textSub: Color,
    val hint: Color,
    val chipBorder: Color,
    val chipText: Color,
    val chipUnselected: Color,
    val iconBg: Color,
    val brand: Color
)

private val LightPalette = Palette(
    primary = Color(0xFF3B5BFE),
    bg = Color(0xFFF5F7FB),
    card = Color(0xFFE3ECFD),
    surface = Color(0xFFFFFFFF),
    textMain = Color(0xFF1F2430),
    textSub = Color(0xFF6B7280),
    hint = Color(0xFF9CA3AF),
    chipBorder = Color(0xFFE5E9F2),
    chipText = Color(0xFF4B5563),
    chipUnselected = Color(0xFFF1F3F9),
    iconBg = Color(0x334A5BFE),
    brand = Color(0xFF22C55E)
)

private val DarkPalette = Palette(
    primary = Color(0xFF7B93FF),
    bg = Color(0xFF0E1218),
    card = Color(0xFF1A2230),
    surface = Color(0xFF161C25),
    textMain = Color(0xFFE7ECF4),
    textSub = Color(0xFF98A2B3),
    hint = Color(0xFF6B7280),
    chipBorder = Color(0xFF27303D),
    chipText = Color(0xFFC6CFDB),
    chipUnselected = Color(0xFF1D242E),
    iconBg = Color(0x4D7B93FF),
    brand = Color(0xFF22C55E)
)

private val LocalPalette = staticCompositionLocalOf { LightPalette }

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val vm: NavViewModel = viewModel()
            val palette = if (vm.dark) DarkPalette else LightPalette
            SideEffect {
                window.statusBarColor = palette.bg.toArgb()
                window.navigationBarColor = palette.bg.toArgb()
                val controller = WindowCompat.getInsetsController(window, window.decorView)
                controller.isAppearanceLightStatusBars = !vm.dark
                controller.isAppearanceLightNavigationBars = !vm.dark
            }
            CompositionLocalProvider(LocalPalette provides palette) {
                MaterialTheme(
                    colorScheme = if (vm.dark) darkColorScheme(
                        primary = palette.primary,
                        onPrimary = Color(0xFF0E1218),
                        background = palette.bg,
                        surface = palette.surface,
                        onSurface = palette.textMain,
                        surfaceVariant = palette.card,
                        onSurfaceVariant = palette.textSub,
                        outline = palette.chipBorder
                    ) else lightColorScheme(
                        primary = palette.primary,
                        onPrimary = Color.White,
                        background = palette.bg,
                        surface = palette.surface,
                        onSurface = palette.textMain,
                        outline = palette.chipBorder
                    )
                ) {
                    Surface(color = palette.bg, modifier = Modifier.fillMaxSize()) {
                        if (vm.loggedIn) HomeScreen(vm) else LoginScreen(vm)
                    }
                }
            }
        }
    }
}

@Composable
private fun LoginScreen(vm: NavViewModel) {
    val p = LocalPalette.current
    var pwd by remember { mutableStateOf("") }
    Column(
        modifier = Modifier.fillMaxSize().padding(horizontal = 28.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier.size(66.dp).clip(RoundedCornerShape(20.dp)).background(p.brand),
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Rounded.ViewModule, null, tint = Color.White, modifier = Modifier.size(34.dp))
        }
        Spacer(Modifier.height(18.dp))
        Text("简·导航", fontSize = 24.sp, fontWeight = FontWeight.Bold, color = p.textMain)
        Spacer(Modifier.height(6.dp))
        Text("输入页面访问密码", fontSize = 13.sp, color = p.textSub)
        Spacer(Modifier.height(26.dp))
        OutlinedTextField(
            value = pwd,
            onValueChange = { pwd = it },
            modifier = Modifier.fillMaxWidth(),
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            placeholder = { Text("页面访问密码") },
            leadingIcon = { Icon(Icons.Rounded.Lock, null, tint = p.textSub) },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done)
        )
        vm.error?.let {
            Text(it, color = MaterialTheme.colorScheme.error, fontSize = 13.sp, modifier = Modifier.padding(top = 10.dp))
        }
        Spacer(Modifier.height(20.dp))
        Button(
            onClick = { vm.login(pwd) },
            enabled = !vm.busy,
            modifier = Modifier.fillMaxWidth().height(50.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            if (vm.busy) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
            else Text("进入", fontSize = 16.sp)
        }
        Spacer(Modifier.height(14.dp))
        Text("登录状态本地保存，服务端 Cookie 有效期 24 小时", fontSize = 12.sp, color = p.hint)
        Spacer(Modifier.height(8.dp))
        IconButton(onClick = { vm.toggleTheme() }) {
            Icon(
                if (vm.dark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                if (vm.dark) "切换到浅色" else "切换到深色",
                tint = p.textSub
            )
        }
    }
}

@OptIn(ExperimentalFoundationApi::class, ExperimentalLayoutApi::class)
@Composable
private fun HomeScreen(vm: NavViewModel) {
    val p = LocalPalette.current
    val ctx = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    var adding by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Bookmark?>(null) }
    var deleting by remember { mutableStateOf<Bookmark?>(null) }
    var menuOpen by remember { mutableStateOf(false) }

    LaunchedEffect(vm.toast) {
        val msg = vm.toast
        if (msg != null) {
            vm.toast = null
            snackbar.showSnackbar(msg)
        }
    }

    Scaffold(
        containerColor = p.bg,
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            Row(
                modifier = Modifier.fillMaxWidth().background(p.bg).statusBarsPadding()
                    .padding(start = 16.dp, end = 6.dp, top = 8.dp, bottom = 4.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier.size(30.dp).clip(RoundedCornerShape(9.dp)).background(p.brand),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Rounded.ViewModule, null, tint = Color.White, modifier = Modifier.size(18.dp))
                }
                Spacer(Modifier.width(10.dp))
                Text("简·导航", fontSize = 19.sp, fontWeight = FontWeight.Bold, color = p.textMain)
                Spacer(Modifier.weight(1f))
                IconButton(onClick = { vm.toggleTheme() }) {
                    Icon(
                        if (vm.dark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode,
                        if (vm.dark) "切换到浅色" else "切换到深色",
                        tint = p.textSub
                    )
                }
                IconButton(onClick = { vm.refresh() }) {
                    Icon(Icons.Rounded.Refresh, "刷新", tint = p.textSub)
                }
                Box {
                    IconButton(onClick = { menuOpen = true }) {
                        Icon(Icons.Rounded.MoreVert, "更多", tint = p.textSub)
                    }
                    DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                        DropdownMenuItem(
                            text = { Text("退出登录") },
                            leadingIcon = { Icon(Icons.Rounded.Logout, null) },
                            onClick = { menuOpen = false; vm.logout() }
                        )
                    }
                }
            }
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { adding = true }, containerColor = p.primary, contentColor = Color.White) {
                Icon(Icons.Rounded.Add, "添加网址")
            }
        }
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            // 搜索
            OutlinedTextField(
                value = vm.keyword,
                onValueChange = { vm.keyword = it },
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp),
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                placeholder = { Text("搜索名称或网址", fontSize = 14.sp) },
                leadingIcon = { Icon(Icons.Rounded.Search, null, tint = p.textSub) },
                trailingIcon = {
                    if (vm.keyword.isNotEmpty()) {
                        IconButton(onClick = { vm.keyword = "" }) {
                            Icon(Icons.Rounded.Close, "清空", tint = p.textSub)
                        }
                    }
                }
            )

            // 分类筛选
            val chips = buildList {
                add(null to "全部")
                vm.categories.forEach { add(it to it) }
            }
            LazyRow(
                modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 14.dp)
            ) {
                items(chips.size) { i ->
                    val (value, label) = chips[i]
                    val selected = vm.selectedCategory == value
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(if (selected) p.primary else p.surface)
                            .border(1.dp, if (selected) p.primary else p.chipBorder, RoundedCornerShape(50))
                            .combinedClickable(onClick = { vm.selectedCategory = value })
                            .padding(horizontal = 15.dp, vertical = 8.dp)
                    ) {
                        Text(
                            label,
                            fontSize = 13.sp,
                            color = if (selected) Color.White else p.chipText,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal
                        )
                    }
                }
            }

            Box(Modifier.weight(1f)) {
                when {
                    vm.loading && vm.bookmarks.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = p.primary)
                    }
                    vm.bookmarks.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(vm.error ?: "还没有网址", color = p.textSub, fontSize = 14.sp)
                            Spacer(Modifier.height(12.dp))
                            TextButton(onClick = { vm.refresh() }) { Text("重新加载") }
                        }
                    }
                    else -> {
                        val groups = vm.groups()
                        LazyColumn(
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 96.dp)
                        ) {
                            groups.forEach { group ->
                                stickyHeader(key = "h-${group.name}") {
                                    val collapsed = vm.keyword.isBlank() && vm.collapsed.contains(group.name)
                                    Row(
                                        modifier = Modifier.fillMaxWidth().background(p.bg)
                                            .combinedClickable(onClick = { vm.toggleCollapse(group.name) })
                                            .padding(horizontal = 16.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Icon(Icons.Rounded.Folder, null, tint = p.primary, modifier = Modifier.size(18.dp))
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            "${group.name}（${group.items.size}个）",
                                            fontSize = 15.sp, fontWeight = FontWeight.Bold, color = p.textMain
                                        )
                                        Spacer(Modifier.weight(1f))
                                        Icon(
                                            if (collapsed) Icons.Rounded.KeyboardArrowDown else Icons.Rounded.KeyboardArrowUp,
                                            null, tint = p.textSub, modifier = Modifier.size(18.dp)
                                        )
                                    }
                                }
                                if (vm.keyword.isNotBlank() || !vm.collapsed.contains(group.name)) {
                                    items(group.items.chunked(2), key = { row -> row.joinToString("|") { it.category + it.name + it.url } }) { row ->
                                        Row(
                                            modifier = Modifier.fillMaxWidth()
                                                .padding(horizontal = 12.dp, vertical = 4.dp),
                                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                                        ) {
                                            row.forEach { item ->
                                                BookmarkCard(
                                                    item = item,
                                                    modifier = Modifier.weight(1f),
                                                    onOpen = { openUrl(ctx, item.url) },
                                                    onCopy = {
                                                        clipboard.setText(AnnotatedString(item.url))
                                                        scope.launch { snackbar.showSnackbar("已复制：${item.url}") }
                                                    },
                                                    onPin = { vm.pinToTop(item) },
                                                    onEdit = { editing = item },
                                                    onDelete = { deleting = item }
                                                )
                                            }
                                            if (row.size == 1) Spacer(Modifier.weight(1f))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (adding) {
        BookmarkDialog(
            item = null,
            categories = vm.categories,
            busy = vm.busy,
            onFetchTitle = vm::fetchTitle,
            onDismiss = { adding = false },
            onSave = { name, url, cat ->
                vm.saveBookmark(name, url, cat, null)
                adding = false
            }
        )
    }

    editing?.let { current ->
        BookmarkDialog(
            item = current,
            categories = vm.categories,
            busy = vm.busy,
            onFetchTitle = vm::fetchTitle,
            onDismiss = { editing = null },
            onSave = { name, url, cat ->
                vm.saveBookmark(name, url, cat, current)
                editing = null
            }
        )
    }

    deleting?.let { current ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("删除网址") },
            text = { Text("确定要删除「${current.name}」吗？删除后无法恢复。") },
            confirmButton = {
                TextButton(onClick = {
                    vm.deleteBookmark(current)
                    deleting = null
                }) { Text("删除", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { deleting = null }) { Text("取消") }
            }
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun BookmarkCard(
    item: Bookmark,
    modifier: Modifier = Modifier,
    onOpen: () -> Unit,
    onCopy: () -> Unit,
    onPin: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit
) {
    val p = LocalPalette.current
    var menu by remember { mutableStateOf(false) }
    Box(modifier = modifier.height(84.dp)) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .clip(RoundedCornerShape(16.dp))
                .background(p.card)
                .combinedClickable(onClick = onOpen, onLongClick = { menu = true })
                .padding(horizontal = 10.dp, vertical = 10.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    modifier = Modifier.size(24.dp).clip(RoundedCornerShape(7.dp)).background(p.iconBg),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        item.name.take(1).uppercase(),
                        fontSize = 12.sp, fontWeight = FontWeight.Bold, color = p.primary
                    )
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    item.name,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = p.textMain,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            Spacer(Modifier.weight(1f))
            Text(
                item.url,
                fontSize = 11.sp,
                color = p.textSub,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(text = { Text("置顶") }, leadingIcon = { Icon(Icons.Rounded.ArrowUpward, null) },
                onClick = { menu = false; onPin() })
            DropdownMenuItem(text = { Text("复制链接") }, leadingIcon = { Icon(Icons.Rounded.ContentCopy, null) },
                onClick = { menu = false; onCopy() })
            DropdownMenuItem(text = { Text("编辑") }, leadingIcon = { Icon(Icons.Rounded.Edit, null) },
                onClick = { menu = false; onEdit() })
            DropdownMenuItem(text = { Text("删除") }, leadingIcon = { Icon(Icons.Rounded.Delete, null) },
                onClick = { menu = false; onDelete() })
        }
    }
}

@OptIn(ExperimentalLayoutApi::class, ExperimentalFoundationApi::class)
@Composable
private fun BookmarkDialog(
    item: Bookmark?,
    categories: List<String>,
    busy: Boolean,
    onFetchTitle: (String, (String) -> Unit) -> Unit,
    onDismiss: () -> Unit,
    onSave: (String, String, String) -> Unit
) {
    val p = LocalPalette.current
    var name by remember(item) { mutableStateOf(item?.name.orEmpty()) }
    var url by remember(item) { mutableStateOf(item?.url.orEmpty()) }
    var category by remember(item) { mutableStateOf(item?.category.orEmpty()) }
    var fetching by remember { mutableStateOf(false) }
    var hint by remember(item) {
        mutableStateOf(if (item == null) "填了网址可点「获取名称」自动读取网站标题" else "可点「获取名称」重新读取，或直接手改")
    }

    val doFetch = {
        if (url.isNotBlank()) {
            fetching = true
            hint = "正在读取网站名称…"
            onFetchTitle(url) { title ->
                name = title
                fetching = false
                hint = "已读取：$title"
            }
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (item == null) "添加网址" else "编辑网址") },
        text = {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("网站名称", fontSize = 13.sp, color = p.textSub, modifier = Modifier.weight(1f))
                    TextButton(onClick = doFetch, enabled = !fetching) {
                        Text(if (fetching) "识别中…" else "获取名称", fontSize = 13.sp)
                    }
                }
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    placeholder = { Text("例如：百度") }
                )
                Text(hint, fontSize = 11.sp, color = p.hint, modifier = Modifier.padding(top = 4.dp))

                Spacer(Modifier.height(10.dp))
                Text("网站地址", fontSize = 13.sp, color = p.textSub)
                OutlinedTextField(
                    value = url,
                    onValueChange = { url = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    placeholder = { Text("https://www.baidu.com") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next)
                )

                Spacer(Modifier.height(10.dp))
                Text("分类", fontSize = 13.sp, color = p.textSub)
                OutlinedTextField(
                    value = category,
                    onValueChange = { category = it },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    shape = RoundedCornerShape(12.dp),
                    placeholder = { Text("例如：工具") }
                )
                if (categories.isNotEmpty()) {
                    FlowRow(
                        modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        categories.forEach { cat ->
                            val on = cat == category
                            Box(
                                modifier = Modifier
                                    .padding(vertical = 2.dp)
                                    .clip(RoundedCornerShape(50))
                                    .background(if (on) p.primary else p.chipUnselected)
                                    .combinedClickable(onClick = { category = cat })
                                    .padding(horizontal = 10.dp, vertical = 5.dp)
                            ) {
                                Text(cat, fontSize = 12.sp, color = if (on) Color.White else p.chipText)
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    val finalName = name.trim().ifBlank { Api.nameFromUrl(url) }
                    val finalUrl = Api.normalizeUrl(url)
                    if (finalUrl.isBlank()) {
                        hint = "请先填写网站地址"
                    } else {
                        onSave(finalName, finalUrl, category.trim())
                    }
                },
                enabled = !busy
            ) { Text("保存") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("取消") } }
    )
}

private fun openUrl(ctx: Context, url: String) {
    val abs = Api.normalizeUrl(url)
    if (abs.isBlank()) return
    try {
        ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(abs)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (e: Exception) {
        // 没有可处理的应用时忽略
    }
}