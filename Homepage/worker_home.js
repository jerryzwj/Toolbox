// Cloudflare Workers + KV 导航页｜取消书签操作密码，保留页面访问密码
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // ===================== 全局配置 =====================
    const PAGE_ACCESS_PASSWORD = env.BOOKMARK_PASSWORD || '123'; // 页面访问密码（环境变量）
    const AUTH_COOKIE_NAME = "bookmark_page_auth";
    const AUTH_TTL_SEC = 60 * 60 * 24; // 鉴权Cookie有效期：24小时，单位秒

    // 解析Cookie
    const cookieHeader = request.headers.get("cookie") || "";
    const cookies = Object.fromEntries(cookieHeader.split("; ").map(c => {
      const [k, v] = c.split("=");
      return [k, v];
    }));
    const isPageAuthOk = cookies[AUTH_COOKIE_NAME] === "valid";

    // ---------------- 登录提交接口：验证页面访问密码 ----------------
    if (path === "/auth-login" && request.method === "POST") {
      try {
        const body = await request.json();
        const inputPwd = body.password ?? "";
        if (inputPwd === PAGE_ACCESS_PASSWORD) {
          return new Response(JSON.stringify({ success: true }), {
            headers: {
              "Content-Type": "application/json",
              "Set-Cookie": `${AUTH_COOKIE_NAME}=valid; Max-Age=${AUTH_TTL_SEC}; Path=/; HttpOnly; SameSite=Strict; Secure`
            }
          });
        } else {
          return new Response(JSON.stringify({ success: false, msg: "页面访问密码错误" }), {
            status: 401,
            headers: { "Content-Type": "application/json" }
          });
        }
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: "请求异常" }), {
          status: 400,
          headers: { "Content-Type": "application/json" }
        });
      }
    }

    // ---------------- 退出登录接口，清除鉴权Cookie ----------------
    if (path === "/logout") {
      return new Response(null, {
        status: 302,
        headers: {
          "Location": "/",
          "Set-Cookie": `${AUTH_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict; Secure`
        }
      });
    }

    // ---------------- PWA：manifest / 图标 / service worker（公开可读） ----------------
    if (path === "/manifest.json") {
      const manifest = {
        name: "我的导航",
        short_name: "我的导航",
        description: "个人常用网址导航",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#0f172a",
        theme_color: "#16a34a",
        icons: [
          { src: "/icon-192.svg", sizes: "192x192", type: "image/svg+xml", purpose: "any" },
          { src: "/icon-512.svg", sizes: "512x512", type: "image/svg+xml", purpose: "any maskable" }
        ]
      };
      return new Response(JSON.stringify(manifest), {
        headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" }
      });
    }

    if (path === "/icon-192.svg" || path === "/icon-512.svg") {
      const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="512" height="512">
  <rect width="24" height="24" rx="5.2" fill="#16a34a"/>
  <g fill="none" stroke="#ffffff" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" transform="translate(3.6 3.6) scale(0.7)">
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
  </g>
</svg>`;
      return new Response(iconSvg, {
        headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" }
      });
    }

    if (path === "/sw.js") {
      const sw = `const CACHE = 'nav-v2';
const PRECACHE = ['/manifest.json', '/icon-192.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECACHE).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.pathname.startsWith('/api/') || u.pathname === '/auth-login' || u.pathname === '/logout') return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.status === 200) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('/')))
  );
});`;
      return new Response(sw, {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" }
      });
    }

    // ===================== 未鉴权：输出密码登录页面 =====================
    if (!isPageAuthOk) {
      const loginHtml = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>访问验证</title>
<style>
*{box-sizing:border-box;margin:0;padding:0;font-family:system-ui, -apple-system}
body{background:#0f172a;color:#fff;height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}
.box{width:100%;max-width:340px;padding:2rem;border-radius:16px;background:#1e293b;border:1px solid #334155}
h2{text-align:center;margin-bottom:1.5rem;font-weight:500;color:#cbd5e1}
input{width:100%;padding:14px 16px;border:1px solid #475569;border-radius:10px;background:#0f172a;color:#fff;font-size:16px;margin-bottom:1rem;outline:none}
input:focus{border-color:#165DFF}
button{width:100%;padding:14px;border:none;border-radius:10px;background:#165DFF;color:#fff;font-size:16px;cursor:pointer}
button:hover{background:#0e42d2}
.tip{margin-top:1rem;text-align:center;color:#94a3b8;font-size:14px}
</style>
</head>
<body>
<div class="box">
<h2>🔐 网址导航访问验证</h2>
<input id="pwd" type="password" placeholder="请输入页面访问密码">
<button onclick="submitLogin()">确认验证</button>
<div class="tip">验证通过后24小时内免重新输入</div>
</div>
<script>
async function submitLogin(){
  const pwd = document.getElementById('pwd').value.trim();
  if(!pwd){alert('请输入访问密码');return}
  const res = await fetch('/auth-login',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:pwd})
  })
  const ret = await res.json();
  if(ret.success){
    location.reload();
  }else{
    alert(ret.msg || '密码错误，请重试');
  }
}
document.getElementById('pwd').onkeydown=e=>{if(e.key==='Enter')submitLogin()}
</script>
</body>
</html>
`;
      return new Response(loginHtml, { headers: { "Content-Type": "text/html;charset=utf-8" } });
    }

    // ===================== 下面鉴权通过后，执行业务逻辑 =====================
    // ===================== 旧数据迁移函数 =====================
    // 网页标题里的 HTML 实体还原（&amp; &#39; 之类）
    function decodeHtmlEntities(s) {
      const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', mdash: '—', ndash: '–', hellip: '…' };
      return String(s || '')
        .replace(/&#x([0-9a-fA-F]+);/g, (m, h) => String.fromCodePoint(parseInt(h, 16)))
        .replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(parseInt(d, 10)))
        .replace(/&([a-zA-Z]+);/g, (m, name) => (named[name] != null ? named[name] : m));
    }

    async function migrateOldDataToCategories(env, oldBookmarks) {
      const catMap = {};
      oldBookmarks.forEach(item => {
        const cat = item.category || '未分类';
        if (!catMap[cat]) catMap[cat] = [];
        catMap[cat].push({ name: item.name, url: item.url });
      });
      const categories = Object.keys(catMap);
      await env.BOOKMARKS_KV.put('bookmarks:categories', JSON.stringify(categories));
      for (const cat of categories) {
        await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(catMap[cat]));
      }
    }

    // 1. 获取分类列表
    if (path === '/api/get-categories' && request.method === 'GET') {
      try {
        const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
        const categories = categoriesStr ? JSON.parse(categoriesStr) : [];
        return new Response(JSON.stringify(categories), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify([]), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 2. 获取书签
    if (path === '/api/get-bookmarks' && request.method === 'GET') {
      const category = url.searchParams.get('category') || '';
      try {
        if (category && category !== 'all') {
          const bookmarksStr = await env.BOOKMARKS_KV.get(`bookmarks:${category}`);
          const bookmarks = bookmarksStr ? JSON.parse(bookmarksStr) : [];
          return new Response(JSON.stringify(bookmarks), {
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }

        const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
        let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
        
        if (categories.length === 0) {
          const oldBookmarksStr = await env.BOOKMARKS_KV.get('bookmarks');
          if (oldBookmarksStr) {
            await migrateOldDataToCategories(env, JSON.parse(oldBookmarksStr));
            const newCategoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
            categories = newCategoriesStr ? JSON.parse(newCategoriesStr) : [];
          }
        }

        const bookmarkPromises = categories.map(cat => 
          env.BOOKMARKS_KV.get(`bookmarks:${cat}`).then(str => str ? JSON.parse(str) : [])
        );
        const categoryBookmarks = await Promise.all(bookmarkPromises);
        
        const allBookmarks = [];
        categories.forEach((cat, index) => {
          allBookmarks.push(...categoryBookmarks[index].map(item => ({ ...item, category: cat })));
        });

        return new Response(JSON.stringify(allBookmarks), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify([]), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 3. 保存书签（已移除操作密码校验）
    if (path === '/api/save-bookmark' && request.method === 'POST') {
      try {
        const data = await request.json();
        const { name, url, category, isEditing, originalName, originalUrl } = data;
        const cat = category || '未分类';

        const bookmarksStr = await env.BOOKMARKS_KV.get(`bookmarks:${cat}`);
        const bookmarks = bookmarksStr ? JSON.parse(bookmarksStr) : [];

        let existIndex = -1;
        if (isEditing && originalName && originalUrl) {
          existIndex = bookmarks.findIndex(item => item.name === originalName && item.url === originalUrl);
        } else {
          existIndex = bookmarks.findIndex(item => item.name === name);
        }
        
        if (existIndex > -1) {
          bookmarks[existIndex] = { name, url };
        } else {
          bookmarks.unshift({ name, url });
        }

        await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(bookmarks));

        const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
        let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
        if (!categories.includes(cat)) {
          categories.push(cat);
          categories = [...new Set(categories)].sort();
          await env.BOOKMARKS_KV.put('bookmarks:categories', JSON.stringify(categories));
        }

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: err.message }), { 
          status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 4. 删除书签（已移除操作密码校验）
    if (path === '/api/delete-bookmark' && request.method === 'POST') {
      try {
        const data = await request.json();
        const { name, url, category } = data;
        const cat = category || '未分类';

        const bookmarksStr = await env.BOOKMARKS_KV.get(`bookmarks:${cat}`);
        const bookmarks = bookmarksStr ? JSON.parse(bookmarksStr) : [];

        const newBookmarks = bookmarks.filter(item => !(item.name === name && item.url === url));
        if (newBookmarks.length === 0) {
          // 分类空了：直接删键，不留空数组
          await env.BOOKMARKS_KV.delete(`bookmarks:${cat}`);
          const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
          let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
          categories = categories.filter(c => c !== cat);
          await env.BOOKMARKS_KV.put('bookmarks:categories', JSON.stringify(categories));
        } else {
          await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(newBookmarks));
        }

        return new Response(JSON.stringify({ success: true }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: err.message }), { 
          status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 5. 排序：按传入的名称顺序重排某个分类
    if (path === '/api/reorder-bookmarks' && request.method === 'POST') {
      try {
        const { category, order } = await request.json();
        const cat = category || '未分类';
        if (!Array.isArray(order)) throw new Error('order 必须是名称数组');
        const bookmarksStr = await env.BOOKMARKS_KV.get(`bookmarks:${cat}`);
        const list = bookmarksStr ? JSON.parse(bookmarksStr) : [];
        const map = new Map(list.map(i => [i.name, i]));
        const next = [];
        order.forEach(n => {
          if (map.has(n)) { next.push(map.get(n)); map.delete(n); }
        });
        map.forEach(v => next.push(v));
        await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(next));
        return new Response(JSON.stringify({ success: true, count: next.length }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: err.message }), {
          status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 6. 读取网页标题（给「添加网址」自动填名称用，浏览器直连会被 CORS 拦，放服务端取）
    if (path === '/api/site-title' && request.method === 'GET') {
      const target = url.searchParams.get('url') || '';
      const jsonOut = (obj) => new Response(JSON.stringify(obj), {
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' }
      });
      try {
        const u = new URL(target);
        if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('仅支持 http/https');
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 6000);
        let res;
        try {
          res = await fetch(u.toString(), {
            signal: ctl.signal,
            redirect: 'follow',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
            }
          });
        } finally {
          clearTimeout(timer);
        }
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        let title = '';
        if (res.ok && ctype.indexOf('text/') === 0) {
          const text = (await res.text()).slice(0, 300000);
          const m = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
          if (m) title = decodeHtmlEntities(m[1]);
        }
        title = title.replace(/\s+/g, ' ').trim().slice(0, 60);
        return jsonOut({ success: !!title, title, status: res.status });
      } catch (err) {
        return jsonOut({ success: false, title: '', msg: err.message });
      }
    }

    // 7. 导出全部数据
    if (path === '/api/export' && request.method === 'GET') {
      const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
      const categories = categoriesStr ? JSON.parse(categoriesStr) : [];
      const bookmarksMap = {};
      for (const cat of categories) {
        const s = await env.BOOKMARKS_KV.get(`bookmarks:${cat}`);
        bookmarksMap[cat] = s ? JSON.parse(s) : [];
      }
      const body = JSON.stringify({ exported_at: new Date().toISOString(), categories, bookmarks: bookmarksMap }, null, 2);
      return new Response(body, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': 'attachment; filename="nav-backup.json"',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    // 7. 导入（mode=merge 合并，mode=replace 先清空再导入）
    if (path === '/api/import' && request.method === 'POST') {
      try {
        const { payload, mode } = await request.json();
        if (!payload || typeof payload !== 'object') throw new Error('payload 格式不正确');
        let categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
        let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
        if (mode === 'replace') {
          for (const old of categories) await env.BOOKMARKS_KV.delete(`bookmarks:${old}`);
          categories = [];
        }
        let added = 0, skipped = 0;
        for (const [rawCat, items] of Object.entries(payload)) {
          const cat = String(rawCat || '').trim() || '未分类';
          if (!Array.isArray(items) || items.length === 0) continue;
          const s = await env.BOOKMARKS_KV.get(`bookmarks:${cat}`);
          const list = s ? JSON.parse(s) : [];
          for (const it of items) {
            const name = it && it.name ? String(it.name).trim() : '';
            const link = it && it.url ? String(it.url).trim() : '';
            if (!link) continue;
            if (list.some(x => x.name === name) || list.some(x => x.url === link)) { skipped++; continue; }
            list.push({ name: name || link, url: link });
            added++;
          }
          if (list.length) {
            await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(list));
            if (!categories.includes(cat)) categories.push(cat);
          }
        }
        categories = [...new Set(categories)].sort();
        await env.BOOKMARKS_KV.put('bookmarks:categories', JSON.stringify(categories));
        return new Response(JSON.stringify({ success: true, added, skipped, categories }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: err.message }), {
          status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // 8. 清理空分类：删掉值为 [] 的 bookmarks:xxx 键，并重建分类列表
    if (path === '/api/cleanup-empty' && request.method === 'POST') {
      try {
        let cursor = undefined;
        const removed = [];
        const alive = [];
        do {
          const page = await env.BOOKMARKS_KV.list({ prefix: 'bookmarks:', cursor });
          for (const k of page.keys) {
            if (k.name === 'bookmarks:categories') continue;
            const cat = k.name.slice('bookmarks:'.length);
            const raw = await env.BOOKMARKS_KV.get(k.name);
            let arr = null;
            try { arr = raw ? JSON.parse(raw) : null; } catch (e) { arr = null; }
            if (!Array.isArray(arr) || arr.length === 0) {
              await env.BOOKMARKS_KV.delete(k.name);
              removed.push(cat);
            } else {
              alive.push(cat);
            }
          }
          cursor = page.list_complete ? undefined : page.cursor;
        } while (cursor);

        const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
        let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
        categories = categories.filter(c => alive.includes(c));
        alive.forEach(c => { if (!categories.includes(c)) categories.push(c); });
        categories = [...new Set(categories)].sort();
        await env.BOOKMARKS_KV.put('bookmarks:categories', JSON.stringify(categories));

        return new Response(JSON.stringify({ success: true, removed, categories }), {
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, msg: err.message }), {
          status: 400, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
        });
      }
    }

    // ===================== 前端页面：移除所有书签操作密码输入框 =====================
    const htmlContent = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#16a34a">
  <link rel="manifest" href="/manifest.json">
  <link rel="icon" href="/icon-192.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="/icon-192.svg">
  <title>我的导航</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link href="https://cdn.jsdelivr.net/npm/font-awesome@4.7.0/css/font-awesome.min.css" rel="stylesheet">
  <script>
    tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: {
            primary: '#165DFF',
            secondary: '#36CFC9',
          },
          fontFamily: {
            sans: ['PingFang SC', 'Microsoft YaHei', 'sans-serif']
          },
          translate: {
            'custom-4px': '-4px',
          },
          boxShadow: {
            'custom-hover': '0 12px 20px -8px rgba(22,93,255,0.2)',
            'custom-sm': '0 6px 12px -4px rgba(22, 93, 255, 0.15)',
          }
        }
      }
    }
  </script>
  <style type="text/tailwindcss">
    @layer utilities {
      .glass {
        backdrop-filter: blur(12px);
        border: 0;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.95);
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
      }
      .glass-dark {
        backdrop-filter: blur(12px);
        border: 0;
        border-radius: 16px;
        background: rgba(17, 24, 39, 0.95);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
        transition: all 0.3s ease;
      }
      .glass-dark:hover {
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      }
      .modal-glass {
        backdrop-filter: blur(20px);
        border: 0;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.95);
        box-shadow: 0 12px 36px rgba(15, 23, 42, 0.12);
      }
      .dark .modal-glass {
        background: rgba(17, 24, 39, 0.97);
        border: 0;
        box-shadow: 0 16px 44px rgba(0, 0, 0, 0.55);
      }
      .category-dropdown {
        max-height: 180px;
        overflow-y: auto;
        z-index: 100;
        border: 0;
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
      }
      .category-dropdown-item {
        transition: all 0.15s ease;
      }
      .category-dropdown-item:hover {
        background-color: rgba(138, 43, 226, 0.1);
        color: #8a2be2;
      }
      .dark .category-dropdown-item:hover {
        background-color: rgba(138, 43, 226, 0.2);
        color: #d8b4fe;
      }
      .card-hover {
        transition: all 0.25s ease;
      }
      .card-hover:hover {
        @apply md:translate-y-custom-4px;
        box-shadow: 0 14px 30px rgba(0, 0, 0, 0.4);
      }
      .category-tag {
        transition: all 0.2s ease;
      }
      .category-tag.active {
        background: linear-gradient(135deg, #165DFF, #8a2be2);
        color: white;
        box-shadow: 0 4px 15px rgba(138, 43, 226, 0.4);
        border: 0;
      }
      .no-tap {
        -webkit-tap-highlight-color: transparent;
      }
    }
  </style>
  <style>
    * {
      box-sizing: border-box;
    }
    body {
      touch-action: manipulation;
      background: 
        radial-gradient(circle at 20% 30%, rgba(138, 43, 226, 0.1) 0%, transparent 50%),
        radial-gradient(circle at 80% 70%, rgba(138, 43, 226, 0.1) 0%, transparent 50%),
        radial-gradient(circle at 40% 80%, rgba(138, 43, 226, 0.05) 0%, transparent 50%),
        radial-gradient(circle at 60% 20%, rgba(138, 43, 226, 0.05) 0%, transparent 50%);
    }
    ::-webkit-scrollbar {
      height: 4px;
      width: 4px;
    }
    ::-webkit-scrollbar-thumb {
      background: rgba(138, 43, 226, 0.4);
      border-radius: 2px;
      box-shadow: 0 0 10px rgba(138, 43, 226, 0.5);
    }
    .overflow-x-auto {
      scrollbar-width: thin;
      -ms-overflow-style: none;
    }
    body::before {
      content: '';
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background-image: 
        radial-gradient(2px 2px at 20px 30px, rgba(138, 43, 226, 0.3), transparent),
        radial-gradient(2px 2px at 40px 70px, rgba(138, 43, 226, 0.5), transparent),
        radial-gradient(1px 1px at 90px 40px, rgba(138, 43, 226, 0.2), transparent),
        radial-gradient(1px 1px at 130px 80px, rgba(138, 43, 226, 0.4), transparent),
        radial-gradient(2px 2px at 160px 20px, rgba(138, 43, 226, 0.6), transparent);
      background-repeat: repeat;
      background-size: 200px 200px;
      opacity: 0;
      transition: opacity 0.5s ease;
      pointer-events: none;
      z-index: -1;
    }
    .dark body::before {
      opacity: 1;
    }
    @keyframes glowPulse {
      0%, 100% {
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      }
      50% {
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      }
    }
    .glass-dark {
      animation: glowPulse 4s ease-in-out infinite;
    }
    /* 自适应卡片网格：按可用宽度自动排布列数，宽屏不留大片空白 */
    .cards-grid {
      display: grid;
      gap: 12px;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    }
    @media (min-width: 640px) {
      .cards-grid {
        gap: 14px;
        grid-template-columns: repeat(auto-fill, minmax(196px, 1fr));
      }
    }
    @media (min-width: 1280px) {
      .cards-grid {
        grid-template-columns: repeat(auto-fill, minmax(214px, 1fr));
      }
    }
    @media (min-width: 1800px) {
      .cards-grid {
        gap: 16px;
        grid-template-columns: repeat(auto-fill, minmax(228px, 1fr));
      }
    }
    /* 分类标题滚动吸顶，长列表里始终知道自己在哪一组 */
    .category-group > h2 {
      position: sticky;
      top: 62px;
      z-index: 20;
      width: fit-content;
      max-width: 100%;
      padding: 6px 12px 6px 6px;
      margin-left: -6px;
      border-radius: 10px;
      background: rgba(248, 250, 252, 0.94);
      backdrop-filter: blur(8px);
    }
    .dark .category-group > h2 {
      background: rgba(2, 6, 23, 0.94);
    }
    /* 复制成功提示 */
    .toast {
      position: fixed;
      left: 50%;
      bottom: 36px;
      transform: translate(-50%, 12px);
      opacity: 0;
      pointer-events: none;
      transition: opacity .2s ease, transform .2s ease;
      z-index: 200;
      padding: 10px 18px;
      border-radius: 999px;
      background: rgba(17, 24, 39, 0.92);
      color: #fff;
      font-size: 13px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
    }
    .toast.show {
      opacity: 1;
      transform: translate(-50%, 0);
    }
    /* 桌面端操作图标平时淡出，悬停卡片才亮起，卡片更干净 */
    .card-actions {
      opacity: 0.45;
      transition: opacity .15s ease;
    }
    .category-group .glass:hover .card-actions,
    .category-group .glass-dark:hover .card-actions {
      opacity: 1;
    }
    @media (hover: none) {
      .card-actions {
        opacity: 0.9;
      }
    }
    /* 拖拽排序状态 */
    .card-dragging {
      opacity: .4;
    }
    .card-drop-target {
      outline: 2px dashed #165DFF;
      outline-offset: 2px;
    }
    .cat-toggle .fa-chevron-down,
    .cat-toggle .fa-chevron-right {
      transition: transform .2s ease;
    }
  </style>
</head>
<body class="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50 dark:from-black dark:via-slate-950 dark:to-black text-slate-800 dark:text-white bg-fixed">
  <header class="glass dark:glass-dark sticky top-0 z-50 px-3 sm:px-5 py-2.5 mb-3 shadow-sm no-tap">
    <div class="w-full mx-auto flex items-center justify-between gap-2">
      <h1 class="min-w-0 flex items-center gap-2 font-bold text-primary">
        <i class="fa fa-link text-base sm:text-lg shrink-0"></i>
        <span class="truncate leading-tight text-[clamp(1.05rem,2.4vw,1.45rem)]">我的导航</span>
      </h1>
      <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button id="themeToggle" class="w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors no-tap" title="切换主题">
          <i class="fa fa-moon-o dark:hidden"></i>
          <i class="fa fa-sun-o hidden dark:inline"></i>
        </button>
        <button id="apiDocBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors text-sm no-tap" title="接口文档">
          <i class="fa fa-code text-sm"></i><span class="hidden sm:inline ml-1.5">API</span>
        </button>
        <button id="dataBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors text-sm no-tap" title="导入导出">
          <i class="fa fa-database text-sm"></i><span class="hidden sm:inline ml-1.5">数据</span>
        </button>
        <button id="logoutBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors text-sm no-tap" title="退出登录">
          <i class="fa fa-sign-out text-sm"></i><span class="hidden sm:inline ml-1.5">退出</span>
        </button>
        <button id="addBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-primary text-white shadow-md hover:opacity-90 transition-all text-sm no-tap" title="添加网址">
          <i class="fa fa-plus text-sm"></i><span class="hidden sm:inline ml-1.5">添加</span>
        </button>
      </div>
    </div>
  </header>

  <div class="w-full mx-auto px-3 sm:px-5 lg:px-8 mb-3">
    <div class="relative">
      <i class="fa fa-search absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none"></i>
      <input id="searchInput" type="search" inputmode="search" autocomplete="off" placeholder="搜索名称或网址"
        class="w-full pl-10 pr-10 py-2.5 rounded-full bg-white/95 dark:bg-slate-800 shadow-sm text-sm outline-none focus:ring-2 focus:ring-primary/40 text-gray-800 dark:text-white placeholder:text-gray-400 no-tap">
      <button id="clearSearch" class="hidden absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-primary no-tap" title="清空">
        <i class="fa fa-times-circle"></i>
      </button>
    </div>
  </div>

  <div class="w-full mx-auto px-3 sm:px-5 lg:px-8 mb-5 overflow-x-auto pb-2">
    <div id="categoryFilter" class="flex gap-2 whitespace-nowrap w-max">
      <button class="category-tag active px-3 py-2 rounded-full glass dark:glass-dark hover:bg-primary/10 no-tap text-sm min-w-[70px] text-center" data-category="all">
        全部
      </button>
    </div>
  </div>

  <main class="w-full mx-auto px-3 sm:px-5 lg:px-8 mb-10">
    <div id="bookmarkList" class="space-y-5">
      <div class="flex items-center justify-center h-36 text-gray-500 dark:text-gray-400">
        <i class="fa fa-spinner fa-spin mr-3 text-xl"></i> 加载常用网址中...
      </div>
    </div>
  </main>

  <div id="modal" class="fixed inset-0 bg-black/40 flex items-center justify-center hidden backdrop-blur-sm no-tap" style="z-index: 900;">
    <div class="modal-glass w-[94%] max-w-md p-5 shadow-2xl">
      <div class="flex justify-between items-center mb-4">
        <h2 id="modalTitle" class="text-lg font-bold text-primary">添加新网址</h2>
        <button id="closeBtn" class="text-gray-600 dark:text-gray-300 hover:text-primary dark:hover:text-primary text-lg transition-colors no-tap">
          <i class="fa fa-times"></i>
        </button>
      </div>
      <form id="bookmarkForm" class="space-y-4" autocomplete="off">
        <input type="hidden" id="editCategory">
        <input type="hidden" id="originalName">
        <input type="hidden" id="originalUrl">
        <input type="hidden" id="isEditing" value="false">
        <div>
          <div class="flex items-center justify-between mb-1.5">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-200">网站名称</label>
            <button type="button" id="fetchNameBtn" class="text-xs text-primary px-2 py-1 rounded-md bg-primary/10 hover:bg-primary/20 transition-colors no-tap">获取名称</button>
          </div>
          <input type="text" id="name" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="例如：百度、GitHub">
          <p id="nameHint" class="text-xs text-gray-600 dark:text-gray-300 mt-1">✨ 填了网址会自动读取网站名称，可手动修改</p>
        </div>
        <div>
          <label class="block text-sm font-medium mb-1.5 text-gray-700 dark:text-gray-200">网站地址</label>
          <input type="url" id="url" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="https://www.baidu.com">
          <p class="text-xs text-gray-600 dark:text-gray-300 mt-1">✅ 无需加载图标，页面更流畅</p>
        </div>
        <div class="relative">
          <label class="block text-sm font-medium mb-1.5 text-gray-700 dark:text-gray-200">分类（必填）</label>
          <input type="text" id="category" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="例如：工具类、影音类、编程类">
          <div id="categoryDropdown" class="category-dropdown rounded-lg bg-white dark:bg-slate-800 shadow-lg hidden">
            <div id="categoryDropdownItems" class="p-2 space-y-1"></div>
          </div>
          <p class="text-xs text-gray-600 dark:text-gray-300 mt-1">💡 可直接选择已有分类，或输入新分类</p>
        </div>
        <div id="editActions" class="hidden gap-2">
          <button type="button" id="modalPinBtn" class="flex-1 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 py-2.5 rounded-lg text-sm hover:bg-gray-200 dark:hover:bg-slate-600 transition-all no-tap">置顶</button>
          <button type="button" id="modalCopyBtn" class="flex-1 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 py-2.5 rounded-lg text-sm hover:bg-gray-200 dark:hover:bg-slate-600 transition-all no-tap">复制链接</button>
        </div>
        <button type="submit" class="w-full bg-primary text-white py-3 rounded-lg shadow-md hover:opacity-90 transition-all mt-2 text-base no-tap">保存网址</button>
      </form>
    </div>
  </div>

  <div id="deleteModal" class="fixed inset-0 bg-black/40 flex items-center justify-center hidden backdrop-blur-sm no-tap" style="z-index: 910;">
    <div class="modal-glass w-[94%] max-w-md p-5 shadow-2xl">
      <div class="flex justify-between items-center mb-4">
        <h2 class="text-lg font-bold text-primary">删除确认</h2>
        <button id="closeDeleteBtn" class="text-gray-600 dark:text-gray-300 hover:text-primary dark:hover:text-primary text-lg transition-colors no-tap">
          <i class="fa fa-times"></i>
        </button>
      </div>
      <div class="space-y-4">
        <p class="text-sm text-gray-600 dark:text-gray-300">确定要删除这条书签吗？删除后无法恢复！</p>
        <input type="hidden" id="deleteName">
        <input type="hidden" id="deleteUrl">
        <input type="hidden" id="deleteCategory">
        <button id="confirmDeleteBtn" class="w-full bg-red-500 text-white py-3 rounded-lg shadow-md hover:opacity-90 transition-all mt-2 text-base no-tap">确认删除</button>
      </div>
    </div>
  </div>

  <div id="apiDocModal" class="fixed inset-0 bg-black/40 flex items-center justify-center hidden backdrop-blur-sm no-tap" style="z-index: 920;">
    <div class="modal-glass w-[94%] max-w-2xl max-h-[80vh] overflow-y-auto p-6 shadow-2xl">
      <div class="flex justify-between items-center mb-4">
        <h2 class="text-lg font-bold text-primary flex items-center gap-2">
          <i class="fa fa-code"></i> API 接口文档
        </h2>
        <button id="closeApiDocBtn" class="text-gray-600 dark:text-gray-300 hover:text-primary dark:hover:text-primary text-lg transition-colors no-tap">
          <i class="fa fa-times"></i>
        </button>
      </div>
      <div class="space-y-6 text-sm">
        <div>
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <i class="fa fa-save"></i> 1. 保存书签
          </h3>
          <div class="bg-gray-50 dark:bg-slate-800 rounded-lg p-4">
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>接口地址:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded text-primary">/api/save-bookmark</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求方法:</strong> <span class="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-1 rounded">POST</span></p>
            <p class="text-gray-600 dark:text-gray-300 mb-3"><strong>请求头:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded">Content-Type: application/json</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求体:</strong></p>
            <pre class="bg-gray-900 text-gray-100 p-3 rounded-lg overflow-x-auto text-xs"><code>{
  "name": "网站名称",
  "url": "网站地址",
  "category": "分类名称",
  "isEditing": false,
  "originalName": "",
  "originalUrl": ""
}</code></pre>
          </div>
        </div>
        <div>
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <i class="fa fa-trash"></i> 2. 删除书签
          </h3>
          <div class="bg-gray-50 dark:bg-slate-800 rounded-lg p-4">
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>接口地址:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded text-primary">/api/delete-bookmark</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求方法:</strong> <span class="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-1 rounded">POST</span></p>
            <p class="text-gray-600 dark:text-gray-300 mb-3"><strong>请求头:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded">Content-Type: application/json</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求体:</strong></p>
            <pre class="bg-gray-900 text-gray-100 p-3 rounded-lg overflow-x-auto text-xs"><code>{
  "name": "网站名称",
  "url": "网站地址",
  "category": "分类名称"
}</code></pre>
          </div>
        </div>
        <div>
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <i class="fa fa-folder-open"></i> 3. 获取分类列表
          </h3>
          <div class="bg-gray-50 dark:bg-slate-800 rounded-lg p-4">
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>接口地址:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded text-primary">/api/get-categories</code></p>
            <p class="text-gray-600 dark:text-gray-300"><strong>请求方法:</strong> <span class="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-1 rounded">GET</span></p>
          </div>
        </div>
        <div>
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <i class="fa fa-bookmark"></i> 4. 获取书签列表
          </h3>
          <div class="bg-gray-50 dark:bg-slate-800 rounded-lg p-4">
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>接口地址:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded text-primary">/api/get-bookmarks</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求方法:</strong> <span class="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-1 rounded">GET</span></p>
            <p class="text-gray-600 dark:text-gray-300"><strong>查询参数:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded">?category=分类名称</code> (可选，不传则获取全部)</p>
          </div>
        </div>
        <div>
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <i class="fa fa-search"></i> 5. 读取网页标题
          </h3>
          <div class="bg-gray-50 dark:bg-slate-800 rounded-lg p-4">
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>接口地址:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded text-primary">/api/site-title</code></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>请求方法:</strong> <span class="bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 px-2 py-1 rounded">GET</span></p>
            <p class="text-gray-600 dark:text-gray-300 mb-2"><strong>查询参数:</strong> <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded">?url=https://example.com</code></p>
            <p class="text-gray-600 dark:text-gray-300">服务端抓取目标网页的 &lt;title&gt;，用于「添加网址」自动填名称；取不到时前端退回域名。返回 <code class="bg-white dark:bg-slate-700 px-2 py-1 rounded">{"success":true,"title":"..."}</code></p>
          </div>
        </div>
        <div class="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700/50 rounded-lg p-3">
          <p class="text-yellow-800 dark:text-yellow-300 text-xs flex items-center gap-2">
            <i class="fa fa-info-circle"></i>页面访问密码在环境变量 BOOKMARK_PASSWORD 设置；鉴权通过后即可增删改书签，无需额外操作密码。
          </p>
        </div>
      </div>
    </div>
  </div>

  <div id="dataModal" class="fixed inset-0 bg-black/40 flex items-center justify-center hidden backdrop-blur-sm no-tap" style="z-index: 930;">
    <div class="modal-glass w-[94%] max-w-md p-5 shadow-2xl">
      <div class="flex justify-between items-center mb-4">
        <h2 class="text-lg font-bold text-primary flex items-center gap-2">
          <i class="fa fa-database"></i> 数据备份
        </h2>
        <button id="closeDataBtn" class="text-gray-600 dark:text-gray-300 hover:text-primary text-lg transition-colors no-tap">
          <i class="fa fa-times"></i>
        </button>
      </div>
      <div class="space-y-5 text-sm">
        <div>
          <p class="text-gray-600 dark:text-gray-300 mb-2">把全部分类与书签导出成 JSON 文件，存一份在本地。</p>
          <button id="exportBtn" class="w-full bg-primary text-white py-2.5 rounded-lg shadow-md hover:opacity-90 transition-all no-tap">
            <i class="fa fa-download mr-1.5"></i>导出 JSON
          </button>
        </div>
        <div class="border-t border-gray-200 dark:border-slate-700 pt-4">
          <p class="text-gray-600 dark:text-gray-300 mb-2">支持导入本页导出的 JSON，或浏览器导出的书签 HTML。</p>
          <div class="flex items-center gap-4 mb-3 text-gray-700 dark:text-gray-200">
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="importMode" value="merge" checked> 合并（跳过重复）
            </label>
            <label class="flex items-center gap-1.5 cursor-pointer">
              <input type="radio" name="importMode" value="replace"> 覆盖（先清空）
            </label>
          </div>
          <input id="importFile" type="file" accept=".json,.html,.htm" class="hidden">
          <button id="importBtn" class="w-full bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 py-2.5 rounded-lg hover:bg-gray-200 dark:hover:bg-slate-600 transition-all no-tap">
            <i class="fa fa-upload mr-1.5"></i>选择文件导入
          </button>
          <p id="importTip" class="text-xs text-gray-500 dark:text-gray-400 mt-2"></p>
        </div>
        <div class="border-t border-gray-200 dark:border-slate-700 pt-4">
          <p class="text-gray-600 dark:text-gray-300 mb-2">清掉分类被删空后残留的 KV 空键。</p>
          <button id="cleanupBtn" class="w-full bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-gray-200 py-2.5 rounded-lg hover:bg-gray-200 dark:hover:bg-slate-600 transition-all no-tap">
            <i class="fa fa-broom mr-1.5"></i>清理空分类
          </button>
          <p id="cleanupTip" class="text-xs text-gray-500 dark:text-gray-400 mt-2"></p>
        </div>
      </div>
    </div>
  </div>

  <script>
    let bookmarks = [];
    let allCategories = [];
    let filteredCategory = 'all';
    let keyword = '';
    const cardColorPool = [
      'rgba(22,93,255,0.2)',
    ];
    const darkCardColorPool = [
      'rgba(138,43,226,0.2)',
    ];
    let bookmarkList, categoryFilter, addBtn, closeBtn, modal, modalTitle, bookmarkForm;
    let nameInput, urlInput, categoryInput, editCategoryInput, isEditingInput;
    let nameHint;
    let nameAuto = true;
    let titleTimer = null;
    let titleSeq = 0;
    let categoryDropdown, categoryDropdownItems;
    let themeToggle, logoutBtn;
    let deleteModal, closeDeleteBtn, deleteNameInput;
    let deleteUrlInput, deleteCategoryInput, confirmDeleteBtn;
    
    function initTheme() {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme) {
        document.documentElement.classList.toggle('dark', savedTheme === 'dark');
      } else {
        document.documentElement.classList.toggle('dark', prefersDark);
      }
    }
    
    function toggleTheme() {
      document.documentElement.classList.toggle('dark');
      const isDark = document.documentElement.classList.contains('dark');
      localStorage.setItem('theme', isDark ? 'dark' : 'light');
      renderView();
    }

    function doLogout(){
      location.href="/logout";
    }

    // HTML 转义，避免书签名/地址里的尖括号被当成标签
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[c]));
    }

    let toastTimer = null;
    function showToast(msg) {
      const el = document.getElementById('toast');
      if (!el) return;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
    }

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(() => showToast('已复制：' + text)).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    }

    function fallbackCopy(text) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast('已复制：' + text); }
      catch (e) { showToast('复制失败，请长按链接'); }
      document.body.removeChild(ta);
    }

    // 统一的过滤：分类 + 关键词
    function renderView() {
      let list = bookmarks.slice();
      if (filteredCategory !== 'all') {
        list = list.filter(i => (i.category || '未分类') === filteredCategory);
      }
      const k = keyword.trim().toLowerCase();
      if (k) {
        list = list.filter(i => ((i.name || '') + ' ' + (i.url || '')).toLowerCase().includes(k));
      }
      renderBookmarks(list);
    }

    // 分类折叠状态（记在本地）
    function getCollapsed() {
      try { return JSON.parse(localStorage.getItem('nav_collapsed') || '{}'); } catch (e) { return {}; }
    }
    function setCollapsed(map) {
      try { localStorage.setItem('nav_collapsed', JSON.stringify(map)); } catch (e) {}
    }

    // 提交新的分类内顺序
    async function saveOrder(category, names) {
      try {
        const res = await fetch('/api/reorder-bookmarks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category, order: names })
        });
        const ret = await res.json();
        if (!ret.success) { alert(ret.msg || '保存排序失败'); return false; }
        const list = bookmarks.filter(i => (i.category || '未分类') === category);
        const sorted = names.map(n => list.find(i => i.name === n)).filter(Boolean);
        list.forEach(i => { if (!names.includes(i.name)) sorted.push(i); });
        // 就地替换该分类的元素，保持分类在全局数组中的位置不变
        const queue = sorted.slice();
        bookmarks = bookmarks.map(item => {
          if ((item.category || '未分类') !== category) return item;
          return queue.shift() || item;
        });
        // 同步本地缓存，避免刷新后被 5 分钟的旧缓存覆盖
        try {
          localStorage.setItem('bookmarks_all', JSON.stringify(bookmarks));
          localStorage.setItem('bookmarks_all_timestamp', String(Date.now()));
          localStorage.removeItem('bookmarks_' + category);
          localStorage.removeItem('bookmarks_' + category + '_timestamp');
        } catch (e) {}
        return true;
      } catch (err) {
        alert('保存排序失败：' + err.message);
        return false;
      }
    }

    async function pinToTop(name, category) {
      const list = bookmarks
        .filter(i => (i.category || '未分类') === category)
        .map(i => i.name);
      const next = [name].concat(list.filter(n => n !== name));
      const ok = await saveOrder(category, next);
      if (ok) { renderView(); showToast('已置顶'); }
    }

    function getRandomCardBg() {
      const isDark = document.documentElement.classList.contains('dark');
      return isDark ? darkCardColorPool[0] : cardColorPool[0];
    }

    async function getCategories() {
      try {
        const res = await fetch('/api/get-categories');
        allCategories = await res.json();
        return allCategories;
      } catch (err) {
        const backup = localStorage.getItem('bookmarks_categories');
        allCategories = backup ? JSON.parse(backup) : [];
        return allCategories;
      }
    }

    async function getBookmarks(category = 'all') {
      const CACHE_DURATION = 300000;
      const cacheKey = 'bookmarks_' + category;
      const cacheTimestampKey = 'bookmarks_' + category + '_timestamp';
      const cachedData = localStorage.getItem(cacheKey);
      const cacheTimestamp = localStorage.getItem(cacheTimestampKey);
      const now = Date.now();
      if (cachedData && cacheTimestamp && (now - parseInt(cacheTimestamp)) < CACHE_DURATION) {
        const data = JSON.parse(cachedData);
        if (category === 'all') {
          bookmarks = data;
        }
        return data;
      }
      try {
        const url = category === 'all' 
          ? '/api/get-bookmarks' 
          : '/api/get-bookmarks?category=' + encodeURIComponent(category);
        const res = await fetch(url);
        const data = await res.json();
        localStorage.setItem(cacheKey, JSON.stringify(data));
        localStorage.setItem(cacheTimestampKey, now.toString());
        if (category === 'all') {
          bookmarks = data;
          localStorage.setItem('bookmarks_all', JSON.stringify(data));
          localStorage.setItem('bookmarks_all_timestamp', now.toString());
        }
        return data;
      } catch (err) {
        if (cachedData) {
          const data = JSON.parse(cachedData);
          if (category === 'all') bookmarks = data;
          return data;
        }
        const backup = localStorage.getItem('bookmarks_all');
        bookmarks = backup ? JSON.parse(backup) : [];
        return category === 'all' ? bookmarks : bookmarks.filter(item => item.category === category);
      }
    }

    async function saveBookmark(data) {
      try {
        const res = await fetch('/api/save-bookmark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data)
        });
        const result = await res.json();
        if (!result.success) {
          alert(result.msg);
          return false;
        }
        localStorage.removeItem('bookmarks_all');
        localStorage.removeItem('bookmarks_all_timestamp');
        const categories = await getCategories();
        categories.forEach(cat => {
          localStorage.removeItem('bookmarks_' + cat);
          localStorage.removeItem('bookmarks_' + cat + '_timestamp');
        });
        await refreshBookmarks();
        return true;
      } catch (err) {
        alert('操作失败：' + err.message);
        return false;
      }
    }

    async function deleteBookmark(name, url, category) {
      try {
        const res = await fetch('/api/delete-bookmark', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, url, category })
        });
        const result = await res.json();
        if (!result.success) {
          alert(result.msg);
          return false;
        }
        localStorage.removeItem('bookmarks_all');
        localStorage.removeItem('bookmarks_all_timestamp');
        const categories = await getCategories();
        categories.forEach(cat => {
          localStorage.removeItem('bookmarks_' + cat);
          localStorage.removeItem('bookmarks_' + cat + '_timestamp');
        });
        await refreshBookmarks();
        return true;
      } catch (err) {
        alert('操作失败：' + err.message);
        return false;
      }
    }

    async function refreshBookmarks() {
      await getCategories();
      await getBookmarks('all');
      renderCategoryFilter();
      renderView();
    }

    function renderCategoryDropdown() {
      const inputVal = categoryInput.value.trim().toLowerCase();
      const matchedCategories = allCategories.filter(cat => 
        cat.toLowerCase().includes(inputVal)
      );
      if (matchedCategories.length === 0) {
        categoryDropdown.classList.add('hidden');
        return;
      }
      categoryDropdownItems.innerHTML = '';
      matchedCategories.forEach(cat => {
        const item = document.createElement('div');
        item.className = 'category-dropdown-item px-3 py-2 rounded-md cursor-pointer text-gray-800 dark:text-gray-200 no-tap';
        item.textContent = cat;
        item.addEventListener('mousedown', (ev) => ev.preventDefault());
        item.addEventListener('click', () => {
          categoryInput.value = cat;
          categoryDropdown.classList.add('hidden');
        });
        categoryDropdownItems.appendChild(item);
      });
      // 固定在输入框正下方，避免被弹窗内容层级/滚动影响而盖住表单
      const rect = categoryInput.getBoundingClientRect();
      const below = window.innerHeight - rect.bottom - 16;
      categoryDropdown.style.position = 'fixed';
      categoryDropdown.style.left = rect.left + 'px';
      categoryDropdown.style.top = (rect.bottom + 4) + 'px';
      categoryDropdown.style.width = rect.width + 'px';
      categoryDropdown.style.maxHeight = Math.max(120, Math.min(200, below)) + 'px';
      categoryDropdown.style.overflowY = 'auto';
      categoryDropdown.style.zIndex = '1000';
      categoryDropdown.classList.remove('hidden');
    }

    function renderCategoryFilter() {
      const allBtn = categoryFilter.querySelector('[data-category="all"]');
      categoryFilter.innerHTML = '';
      categoryFilter.appendChild(allBtn);
      allCategories.forEach(cat => {
        const btn = document.createElement('button');
        btn.className = 'category-tag px-3 py-2 rounded-full glass dark:glass-dark hover:bg-primary/10 no-tap text-sm min-w-[70px] text-center';
        btn.dataset.category = cat;
        btn.textContent = cat;
        btn.addEventListener('click', async () => {
          document.querySelectorAll('.category-tag').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          filteredCategory = cat;
          renderView();
        });
        categoryFilter.appendChild(btn);
      });
      allBtn.addEventListener('click', async () => {
        document.querySelectorAll('.category-tag').forEach(b => b.classList.remove('active'));
        allBtn.classList.add('active');
        filteredCategory = 'all';
        renderView();
      });
    }

    function renderBookmarks(customBookmarks = null) {
      const renderData = customBookmarks || bookmarks;
      if (renderData.length === 0) {
        const msg = keyword.trim()
          ? '没有找到包含「' + esc(keyword.trim()) + '」的网址'
          : (filteredCategory === 'all' ? '暂无收藏的网址' : '「' + esc(filteredCategory) + '」分类下暂无网址');
        bookmarkList.innerHTML = \`
          <div class="glass dark:glass-dark p-6 text-center">
            <i class="fa fa-star-o text-4xl text-primary mb-3 opacity-80"></i>
            <p class="text-base text-gray-600 dark:text-gray-300">\${msg}</p>
            <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">点击右上角「添加」，开始收藏你的常用网站吧 ✨</p>
          </div>
        \`;
        return;
      }
      const groupedBookmarks = {};
      if (filteredCategory === 'all') {
        renderData.forEach(item => {
          const cat = item.category || '未分类';
          if (!groupedBookmarks[cat]) groupedBookmarks[cat] = [];
          groupedBookmarks[cat].push(item);
        });
      } else {
        groupedBookmarks[filteredCategory] = renderData;
      }
      let html = '';
      const collapsedMap = getCollapsed();
      const searching = keyword.trim().length > 0;
      Object.keys(groupedBookmarks).forEach(cat => {
        const items = groupedBookmarks[cat];
        const collapsed = !searching && !!collapsedMap[cat];
        html += \`
          <div class="category-group">
            <h2 class="cat-toggle cursor-pointer text-lg font-bold mb-3 flex items-center gap-2" data-cat="\${esc(cat)}">
              <i class="fa fa-folder text-primary"></i> \${esc(cat)}（\${items.length}个）
              <i class="fa \${collapsed ? 'fa-chevron-right' : 'fa-chevron-down'} ml-auto text-xs opacity-70"></i>
            </h2>
            <div class="cards-grid \${collapsed ? 'hidden' : ''}" data-cat="\${esc(cat)}">
        \`;
        items.forEach(item => {
          const cardBg = getRandomCardBg();
          const name = item.name || '';
          const link = item.url || '';
          const catName = item.category || '未分类';
          const firstChar = esc(name.charAt(0).toUpperCase());
          html += '<div class="glass dark:glass-dark p-3 card-hover flex flex-col h-full relative group cursor-pointer overflow-hidden" draggable="true" style="background: ' + cardBg + '" data-url="' + esc(link) + '" data-name="' + esc(name) + '" data-cat="' + esc(catName) + '">';
          html += '<div class="flex flex-col h-full relative z-10">';
          html += '<div class="flex items-center justify-between mb-2 gap-1">';
          html += '<div class="flex items-center gap-2 flex-1 min-w-0">';
          html += '<div class="w-6 h-6 rounded-md overflow-hidden bg-primary/20 dark:bg-primary/30 flex items-center justify-center flex-shrink-0 text-primary dark:text-white font-bold text-xs">';
          html += firstChar;
          html += '</div>';
          html += '<h3 class="font-bold text-xs sm:text-sm truncate" title="' + esc(name) + '">' + esc(name) + '</h3>';
          html += '</div>';
          html += '<div class="card-actions flex items-center gap-0.5 shrink-0">';
          html += '<button class="edit-btn text-secondary hover:text-primary p-1 rounded no-tap relative z-20" title="编辑" data-name="' + esc(name) + '" data-url="' + esc(link) + '" data-category="' + esc(catName) + '"><i class="fa fa-pencil text-xs"></i></button>';
          html += '<button class="delete-btn text-red-400 hover:text-red-600 dark:text-red-500 dark:hover:text-red-300 p-1 rounded no-tap relative z-20" title="删除" data-name="' + esc(name) + '" data-url="' + esc(link) + '" data-category="' + esc(catName) + '"><i class="fa fa-trash text-xs"></i></button>';
          html += '</div>';
          html += '</div>';
          html += '<div class="text-[10px] sm:text-xs text-gray-600 dark:text-gray-300 truncate mb-1.5" title="' + esc(link) + '">' + esc(link) + '</div>';
          html += '</div>';
          html += '</div>';
        });
        html += '</div></div>';
      });
      bookmarkList.innerHTML = html;
    }

    // 从网址推断一个可读名称（拿不到网页标题时的兜底，用户仍可手动改）
    // 注意：这段在 Worker 模板字符串里，正则不能带反斜杠，统一用字符串方法
    const MULTI_SUFFIX = ['com.cn','net.cn','org.cn','gov.cn','edu.cn','co.uk','co.jp','com.hk','com.tw','com.au','co.kr','com.sg','com.br','org.uk','ac.cn'];
    const PROTO_CHARS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+.-';
    function hasScheme(v) {
      const i = v.indexOf('://');
      if (i <= 0 || i > 10) return false;
      const proto = v.slice(0, i);
      for (let k = 0; k < proto.length; k++) if (PROTO_CHARS.indexOf(proto.charAt(k)) < 0) return false;
      return true;
    }
    function isIpv4(host) {
      const p = host.split('.');
      if (p.length !== 4) return false;
      return p.every(x => x.length > 0 && x.length < 4 && String(parseInt(x, 10)) === x && parseInt(x, 10) <= 255);
    }
    function deriveName(raw) {
      let s = (raw || '').trim();
      if (!s) return '';
      if (!hasScheme(s)) s = 'https://' + s;
      let u;
      try { u = new URL(s); } catch (e) { return ''; }
      let host = (u.hostname || '').toLowerCase();
      if (host.indexOf('www.') === 0) host = host.slice(4);
      if (!host) return '';
      if (isIpv4(host)) return host;
      const segs = u.pathname.split('/').filter(Boolean);
      // 代码托管站用 用户名/仓库名 更直观
      if (['github.com','gitee.com','gitlab.com','bitbucket.org'].indexOf(host) > -1 && segs.length >= 2) {
        return segs[0] + '/' + segs[1];
      }
      const parts = host.split('.');
      if (parts.length > 2) {
        const tail2 = parts.slice(-2).join('.');
        if (MULTI_SUFFIX.indexOf(tail2) > -1 && parts.length > 3) return parts.slice(0, -3).join('.');
        return parts.slice(0, -2).join('.') || host;
      }
      return parts[0] || host;
    }

    function syncNameFromUrl() {
      if (!nameAuto) return;
      const guess = deriveName(urlInput.value);
      if (guess) nameInput.value = guess;
    }

    // 真正去访问网站读 <title>，失败就退回域名
    function readSiteTitle(raw) {
      let abs = (raw || '').trim();
      if (!abs) return Promise.resolve('');
      if (!hasScheme(abs)) abs = 'https://' + abs;
      return fetch('/api/site-title?url=' + encodeURIComponent(abs))
        .then(r => r.json())
        .then(ret => (ret && ret.success && ret.title ? ret.title : ''))
        .catch(() => '');
    }

    function addBookmark() {
      modalTitle.textContent = '添加新网址';
      bookmarkForm.reset();
      nameAuto = true;
      if (nameHint) nameHint.textContent = '✨ 填了网址会自动读取网站名称，可手动修改';
      titleSeq++;
      editCategoryInput.value = '';
      document.getElementById('originalName').value = '';
      document.getElementById('originalUrl').value = '';
      isEditingInput.value = 'false';
      document.getElementById('editActions').classList.add('hidden');
      document.getElementById('editActions').classList.remove('flex');
      modal.classList.remove('hidden');
      nameInput.focus();
    }

    function editBookmark(name, url, category) {
      modalTitle.textContent = '编辑网址';
      nameAuto = false;
      nameInput.value = name;
      urlInput.value = url;
      categoryInput.value = category;
      editCategoryInput.value = category;
      document.getElementById('originalName').value = name;
      document.getElementById('originalUrl').value = url;
      isEditingInput.value = 'true';
      if (nameHint) nameHint.textContent = '可点「获取名称」重新读取，或直接手改';
      const ea = document.getElementById('editActions');
      ea.classList.remove('hidden');
      ea.classList.add('flex');
      modal.classList.remove('hidden');
      nameInput.focus();
    }

    function showDeleteModal(name, url, category) {
      deleteNameInput.value = name;
      deleteUrlInput.value = url;
      deleteCategoryInput.value = category;
      deleteModal.classList.remove('hidden');
    }

    // 导入解析：本页导出的 JSON 结构
    function parseJsonImport(text) {
      const data = JSON.parse(text);
      if (data && data.bookmarks && typeof data.bookmarks === 'object') return data.bookmarks;
      if (Array.isArray(data)) {
        const out = {};
        data.forEach(it => {
          if (!it || !it.url) return;
          const cat = it.category || '未分类';
          (out[cat] = out[cat] || []).push({ name: it.name || deriveName(it.url) || it.url, url: it.url });
        });
        return out;
      }
      if (data && typeof data === 'object' && Object.values(data).every(v => Array.isArray(v))) return data;
      throw new Error('无法识别的 JSON 结构');
    }

    // 导入解析：浏览器导出的书签 HTML（Netscape 格式）
    function parseBookmarkHtml(text) {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const out = {};
      const add = (cat, el) => {
        const link = el.getAttribute('href') || '';
        if (!link) return;
        const c = (cat || '未分类').trim() || '未分类';
        (out[c] = out[c] || []).push({ name: (el.textContent || link).trim(), url: link });
      };
      const walk = (dl, cat) => {
        if (!dl) return;
        Array.from(dl.children).forEach(node => {
          if (node.tagName === 'DL') { walk(node, cat); return; }
          if (node.tagName !== 'DT') return;
          const h3 = node.querySelector(':scope > H3');
          const a = node.querySelector(':scope > A');
          if (h3) {
            const sub = node.querySelector(':scope > DL') || node.querySelector('DL');
            walk(sub || node, (h3.textContent || '').trim() || cat);
          } else if (a) {
            add(cat, a);
          }
        });
      };
      walk(doc.querySelector('dl'), '未分类');
      if (Object.keys(out).length === 0) {
        let cur = '未分类';
        doc.querySelectorAll('h3, a').forEach(n => {
          if (n.tagName === 'H3') cur = (n.textContent || '').trim() || cur;
          else add(cur, n);
        });
      }
      return out;
    }

    async function initPage() {
      bookmarkList = document.getElementById('bookmarkList');
      categoryFilter = document.getElementById('categoryFilter');
      addBtn = document.getElementById('addBtn');
      closeBtn = document.getElementById('closeBtn');
      modal = document.getElementById('modal');
      modalTitle = document.getElementById('modalTitle');
      bookmarkForm = document.getElementById('bookmarkForm');
      nameInput = document.getElementById('name');
      nameHint = document.getElementById('nameHint');
      urlInput = document.getElementById('url');
      categoryInput = document.getElementById('category');
      editCategoryInput = document.getElementById('editCategory');
      isEditingInput = document.getElementById('isEditing');
      categoryDropdown = document.getElementById('categoryDropdown');
      categoryDropdownItems = document.getElementById('categoryDropdownItems');
      // 挪到 body 下：弹窗的 backdrop-blur 会成为 fixed 定位的包含块，不挪出去会算错位置
      document.body.appendChild(categoryDropdown);
      themeToggle = document.getElementById('themeToggle');
      logoutBtn = document.getElementById('logoutBtn');
      
      deleteModal = document.getElementById('deleteModal');
      closeDeleteBtn = document.getElementById('closeDeleteBtn');
      deleteNameInput = document.getElementById('deleteName');
      deleteUrlInput = document.getElementById('deleteUrl');
      deleteCategoryInput = document.getElementById('deleteCategory');
      confirmDeleteBtn = document.getElementById('confirmDeleteBtn');

      // 网址输入后自动补名称；手动改过名称就不再覆盖
      const lookupTitle = async () => {
        if (!nameAuto) return;
        const raw = urlInput.value.trim();
        if (!raw) return;
        const seq = ++titleSeq;
        nameHint.textContent = '正在读取网站名称…';
        const title = await readSiteTitle(raw);
        if (seq !== titleSeq || !nameAuto) return;
        if (title) {
          nameInput.value = title;
          nameHint.textContent = '已读取网站名称，可手动修改';
        } else {
          nameHint.textContent = '没读到网站标题，已按域名生成，可手动修改';
        }
      };
      const scheduleLookup = () => {
        clearTimeout(titleTimer);
        const raw = urlInput.value.trim();
        if (!raw) { nameHint.textContent = '✨ 填了网址会自动读取网站名称，可手动修改'; return; }
        titleTimer = setTimeout(lookupTitle, 700);
      };
      urlInput.addEventListener('input', () => { syncNameFromUrl(); scheduleLookup(); });
      urlInput.addEventListener('paste', () => setTimeout(() => { syncNameFromUrl(); scheduleLookup(); }, 0));
      urlInput.addEventListener('blur', () => {
        const v = urlInput.value.trim();
        if (v && !hasScheme(v)) {
          urlInput.value = 'https://' + v;
          syncNameFromUrl();
        }
        clearTimeout(titleTimer);
        lookupTitle();
      });
      nameInput.addEventListener('input', () => {
        if (nameInput.value.trim()) {
          nameAuto = false;
          nameHint.textContent = '已手动修改名称';
        } else {
          // 清空后重新回到自动模式，改网址时继续自动识别
          nameAuto = true;
          nameHint.textContent = '✨ 填了网址会自动读取网站名称，可手动修改';
        }
      });

      // 手动获取一次名称：读网页 <title>，读不到就用域名
      document.getElementById('fetchNameBtn').addEventListener('click', async () => {
        const raw = urlInput.value.trim();
        if (!raw) { showToast('请先填网站地址'); return; }
        const seq = ++titleSeq;
        nameHint.textContent = '正在读取网站名称…';
        const title = await readSiteTitle(raw);
        if (seq !== titleSeq) return;
        if (title) {
          nameInput.value = title;
          nameHint.textContent = '已读取网站名称，可手动修改';
        } else {
          const guess = deriveName(raw);
          if (guess) nameInput.value = guess;
          nameHint.textContent = '没读到网站标题，已按域名生成，可手动修改';
        }
      });

      // 编辑弹窗里的置顶与复制（卡片上已去掉，避免挤占名称宽度）
      document.getElementById('modalPinBtn').addEventListener('click', () => {
        const nm = nameInput.value.trim() || document.getElementById('originalName').value;
        const cat = editCategoryInput.value || categoryInput.value.trim() || '未分类';
        modal.classList.add('hidden');
        pinToTop(nm, cat);
      });
      document.getElementById('modalCopyBtn').addEventListener('click', () => {
        const u = urlInput.value.trim();
        if (u) copyText(u);
      });
      
      const apiDocBtn = document.getElementById('apiDocBtn');
      const apiDocModal = document.getElementById('apiDocModal');
      const closeApiDocBtn = document.getElementById('closeApiDocBtn');

      const searchInput = document.getElementById('searchInput');
      const clearSearch = document.getElementById('clearSearch');

      const dataBtn = document.getElementById('dataBtn');
      const dataModal = document.getElementById('dataModal');
      const closeDataBtn = document.getElementById('closeDataBtn');
      const exportBtn = document.getElementById('exportBtn');
      const importBtn = document.getElementById('importBtn');
      const importFile = document.getElementById('importFile');
      const importTip = document.getElementById('importTip');
      const cleanupBtn = document.getElementById('cleanupBtn');
      const cleanupTip = document.getElementById('cleanupTip');

      initTheme();
      themeToggle.addEventListener('click', toggleTheme);
      logoutBtn.addEventListener('click', doLogout);

      // 数据备份
      dataBtn.addEventListener('click', () => dataModal.classList.remove('hidden'));
      closeDataBtn.addEventListener('click', () => dataModal.classList.add('hidden'));
      dataModal.addEventListener('click', (e) => e.target === dataModal && dataModal.classList.add('hidden'));

      exportBtn.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/export');
          const text = await res.text();
          const d = new Date();
          const stamp = '' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
          a.download = 'nav-backup-' + stamp + '.json';
          a.click();
          URL.revokeObjectURL(a.href);
          showToast('已导出备份');
        } catch (err) {
          alert('导出失败：' + err.message);
        }
      });

      importBtn.addEventListener('click', () => importFile.click());
      importFile.addEventListener('change', async () => {
        const file = importFile.files && importFile.files[0];
        if (!file) return;
        importTip.textContent = '正在读取 ' + file.name + ' …';
        try {
          const text = await file.text();
          const payload = /\.json$/i.test(file.name) ? parseJsonImport(text) : parseBookmarkHtml(text);
          const total = Object.values(payload).reduce((n, arr) => n + arr.length, 0);
          if (!total) throw new Error('没有解析到书签');
          const modeEl = document.querySelector('input[name="importMode"]:checked');
          const mode = modeEl ? modeEl.value : 'merge';
          if (mode === 'replace' && !confirm('覆盖模式会先清空现有全部书签，确定继续？')) {
            importTip.textContent = '已取消';
            return;
          }
          importTip.textContent = '共解析 ' + total + ' 条，正在写入…';
          const res = await fetch('/api/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ payload, mode })
          });
          const ret = await res.json();
          if (!ret.success) throw new Error(ret.msg || '导入失败');
          importTip.textContent = '导入完成：新增 ' + ret.added + ' 条，跳过重复 ' + ret.skipped + ' 条';
          localStorage.removeItem('bookmarks_all');
          localStorage.removeItem('bookmarks_all_timestamp');
          await refreshBookmarks();
          renderView();
        } catch (err) {
          importTip.textContent = '导入失败：' + err.message;
        } finally {
          importFile.value = '';
        }
      });

      cleanupBtn.addEventListener('click', async () => {
        if (!confirm('将永久删除所有值为空的分类键，继续？')) return;
        cleanupTip.textContent = '清理中…';
        try {
          const res = await fetch('/api/cleanup-empty', { method: 'POST' });
          const ret = await res.json();
          if (!ret.success) throw new Error(ret.msg || '清理失败');
          cleanupTip.textContent = ret.removed.length
            ? '已清理 ' + ret.removed.length + ' 个空分类：' + ret.removed.join('、')
            : '没有发现空分类';
          localStorage.removeItem('bookmarks_all');
          localStorage.removeItem('bookmarks_all_timestamp');
          await refreshBookmarks();
          renderView();
        } catch (err) {
          cleanupTip.textContent = '清理失败：' + err.message;
        }
      });

      // 搜索：实时过滤名称与网址
      const onSearch = () => {
        keyword = searchInput.value;
        clearSearch.classList.toggle('hidden', keyword.length === 0);
        renderView();
      };
      searchInput.addEventListener('input', onSearch);
      clearSearch.addEventListener('click', () => {
        searchInput.value = '';
        keyword = '';
        clearSearch.classList.add('hidden');
        renderView();
        searchInput.focus();
      });

      categoryInput.addEventListener('input', renderCategoryDropdown);
      categoryInput.addEventListener('focus', renderCategoryDropdown);
      categoryInput.addEventListener('blur', () => setTimeout(() => categoryDropdown.classList.add('hidden'), 150));
      window.addEventListener('scroll', () => categoryDropdown.classList.add('hidden'), true);
      window.addEventListener('resize', () => categoryDropdown.classList.add('hidden'));
      document.addEventListener('click', (e) => {
        if (!categoryInput.contains(e.target) && !categoryDropdown.contains(e.target)) {
          categoryDropdown.classList.add('hidden');
        }
      });
      addBtn.addEventListener('click', addBookmark);
      closeBtn.addEventListener('click', () => modal.classList.add('hidden'));
      modal.addEventListener('click', (e) => e.target === modal && modal.classList.add('hidden'));
      closeDeleteBtn.addEventListener('click', () => deleteModal.classList.add('hidden'));
      deleteModal.addEventListener('click', (e) => e.target === deleteModal && deleteModal.classList.add('hidden'));
      apiDocBtn.addEventListener('click', () => apiDocModal.classList.remove('hidden'));
      closeApiDocBtn.addEventListener('click', () => apiDocModal.classList.add('hidden'));
      apiDocModal.addEventListener('click', (e) => e.target === apiDocModal && apiDocModal.classList.add('hidden'));

      bookmarkList.addEventListener('click', (e) => {
        const catToggle = e.target.closest('.cat-toggle');
        if (catToggle) {
          const map = getCollapsed();
          const cat = catToggle.dataset.cat;
          map[cat] = !map[cat];
          setCollapsed(map);
          renderView();
          return;
        }
        const editBtn = e.target.closest('.edit-btn');
        const deleteBtn = e.target.closest('.delete-btn');
        const card = e.target.closest('.glass, .glass-dark');
        if (editBtn) {
          e.stopPropagation();
          editBookmark(editBtn.dataset.name, editBtn.dataset.url, editBtn.dataset.category);
        } else if (deleteBtn) {
          e.stopPropagation();
          showDeleteModal(deleteBtn.dataset.name, deleteBtn.dataset.url, deleteBtn.dataset.category);
        } else if (card) {
          if (Date.now() - lastDragAt < 300) return; // 刚拖拽完不触发跳转
          const url = card.dataset.url;
          if (url) window.open(url, '_blank', 'noopener,noreferrer');
        }
      });

      // 拖拽排序（桌面端鼠标拖，手机端用置顶按钮）
      let dragEl = null;
      let dragCat = null;
      let lastDragAt = 0;
      bookmarkList.addEventListener('dragstart', (e) => {
        const card = e.target.closest('[draggable="true"]');
        if (!card) return;
        dragEl = card;
        dragCat = card.dataset.cat;
        card.classList.add('card-dragging');
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', card.dataset.name || ''); } catch (err) {}
      });
      bookmarkList.addEventListener('dragend', () => {
        dragEl = null;
        dragCat = null;
        lastDragAt = Date.now();
        bookmarkList.querySelectorAll('.card-dragging').forEach(el => el.classList.remove('card-dragging'));
        bookmarkList.querySelectorAll('.card-drop-target').forEach(el => el.classList.remove('card-drop-target'));
      });
      bookmarkList.addEventListener('dragover', (e) => {
        const card = e.target.closest('[draggable="true"]');
        if (!card || !dragEl || card.dataset.cat !== dragCat) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        bookmarkList.querySelectorAll('.card-drop-target').forEach(el => el.classList.remove('card-drop-target'));
        if (card !== dragEl) card.classList.add('card-drop-target');
      });
      bookmarkList.addEventListener('drop', async (e) => {
        const card = e.target.closest('[draggable="true"]');
        bookmarkList.querySelectorAll('.card-drop-target').forEach(el => el.classList.remove('card-drop-target'));
        if (!card || !dragEl || card === dragEl || card.dataset.cat !== dragCat) return;
        e.preventDefault();
        const grid = card.parentElement;
        if (!grid || grid !== dragEl.parentElement) return;
        const rect = card.getBoundingClientRect();
        const after = (e.clientY - rect.top) > rect.height / 2;
        grid.insertBefore(dragEl, after ? card.nextSibling : card);
        const names = Array.from(grid.querySelectorAll('[draggable="true"]')).map(el => el.dataset.name);
        const ok = await saveOrder(dragCat, names);
        if (ok) { showToast('顺序已保存'); renderView(); }
      });

      confirmDeleteBtn.addEventListener('click', async () => {
        const name = deleteNameInput.value;
        const url = deleteUrlInput.value;
        const category = deleteCategoryInput.value;
        const success = await deleteBookmark(name, url, category);
        if (success) {
          deleteModal.classList.add('hidden');
          renderCategoryFilter();
          renderView();
        }
      });

      bookmarkForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        let name = nameInput.value.trim();
        let url = urlInput.value.trim();
        if (url && !hasScheme(url)) url = 'https://' + url;
        if (!name) name = deriveName(url);
        const newCategory = categoryInput.value.trim() || '未分类';
        const oldCategory = editCategoryInput.value || newCategory;
        const isEditing = isEditingInput.value === 'true';
        const originalName = document.getElementById('originalName').value;
        const originalUrl = document.getElementById('originalUrl').value;
        let success = true;
        if (isEditing && oldCategory !== newCategory) {
          success = await deleteBookmark(originalName, originalUrl, oldCategory);
          if (!success) return;
        }
        success = await saveBookmark({ 
          name, url, category: newCategory, 
          originalName: isEditing ? originalName : '', 
          originalUrl: isEditing ? originalUrl : '', 
          isEditing 
        });
        if (success) {
          modal.classList.add('hidden');
        }
      });

      await getCategories();
      await getBookmarks('all');
      renderCategoryFilter();
      renderView();
      localStorage.setItem('bookmarks_categories', JSON.stringify(allCategories));

      // 注册 service worker，支持添加到主屏与断网打开缓存页
      if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
          navigator.serviceWorker.register('/sw.js').catch(() => {});
        });
      }
    }
    window.addEventListener('DOMContentLoaded', initPage);
  </script>
  <div id="toast" class="toast"></div>
</body>
</html>`;

    return new Response(htmlContent, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  }
};
