// Cloudflare Workers + KV 导航页｜取消书签操作密码，保留页面访问密码
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    // ===================== 全局配置 =====================
    const PAGE_ACCESS_PASSWORD = env.BOOKMARK_PASSWORD || '123'; // 页面访问密码（环境变量）
    const AUTH_COOKIE_NAME = "bookmark_page_auth";
    const AUTH_TTL_SEC = 60 * 60; // 鉴权Cookie有效期：1小时，单位秒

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
<div class="tip">验证通过后1小时内免重新输入</div>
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
        await env.BOOKMARKS_KV.put(`bookmarks:${cat}`, JSON.stringify(newBookmarks));

        if (newBookmarks.length === 0) {
          const categoriesStr = await env.BOOKMARKS_KV.get('bookmarks:categories');
          let categories = categoriesStr ? JSON.parse(categoriesStr) : [];
          categories = categories.filter(c => c !== cat);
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

    // ===================== 前端页面：移除所有书签操作密码输入框 =====================
    const htmlContent = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <meta name="mobile-web-app-capable" content="yes">
  <title>网址导航</title>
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
        <button id="logoutBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/50 transition-colors text-sm no-tap" title="退出登录">
          <i class="fa fa-sign-out text-sm"></i><span class="hidden sm:inline ml-1.5">退出</span>
        </button>
        <button id="addBtn" class="w-9 h-9 sm:w-auto sm:h-10 sm:px-3.5 rounded-full flex items-center justify-center bg-primary text-white shadow-md hover:opacity-90 transition-all text-sm no-tap" title="添加网址">
          <i class="fa fa-plus text-sm"></i><span class="hidden sm:inline ml-1.5">添加</span>
        </button>
      </div>
    </div>
  </header>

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

  <div id="modal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-99 hidden backdrop-blur-sm no-tap">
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
          <label class="block text-sm font-medium mb-1.5 text-gray-700 dark:text-gray-200">网站名称</label>
          <input type="text" id="name" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="例如：百度、GitHub">
        </div>
        <div>
          <label class="block text-sm font-medium mb-1.5 text-gray-700 dark:text-gray-200">网站地址</label>
          <input type="url" id="url" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="https://www.baidu.com">
          <p class="text-xs text-gray-600 dark:text-gray-300 mt-1">✅ 无需加载图标，页面更流畅</p>
        </div>
        <div class="relative">
          <label class="block text-sm font-medium mb-1.5 text-gray-700 dark:text-gray-200">分类（必填）</label>
          <input type="text" id="category" required autocomplete="off" class="w-full px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-600 bg-white/95 dark:bg-slate-800 outline-none focus:ring-2 focus:ring-primary/60 focus:border-primary text-gray-800 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 text-base" placeholder="例如：工具类、影音类、编程类">
          <div id="categoryDropdown" class="category-dropdown absolute left-0 right-0 mt-1 rounded-lg bg-white dark:bg-slate-800 hidden">
            <div id="categoryDropdownItems" class="p-2 space-y-1"></div>
          </div>
          <p class="text-xs text-gray-600 dark:text-gray-300 mt-1">💡 可直接选择已有分类，或输入新分类</p>
        </div>
        <button type="submit" class="w-full bg-primary text-white py-3 rounded-lg shadow-md hover:opacity-90 transition-all mt-2 text-base no-tap">保存网址</button>
      </form>
    </div>
  </div>

  <div id="deleteModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-100 hidden backdrop-blur-sm no-tap">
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

  <div id="apiDocModal" class="fixed inset-0 bg-black/40 flex items-center justify-center z-101 hidden backdrop-blur-sm no-tap">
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
        <div class="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-700/50 rounded-lg p-3">
          <p class="text-yellow-800 dark:text-yellow-300 text-xs flex items-center gap-2">
            <i class="fa fa-info-circle"></i>页面访问密码在环境变量 BOOKMARK_PASSWORD 设置；鉴权通过后即可增删改书签，无需额外操作密码。
          </p>
        </div>
      </div>
    </div>
  </div>

  <script>
    let bookmarks = [];
    let allCategories = [];
    let filteredCategory = 'all';
    const cardColorPool = [
      'rgba(22,93,255,0.2)',
    ];
    const darkCardColorPool = [
      'rgba(138,43,226,0.2)',
    ];
    let bookmarkList, categoryFilter, addBtn, closeBtn, modal, modalTitle, bookmarkForm;
    let nameInput, urlInput, categoryInput, editCategoryInput, isEditingInput;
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
      renderBookmarks();
    }

    function doLogout(){
      location.href="/logout";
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
      renderBookmarks();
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
        item.addEventListener('click', () => {
          categoryInput.value = cat;
          categoryDropdown.classList.add('hidden');
        });
        categoryDropdownItems.appendChild(item);
      });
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
          const catBookmarks = await getBookmarks(cat);
          renderBookmarks(catBookmarks);
        });
        categoryFilter.appendChild(btn);
      });
      allBtn.addEventListener('click', async () => {
        document.querySelectorAll('.category-tag').forEach(b => b.classList.remove('active'));
        allBtn.classList.add('active');
        filteredCategory = 'all';
        await getBookmarks('all');
        renderBookmarks();
      });
    }

    function renderBookmarks(customBookmarks = null) {
      const renderData = customBookmarks || bookmarks;
      if (renderData.length === 0) {
        bookmarkList.innerHTML = \`
          <div class="glass dark:glass-dark p-6 text-center">
            <i class="fa fa-star-o text-4xl text-primary mb-3 opacity-80"></i>
            <p class="text-base text-gray-600 dark:text-gray-300">\${filteredCategory === 'all' ? '暂无收藏的网址' : '「' + filteredCategory + '」分类下暂无网址'}</p>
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
      Object.keys(groupedBookmarks).forEach(cat => {
        const items = groupedBookmarks[cat];
        html += \`
          <div class="category-group">
            <h2 class="text-lg font-bold mb-3 flex items-center gap-2">
              <i class="fa fa-folder text-primary"></i> \${cat}（\${items.length}个）
            </h2>
            <div class="cards-grid">
        \`;
        items.forEach(item => {
          const cardBg = getRandomCardBg();
          const itemId = 'bookmark-' + item.name.replace(/\W/g, '') + '-' + item.url.replace(/\W/g, '');
          html += '<div class="glass dark:glass-dark p-3 card-hover flex flex-col h-full relative group cursor-pointer overflow-hidden" style="background: ' + cardBg + '" data-id="' + itemId + '" data-url="' + item.url + '">';
          html += '<div class="flex flex-col h-full relative z-10">';
          html += '<div class="flex items-center justify-between mb-2">';
          html += '<div class="flex items-center gap-2 flex-1">';
          const firstChar = item.name.charAt(0).toUpperCase();
          html += '<div class="w-6 h-6 rounded-md overflow-hidden bg-primary/20 dark:bg-primary/30 flex items-center justify-center flex-shrink-0 text-primary dark:text-white font-bold text-xs">';
          html += firstChar;
          html += '</div>';
          html += '<h3 class="font-bold text-xs sm:text-sm truncate" title="' + item.name + '">' + item.name + '</h3>';
          html += '</div>';
          html += '<div class="flex gap-1.5">';
          html += '<button class="edit-btn text-secondary hover:text-primary p-1 rounded no-tap relative z-20" title="编辑" data-name="' + item.name + '" data-url="' + item.url + '" data-category="' + item.category + '">';
          html += '<i class="fa fa-pencil text-xs"></i>';
          html += '</button>';
          html += '<button class="delete-btn text-red-400 hover:text-red-600 dark:text-red-500 dark:hover:text-red-300 p-1 rounded no-tap relative z-20" title="删除" data-name="' + item.name + '" data-url="' + item.url + '" data-category="' + item.category + '">';
          html += '<i class="fa fa-trash text-xs"></i>';
          html += '</button>';
          html += '</div>';
          html += '</div>';
          html += '<div class="text-[10px] sm:text-xs text-gray-600 dark:text-gray-300 truncate hover:text-primary transition-colors mb-1.5" title="' + item.url + '">' + item.url + '</div>';
          html += '</div>';
          html += '</div>';
        });
        html += '</div></div>';
      });
      bookmarkList.innerHTML = html;
    }

    function addBookmark() {
      modalTitle.textContent = '添加新网址';
      bookmarkForm.reset();
      editCategoryInput.value = '';
      document.getElementById('originalName').value = '';
      document.getElementById('originalUrl').value = '';
      isEditingInput.value = 'false';
      modal.classList.remove('hidden');
      nameInput.focus();
      renderCategoryDropdown();
    }

    function editBookmark(name, url, category) {
      modalTitle.textContent = '编辑网址';
      nameInput.value = name;
      urlInput.value = url;
      categoryInput.value = category;
      editCategoryInput.value = category;
      document.getElementById('originalName').value = name;
      document.getElementById('originalUrl').value = url;
      isEditingInput.value = 'true';
      modal.classList.remove('hidden');
      nameInput.focus();
      renderCategoryDropdown();
    }

    function showDeleteModal(name, url, category) {
      deleteNameInput.value = name;
      deleteUrlInput.value = url;
      deleteCategoryInput.value = category;
      deleteModal.classList.remove('hidden');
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
      urlInput = document.getElementById('url');
      categoryInput = document.getElementById('category');
      editCategoryInput = document.getElementById('editCategory');
      isEditingInput = document.getElementById('isEditing');
      categoryDropdown = document.getElementById('categoryDropdown');
      categoryDropdownItems = document.getElementById('categoryDropdownItems');
      themeToggle = document.getElementById('themeToggle');
      logoutBtn = document.getElementById('logoutBtn');
      
      deleteModal = document.getElementById('deleteModal');
      closeDeleteBtn = document.getElementById('closeDeleteBtn');
      deleteNameInput = document.getElementById('deleteName');
      deleteUrlInput = document.getElementById('deleteUrl');
      deleteCategoryInput = document.getElementById('deleteCategory');
      confirmDeleteBtn = document.getElementById('confirmDeleteBtn');
      
      const apiDocBtn = document.getElementById('apiDocBtn');
      const apiDocModal = document.getElementById('apiDocModal');
      const closeApiDocBtn = document.getElementById('closeApiDocBtn');

      initTheme();
      themeToggle.addEventListener('click', toggleTheme);
      logoutBtn.addEventListener('click', doLogout);

      categoryInput.addEventListener('input', renderCategoryDropdown);
      categoryInput.addEventListener('focus', renderCategoryDropdown);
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
        const editBtn = e.target.closest('.edit-btn');
        const deleteBtn = e.target.closest('.delete-btn');
        const card = e.target.closest('.glass, .glass-dark');
        if (editBtn) {
          e.stopPropagation();
          const name = editBtn.dataset.name;
          const url = editBtn.dataset.url;
          const category = editBtn.dataset.category;
          editBookmark(name, url, category);
        } else if (deleteBtn) {
          e.stopPropagation();
          const name = deleteBtn.dataset.name;
          const url = deleteBtn.dataset.url;
          const category = deleteBtn.dataset.category;
          showDeleteModal(name, url, category);
        } else if (card) {
          const url = card.dataset.url;
          if (url) {
            window.open(url, '_blank', 'noopener noreferrer');
          }
        }
      });

      confirmDeleteBtn.addEventListener('click', async () => {
        const name = deleteNameInput.value;
        const url = deleteUrlInput.value;
        const category = deleteCategoryInput.value;
        const success = await deleteBookmark(name, url, category);
        if (success) {
          deleteModal.classList.add('hidden');
          renderCategoryFilter();
          renderBookmarks();
        }
      });

      bookmarkForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = nameInput.value.trim();
        const url = urlInput.value.trim();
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
      renderBookmarks();
      localStorage.setItem('bookmarks_categories', JSON.stringify(allCategories));
    }
    window.addEventListener('DOMContentLoaded', initPage);
  </script>
</body>
</html>`;

    return new Response(htmlContent, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
  }
};
