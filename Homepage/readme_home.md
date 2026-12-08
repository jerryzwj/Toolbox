# 我的导航

部署在 Cloudflare Workers 上的个人网址导航站。一个 JS 文件同时包含后端接口和前端页面，数据存在 Workers KV，零服务器、零构建。

整站由**一个页面访问密码**保护：没登录只看得到验证页，验证通过后发一枚 24 小时有效的 Cookie，期间增删改书签不再需要输密码。

## 功能

- 页面级密码验证（Cookie 免密 24 小时），右上角可一键退出
- 顶部实时搜索，输入即按名称 / 网址过滤
- 书签增删改，新分类自动创建，分类被删空后自动清理；输入网址后由服务端抓取网页 `<title>` 自动回填名称，读不到时按域名兜底，名称随时可手动改；名称栏右上还有「获取名称」按钮可手动触发一次识别
- 分类标签栏筛选，分类输入框带模糊匹配下拉联想
- 分类标题滚动吸顶，点标题可折叠分组，折叠状态记在 localStorage
- 卡片拖拽排序（桌面），拖拽后只在该分类内部换位置，不打乱分类顺序；置顶入口在编辑弹窗里
- 数据备份：导出全量 JSON，导入 JSON 或浏览器导出的书签 HTML（合并 / 覆盖两种模式）
- 点卡片直接在新标签页打开；复制链接和置顶都收进编辑弹窗，卡片上只留编辑、删除两个按钮，把宽度让给名称
- 深色 / 浅色主题，跟随系统偏好，选择记在 localStorage
- 自带 PWA：`/manifest.json` + `/sw.js`，可"添加到主屏幕"全屏打开，断网读缓存
- 前端 5 分钟 localStorage 缓存，接口异常时降级读缓存
- 内置 API 说明弹窗，随代码一起分发，不用另开文档
- 响应式：卡片网格按宽度自动排布列数，手机两列、宽屏自动补列

## 技术栈

| 层 | 选型 |
|---|---|
| 运行时 | Cloudflare Workers（ES Module，`export default { fetch }`） |
| 存储 | Workers KV，绑定名 `BOOKMARKS_KV` |
| 前端 | 原生 HTML + Tailwind CSS（CDN）+ Font Awesome 4.7（CDN） |
| 鉴权 | 环境变量密码 + HttpOnly Cookie |
| PWA | Worker 内直接下发 manifest、SVG 图标与 service worker |

## 文件结构

```
Homepage/
├── worker_home.js      # 全部代码：鉴权 + 4 个 API + 内嵌页面
├── readme_home.md      # 本文档
└── PersonalHome/       # 配套 Android 客户端（WebView 套壳，可选）
```

## 部署

### 1. 建 KV 命名空间

```bash
npx wrangler kv namespace create BOOKMARKS_KV
```

记下返回的 `id`，填进 `wrangler.toml`。

### 2. wrangler.toml

仓库里已带一份，线上实际配置如下（Worker 名 `zy`，KV 命名空间 `NAV_KV`，绑定名 `BOOKMARKS_KV`）：

```toml
name = "zy"
main = "worker_home.js"
compatibility_date = "2026-01-15"

[[kv_namespaces]]
binding = "BOOKMARKS_KV"
id = "f18285c333f14aebb89799937bc5142d"
```

密码不放在 toml 里，改用 Secret（见下）。绑定名仍是 `BOOKMARK_PASSWORD`，含义是**整页访问密码**；没配置时回落为 `123`，正式环境务必配好。

### 3. 部署

```bash
cd Homepage
npx wrangler deploy
```

自定义域名 `zy.1970.qzz.io` 绑在 Worker `zy` 上，部署后会同步生效。注意 wrangler 会用 toml 里的 bindings 覆盖线上设置，加绑定必须同时改 toml，否则会被清掉；Secret 不受影响。

### 本地调试

```bash
npx wrangler dev
```

加 `--remote` 才连真实 KV，否则读写的是本地模拟 KV。

### 密码用 Secret

```bash
npx wrangler secret put BOOKMARK_PASSWORD
```

会提示输入密码，写进加密存储，dashboard 和仓库里都看不到明文。注意：Secret 与 `[vars]` 同名会冲突，toml 里不要再写这一项。

## 鉴权流程

```
GET /             → 无 Cookie  → 返回验证页（深色卡片 + 密码框）
POST /auth-login  → 密码正确   → Set-Cookie: bookmark_page_auth=valid（24 小时）
                                → 前端 location.reload()，进入导航页
GET /logout       → 302 到 /，并清除 Cookie
```

Cookie 属性：`Max-Age=86400; Path=/; HttpOnly; SameSite=Strict; Secure`。

