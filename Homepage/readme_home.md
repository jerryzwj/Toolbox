# 我的专属网址导航

一个部署在 Cloudflare Workers 上的个人网址导航站。单个 40KB 的 JS 文件同时包含后端 API 和前端页面，数据存在 Workers KV 里，零服务器、零构建步骤。

## 功能

- 书签增删改，新增的分类自动创建，分类下最后一条书签被删掉时分类自动清理
- 分类标签栏筛选，分类输入框带模糊匹配下拉联想
- 深色 / 浅色主题切换，跟随系统偏好，选择记在 localStorage
- 所有写操作需要操作密码，密码由环境变量 `BOOKMARK_PASSWORD` 提供
- 前端 5 分钟 localStorage 缓存，请求失败时降级读缓存
- 响应式布局：桌面 2→6 列网格，移动端两列 + 横向滚动的分类栏

## 技术栈

| 层 | 选型 |
|---|---|
| 运行时 | Cloudflare Workers（ES Module 语法，`export default { fetch }`） |
| 存储 | Cloudflare Workers KV，绑定名 `BOOKMARKS_KV` |
| 前端 | 原生 HTML + Tailwind CSS（CDN）+ Font Awesome 4.7（CDN） |
| 密码 | Worker 环境变量 `BOOKMARK_PASSWORD`，未配置时回落为 `default123` |

## 文件结构

```
Homepage/
├── worker_home.js      # 全部代码：4 个 API + 内嵌 HTML 页面
├── readme_home.md      # 本文档
└── PersonalHome/       # 配套 Android 客户端（WebView 套壳，可选）
```

## 部署

### 1. 建 KV 命名空间

```bash
npx wrangler kv namespace create BOOKMARKS_KV
```

记下输出的 `id`，填进 `wrangler.toml`。

### 2. wrangler.toml

```toml
name = "homepage"
main = "worker_home.js"
compatibility_date = "2026-01-15"

[[kv_namespaces]]
binding = "BOOKMARKS_KV"
id = "<YOUR_KV_NAMESPACE_ID>"

[vars]
BOOKMARK_PASSWORD = "<YOUR_PASSWORD>"
```

### 3. 部署

```bash
npx wrangler deploy
```

### 本地调试

```bash
npx wrangler dev
```

用 `--remote` 才会连真实 KV，本地默认是模拟的 KV，测试数据不会进线上。

### 修改密码

`[vars]` 里的密码是明文可见的，想隐藏就改成 Secret：

```bash
npx wrangler secret put BOOKMARK_PASSWORD
```

注意 Secret 和 `[vars]` 同名会冲突，设 Secret 前先从 `wrangler.toml` 里删掉那一行。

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

分类不写在书签对象里，由所在的 KV 键决定；读接口返回时会补上 `category` 字段。

### 旧数据迁移

代码里保留了从单键 `bookmarks`（旧的扁平结构）迁移到分类结构的逻辑：读取分类列表为空时，会检查 `bookmarks` 键并自动拆分写入 `bookmarks:{分类}`。全新部署可以忽略，这段不会触发。

### 前端缓存键

| 键 | 说明 |
|---|---|
| `bookmarks_all` / `bookmarks_all_timestamp` | 全量书签缓存及时间戳 |
| `bookmarks_{分类}` / `..._timestamp` | 单分类缓存及时间戳 |
| `bookmarks_categories` | 分类列表的本地备份，接口挂了用来兜底 |
| `theme` | `light` / `dark` |

任何写操作成功后都会清掉全部相关缓存再重新拉取，所以正常情况下改完立刻能看到新数据。

## API

四个接口全部返回 JSON，且都带 `Access-Control-Allow-Origin: *`。

### `GET /api/get-categories`

返回分类数组。

```json
["工具类", "编程类", "影音类"]
```

### `GET /api/get-bookmarks?category=`

`category` 省略或传 `all` 时，按分类列表逐个读 KV 再合并成一个数组；传具体分类名只返回该分类。异常一律返回空数组，不会抛 500。

```json
[{ "name": "GitHub", "url": "https://github.com", "category": "编程类" }]
```

### `POST /api/save-bookmark`

```json
{
  "name": "GitHub",
  "url": "https://github.com",
  "category": "编程类",
  "password": "操作密码",
  "isEditing": false,
  "originalName": "",
  "originalUrl": ""
}
```

编辑时传 `isEditing: true` 和原始名称/URL，服务端用它定位旧记录并原地替换；新记录用 `unshift` 插到分类最前面。

成功返回 `{"success": true}`；密码错误返回 403 + `{"success": false, "msg": "密码错误"}`。

### `POST /api/delete-bookmark`

```json
{ "name": "GitHub", "url": "https://github.com", "category": "编程类", "password": "操作密码" }
```

按 `name` + `url` 精确匹配删除。分类被删空时，顺带从 `bookmarks:categories` 里移除这个分类。

## 前端交互

- **主题**：优先读 `localStorage.theme`，没有则用 `prefers-color-scheme`。深色是紫色玻璃态 + 呼吸灯动画 + 星空背景，浅色是白底卡片 + 淡紫渐变底。
- **添加 / 编辑**：`#modal` 模态框，点遮罩空白或右上角 ✕ 关闭。编辑时通过 `data-*` 属性把原值带进表单，改分类会先删旧分类里的记录再写入新分类。
- **删除**：独立的 `#deleteModal`，必须输入密码。
- **卡片**：首字生成图标，整卡点击 `window.open` 新标签打开，右下角显示所属分类。编辑/删除按钮用 `e.stopPropagation()` 避免误触跳转。
- **事件绑定**：书签列表用事件委托绑一次，重新渲染不需要重复绑定。

## 已知问题

- **书签名称和 URL 未做转义**：`renderBookmarks` 直接拼 HTML，带密码的人写入 `<img onerror=...>` 这类内容会形成存储型 XSS。单人自用问题不大，公开部署前应该加转义。
- **URL 用 `break-all` 硬换行**：长链接会把卡片撑高、折成两三行。想改成单行省略可用 `white-space:nowrap; overflow:hidden; text-overflow:ellipsis` 配 `title` 属性显示全文。
- **密码是明文比对**，无失败次数限制、无速率限制，暴力破解只能靠 Cloudflare 自身防护。公开站点建议加 Cloudflare Access。
- **卡片背景色写成了单一固定值**：`cardColorPool` 只剩一个颜色，原随机配色已废弃，属于残留代码。

## 相关

`PersonalHome/` 是配套的 Android 客户端，用 WebView 加载这个 Worker 的地址，支持进度条、错误页、离线缓存和外部链接跳转。要换站点地址改 `MainActivity.java` 里的 `BASE_URL` 常量即可，详见该目录下的 README。