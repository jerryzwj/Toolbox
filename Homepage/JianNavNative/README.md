# 简·导航 Android 原生客户端

「我的导航」网址导航站的纯原生 Android 客户端，替代原来 WebView 套壳的 `PersonalHome`。Kotlin + Jetpack Compose + Material 3，单 Activity，网络层只用 `HttpURLConnection` + `org.json`。

## 界面

| 浅色 | 深色 |
| --- | --- |
| <img src="docs/home-light.png" width="270"> | <img src="docs/home-dark.png" width="270"> |
| 分类吸顶，点标题折叠；卡片双列，长按出菜单 | 顶栏月亮/太阳按钮切换，配色整套跟着换 |

| 新增 / 编辑 | 长按菜单 |
| --- | --- |
| <img src="docs/dialog-light.png" width="270"> | <img src="docs/menu-light.png" width="270"> |
| 名称、地址、分类 chips，右上「获取名称」读网页标题 | 置顶、复制链接、编辑、删除 |

深色下的弹窗：

<img src="docs/dialog-dark.png" width="270">

## 环境要求

- JDK 17（本机 `C:\Program Files\Java\jdk-17`）。系统默认 `java` 是 25，Gradle 8.2.1 跑不起来，必须先设 `JAVA_HOME`。
- `ANDROID_HOME=D:\Android\Sdk`，需 platforms 34 与 build-tools 34.0.0 以上。

## 构建

```powershell
$env:JAVA_HOME='C:\Program Files\Java\jdk-17'
cd D:\code\Toolbox\Homepage\JianNavNative
.\gradlew.bat assembleDebug --no-daemon -q
```

产物：`app\build\outputs\apk\debug\app-debug.apk`，安装到手机用 `adb install -r`。

正式包：

```powershell
.\gradlew.bat assembleRelease --no-daemon -q
```

产物 `app\build\outputs\apk\release\app-release.apk`，用 `keystore\jiannav.jks` 签名（alias `jiannav`，口令 `jiannav2026`，有效期 30 年）。这个 keystore 要留着，后续版本必须用同一个签名覆盖安装。

## 服务端与域名

- 主域名 `https://win.wenjun.eu.org`，备用 `https://win.zhangwenjun.eu.org`，两个域名指向同一份 Worker 与 KV，数据完全一致（实测 1.2s / 2.3s）。
- `Api.HOSTS` 按索引轮换：请求抛异常就切下一个域名重试一次；收到 401 直接抛 `AuthRequired`，不切域名，避免把密码失效误判成网络问题。
- 登录只校验 Cookie 值是否为 `valid`。登录成功后把 `bookmark_page_auth=valid` 存进 SharedPreferences，之后每个请求手动带上。
- 用到的接口（除 `/auth-login` 外都需要 Cookie）：`/auth-login`、`/api/get-categories`、`/api/get-bookmarks`、`/api/save-bookmark`、`/api/delete-bookmark`、`/api/reorder-bookmarks`、`/api/site-title`。

## 功能对照

| 网页版 | 原生版 |
| --- | --- |
| 密码登录 | 登录页，登录态持久化，401 自动退回登录 |
| 分类吸顶 + 点击折叠 | `stickyHeader`，折叠状态存 SharedPreferences |
| 分类筛选 chips | 顶部横向 chips，含「全部」 |
| 搜索名称/网址 | 顶栏搜索框，输入即过滤，搜索时强制展开所有匹配分组 |
| 双列卡片 | `LazyColumn` + `chunked(2)`，卡高 84dp，首字图标 |
| 点击打开 | `Intent.ACTION_VIEW` 交给系统浏览器 |
| 卡片按钮 | 卡片上不放按钮，长按弹菜单：置顶 / 复制链接 / 编辑 / 删除 |
| 新增、编辑 | 同一个 `BookmarkDialog`，分类用 chips 选择 |
| 「获取名称」 | 对话框内按钮，调 `/api/site-title` 抓 `<title>`，失败回退域名 |
| 深浅色 | 顶栏一键切换，首次启动跟随系统，选择本地记住 |
| 导入导出、PWA、拖拽排序 | 未做（网页版专有） |

## 目录

- `app/src/main/java/com/jerryzwj/jiannav/Api.kt`：网络层，双域名 failover、Cookie、各接口封装、`normalizeUrl` / `nameFromUrl`。
- `app/src/main/java/com/jerryzwj/jiannav/NavViewModel.kt`：状态与动作，`groups()` 负责按分类顺序分组、关键字过滤、折叠集合，另管深浅色偏好。
- `app/src/main/java/com/jerryzwj/jiannav/MainActivity.kt`：全部 Compose UI（登录页、主页、卡片、书签对话框、`Palette` 两套配色）。
- `app/src/main/res/`：应用名「简·导航」、启动图标、主题。
- `docs/`：README 用的界面截图，540px 宽。

## 验证记录（模拟器 AVD jian_test，1080×2400）

- 登录、分类与书签加载（6 分类 40 条）正常。
- 分类折叠 / 展开正常，折叠状态重启后保留。
- 长按卡片弹出置顶 / 复制链接 / 编辑 / 删除菜单正常。
- 新增：填网址点「获取名称」拿到 `bilibili` 并回填，选分类保存成功，列表数量同步刷新（测完已删回 40 条）。
- 搜索 `kate` 命中 2 条，匹配分组自动展开。
- 深浅色切换：顶栏按钮即时生效，弹窗、搜索框、chips、状态栏图标一起变；杀掉重进保持上次选择。
- 1.0.0 → 1.1.0 用同一签名覆盖安装成功，登录态与本地偏好保留。
- 未验证：真机、Android 7 及更早系统、弱网下的域名切换。

## 已知取舍

- SharedPreferences 里存的是服务端下发的固定 Cookie 值 `valid`，不是用户密码；清数据即退出。
- 卡片 URL 单行省略号展示，长链接看不到完整地址，点进编辑可复制。
- 分类没有配色，卡片统一浅蓝（深色下深蓝）底，没做网页版那套按分类随机取色。