几个由此产生的特性，用之前要清楚：

- `Secure` 意味着**只能走 HTTPS**，本地 `http://localhost` 调试时 Cookie 写不进去，会出现"验证成功又跳回验证页"，用 `wrangler dev --local --local-protocol https` 或直接部署到测试域名验证。
- `SameSite=Strict` 挡住了跨站携带 Cookie，浏览器端基本不存在 CSRF 问题。
- 密码是明文字符串比对，没有失败次数限制和速率限制，防护完全靠 Cloudflare 自身。公开站点建议再套一层 Cloudflare Access。
- 除 `/auth-login` 和 `/logout` 外，所有路径（含 `/api/*`）在未鉴权时都返回验证页 HTML 而不是 JSON，所以命令行直接 curl 接口会拿到一段 HTML，这不是故障。

## 数据模型

### KV 键

| 键 | 内容 |
|---|---|
| `bookmarks:categories` | 分类名数组，如 `["工具类","编程类"]` |
| `bookmarks:{分类名}` | 该分类下的书签数组 |

### 单条书签

```json
{ "name": "GitHub", "url": "https://github.com" }
```

分类不落在书签对象里，由所在的 KV 键决定；接口返回时会补上 `category` 字段。

### 旧数据迁移

首次读取时若分类列表为空，会检查旧的单键 `bookmarks`（扁平数组），按 `item.category || '未分类'` 自动拆分写入分类结构。全新部署不会触发，无需在意。

### localStorage 键

| 键 | 说明 |
|---|---|
| `bookmarks_all` / `bookmarks_all_timestamp` | 全量书签缓存及时间戳 |
| `bookmarks_{分类}` / `..._timestamp` | 单分类缓存及时间戳 |
| `bookmarks_categories` | 分类列表本地备份，接口挂了用来兜底 |
| `theme` | `light` / `dark` |

任何写操作成功后都会清空相关缓存再重新拉取，正常情况下改完立即生效。

## API

四个业务接口都返回 JSON 并带 `Access-Control-Allow-Origin: *`。**全部要求在已登录状态下调用**，否则返回验证页。

### `GET /api/get-categories`

```json
["工具类", "编程类", "影音类"]
```

### `GET /api/get-bookmarks?category=`

`category` 省略或传 `all` 时，按分类列表逐个读 KV 再合并；传具体分类名只返回该分类。异常一律返回空数组。

```json
[{ "name": "GitHub", "url": "https://github.com", "category": "编程类" }]
```

### `POST /api/save-bookmark`

```json
{
  "name": "GitHub",
  "url": "https://github.com",
  "category": "编程类",
  "isEditing": false,
  "originalName": "",
  "originalUrl": ""
}
```

- 编辑：`isEditing: true` 且带 `originalName` + `originalUrl`，服务端用它精确定位旧记录后原地替换。
- 新增：按 **`name`** 在同一分类内查重，同名则覆盖旧 URL，不同名 `unshift` 到列表最前。同分类下不存在两个同名书签。
- 分类不存在会自动创建，写入 `bookmarks:categories` 时去重后排序。

成功返回 `{"success": true}`，异常返回 400 + `{"success": false, "msg": "..."}`。

### `POST /api/delete-bookmark`

```json
{ "name": "GitHub", "url": "https://github.com", "category": "编程类" }
```

按 `name` + `url` 精确匹配删除。分类被删空时同步从分类列表移除。

### `POST /api/reorder-bookmarks`

```json
{ "category": "云服务", "order": ["多站点代理", "文件中转站"] }
```

按传入的名称顺序重写该分类的数组，没出现在 `order` 里的项按原顺序追加到末尾。前端拖拽和"置顶"都走这个接口。**前端保存后只在原位置替换这一组元素，不会把整个分类挪到列表末尾**，避免刷新后分类顺序被打乱。

### `GET /api/site-title?url=https://example.com`

服务端抓取目标网页标题，给「添加网址」自动填名称用：

```json
{ "success": true, "title": "GitHub - jerryzwj/Toolbox: ...", "status": 200 }
```

只接受 http/https，6 秒超时，最多读前 300KB，失败返回 `{"success":false}`。反爬站点（如 B 站返回 412）取不到时前端退回域名。

### `GET /api/export`

返回全量备份，带 `Content-Disposition` 可直接下载：

```json
{ "exported_at": "...", "categories": ["..."], "bookmarks": { "云服务": [{ "name": "...", "url": "..." }] } }
```

### `POST /api/import`

```json
{ "payload": { "工具": [{ "name": "GitHub", "url": "https://github.com" }] }, "mode": "merge" }
```

`mode=merge` 追加并跳过同名或同 URL 的重复项；`mode=replace` 先清空全部书签再写入。返回 `{success, added, skipped, categories}`。

### `POST /api/cleanup-empty`

清扫分类被删空后残留的 `bookmarks:xxx` 空键（值为 `[]`），并按现存非空键重建 `bookmarks:categories`。返回被清理的分类名列表。

```json
{ "success": true, "removed": ["Workers", "docker"], "categories": ["云服务", "工具"] }
```

删除最后一本书签时接口已直接 `delete` 掉该键，这个接口只用于清理历史遗留。

### `POST /auth-login`

```json
{ "password": "页面访问密码" }
```

成功 `{"success": true}` 并下发 Cookie；失败 401 + `{"success": false, "msg": "页面访问密码错误"}`。

### `GET /logout`

无需请求体，302 回 `/` 并清除 Cookie。

## 前端交互

- **主题**：优先读 `localStorage.theme`，没有则用 `prefers-color-scheme`。深色是紫色玻璃态 + 呼吸灯 + 星空背景，浅色是白底卡片 + 淡紫渐变底。
- **顶栏**：标题 + 主题切换 / API 文档 / 退出 / 添加 四个按钮，窄屏自动换行。
- **添加 / 编辑**：`#modal` 弹窗，点遮罩空白或 ✕ 关闭，表单已禁用自动填充。改分类时先删旧分类记录再写入新分类。
- **删除**：`#deleteModal` 二次确认，不再需要密码。
- **API 文档**：`#apiDocModal`，`max-w-2xl` 可滚动，内容硬编码在页面里，改接口记得同步这块。
- **卡片**：首字生成图标，整卡点击 `window.open` 新标签打开，卡片上只有编辑、删除两个按钮（用 `e.stopPropagation()` 防误跳转）。手机上四个按钮会挤到名称只剩两三个字，所以置顶、复制收进了编辑弹窗；拖拽结束后 300ms 内不触发跳转，避免误开页面。
- **分类选择**：不再用下拉浮层，改成输入框下方常驻一排 chips（`#categoryChips`），由 `renderCategoryChips()` 按已有分类生成，选中态高亮；点一下填进输入框，也可以直接手输新分类。输入框 `input` / `focus` 时重绘以更新高亮。手机上不会再有浮层遮住上面几行表单。
- **弹窗层级**：吸顶的分类标题 `z-index: 20`，而 Tailwind 默认没有 `z-99` 这类类名，弹窗层叠上下文失效会被标题压住。现在四个弹窗都用内联 `z-index: 900~930`。
- **弹窗高度**：`.modal-glass` 统一 `max-height: 90vh` + `overflow-y: auto`，分类多到两排时小屏也不会顶出可视区。

分类选择的样子（点击直接填入并高亮，也可以手输新分类）：

| 浅色 | 深色 |
| --- | --- |
| ![分类 chips 浅色](docs/category-chips-light.png) | ![分类 chips 深色](docs/category-chips-dark.png) |
- **新增名称**：填了网址后前端先按域名给个占位名，随后调 `/api/site-title` 让服务端去抓目标网页 `<title>` 回填；抓不到（反爬 412、超时、无 title）就保留域名名并在提示里说明。手动改过名称后不再自动覆盖；编辑已有书签时不自动填充。
- **`/api/site-title` 是唯一会出站请求的接口**：6 秒超时，只读前 300KB，只取 `<title>`，不做其他解析；上线前请确认这个出口行为可接受。
- **事件绑定**：书签列表走事件委托绑一次，重渲染无需重复绑定。

## 已知问题

- **`Secure` Cookie 限制了本地调试**：见鉴权流程一节。
- **同名覆盖语义**：非编辑模式按名称查重，同一分类下放不了两个同名不同 URL 的入口。
- **配色池只剩一个颜色**：`cardColorPool` / `darkCardColorPool` 都只留单色，随机配色是废弃代码。
- **自动名称是启发式的**：优先用网页 `<title>`，取不到才退回域名规则；反爬站点拿到的可能是验证页标题（如知乎返回「安全验证 - 知乎」），这时手改或点「获取名称」重试。

## 相关

`JianNavNative/` 是现在的 Android 客户端，纯原生 Kotlin + Compose 实现，直接调本节列出的 REST 接口，不套 WebView，支持深浅色切换，详见该目录 `README.md`。

| 浅色 | 深色 |
| --- | --- |
| <img src="JianNavNative/docs/home-light.png" width="240"> | <img src="JianNavNative/docs/home-dark.png" width="240"> |

原先 `PersonalHome/` 那个 WebView 套壳客户端（加载 Worker 页面、进度条、错误页、离线缓存）已被上面的原生客户端取代，代码已删除，需要时从 Git 历史里取。