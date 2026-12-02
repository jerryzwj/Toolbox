// ===================== 核心配置区【D1 数据库方案 - Slug子域名版·D1兼容修复版】=====================
const D1_BINDING_NAME = "DB";
const TIMEOUT = 10000;
const CACHE_TTL = 300;

// -------------------- 页面管理接口配置 --------------------
const ADMIN_PATH_PREFIX = "/__admin";

// 内存缓存
let configCache = { data: null, expireAt: 0 };

/**
 * 生成URL‑安全slug（中文转拼音简化、去掉特殊字符，自动生成子域名）
 * 允许手动覆盖自定义slug
 */
function generateSlug(rawName) {
    return String(rawName)
        .toLowerCase()
        .replace(/[^\w\-]/g, '-')
        .replace(/\-+/g, '-')
        .replace(/^-+|-+$/g, '');
}

// 【修复版】先建表+添加slug字段，再读取配置
async function fetchRemoteConfig(env) {
  const now = Date.now();
  if (configCache.data && configCache.expireAt > now) {
    return configCache.data;
  }

  try {
    const db = env && env[D1_BINDING_NAME];
    if (!db) {
      throw new Error(`未绑定 D1 数据库（绑定变量名需为 "${D1_BINDING_NAME}"）`);
    }

    // 1. 创建数据表(新建表slug不带UNIQUE,后续用唯一索引)
    await db
      .prepare(`CREATE TABLE IF NOT EXISTS proxy_config (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        slug TEXT,
        target_url TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      )`)
      .run();
    //创建唯一索引
    await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_proxy_config_slug ON proxy_config(slug)`).run();

    // 2. 字段操作完成之后，再查询数据！
    const { results } = await db
      .prepare("SELECT name,slug,target_url,sort_order FROM proxy_config ORDER BY sort_order ASC, id ASC")
      .all();

    if (!results || results.length === 0) {
      return {};
    }

    // 生成两份映射：1.名称→配置；2.slug→配置（子域名查询用）
    const proxyMap = {};
    const slugMap = {};
    for (const row of results) {
        // 历史旧数据无slug，则自动生成
        let s = row.slug;
        if(!s){
            s = generateSlug(row.name);
            // 更新入库保存自动生成的slug
            await db.prepare(`UPDATE proxy_config SET slug=? WHERE name=?`).bind(s,row.name).run();
            row.slug = s;
        }
        proxyMap[row.name] = row;
        slugMap[s] = row;
    }

    configCache = { data: {proxyMap,slugMap,list:results}, expireAt: now + CACHE_TTL * 1000 };
    return {proxyMap,slugMap,list:results};
  } catch (error) {
    console.error("D1 配置读取异常：", error.message);
    throw error;
  }
}

// -------------------- 管理接口实现 --------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function invalidateConfigCache() {
  configCache = { data: null, expireAt: 0 };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=utf-8',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

async function ensureTable(db) {
    await db
      .prepare(`CREATE TABLE IF NOT EXISTS proxy_config (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        slug TEXT,
        target_url TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (datetime('now'))
      )`)
      .run();
    await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_proxy_config_slug ON proxy_config(slug)`).run();
}

function checkAdminAuth(request, env) {
  const adminPwd = env && env.ADMIN_PASSWORD;
  if (!adminPwd) {
    return { ok: false, response: jsonResponse({ code: 403, msg: '管理功能未启用：未配置 ADMIN_PASSWORD 环境变量' }, 403) };
  }
  const provided = request.headers.get('X-Admin-Password') || '';
  if (provided !== adminPwd) {
    return { ok: false, response: jsonResponse({ code: 401, msg: '密码错误' }, 401) };
  }
  return { ok: true };
}

async function handleAdmin(request, env, url) {
  const pathname = url.pathname;
  if (!pathname.startsWith(ADMIN_PATH_PREFIX)) {
    return null;
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Password',
        'Access-Control-Max-Age': '86400'
      }
    });
  }

  const auth = checkAdminAuth(request, env);
  if (!auth.ok) {
    return auth.response;
  }

  const db = env && env[D1_BINDING_NAME];
  if (!db) {
    return jsonResponse({ code: 500, msg: `未绑定 D1 数据库（变量名 ${D1_BINDING_NAME}）` }, 500);
  }

  await ensureTable(db);

  const isConfigPath = pathname === ADMIN_PATH_PREFIX || pathname === ADMIN_PATH_PREFIX + '/config';

  if (request.method === 'GET' && isConfigPath) {
    const { results } = await db
      .prepare("SELECT name, slug, target_url, sort_order FROM proxy_config ORDER BY sort_order ASC, id ASC")
      .all();
    return jsonResponse({ code: 0, msg: 'ok', data: results || [] });
  }

  if (request.method === 'POST' && isConfigPath) {
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return jsonResponse({ code: 400, msg: '请求体不是合法 JSON' }, 400);
    }

    const { action, name, slug, target_url, sort_order } = body || {};
    if (!name || typeof name !== 'string') {
      return jsonResponse({ code: 400, msg: '缺少 name 参数' }, 400);
    }

    try {
      if (action === 'add') {
        if (!target_url || typeof target_url !== 'string') {
          return jsonResponse({ code: 400, msg: '缺少 target_url 参数' }, 400);
        }
        // 没有填slug自动生成
        let realSlug = (slug && slug.trim()) ? slug.trim() : generateSlug(name);
        // 校验子域名合法性，只能字母数字横杠
        if(!/^[a-z0-9\-]+$/.test(realSlug)){
            return jsonResponse({ code: 400, msg: '子域名标识只能包含小写字母、数字、减号' }, 400);
        }

        let order = sort_order == null ? null : Number(sort_order);
        if (order === null || !Number.isFinite(order)) {
          const maxRow = await db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM proxy_config").first();
          order = (maxRow && maxRow.m ? maxRow.m : 0) + 1;
        }
        await db
          .prepare("INSERT OR REPLACE INTO proxy_config (name,slug,target_url,sort_order) VALUES (?, ?, ?, ?)")
          .bind(name, realSlug, target_url, order)
          .run();
        invalidateConfigCache();
        return jsonResponse({ code: 0, msg: '添加/更新成功' });
      }

      if (action === 'delete') {
        await db
          .prepare("DELETE FROM proxy_config WHERE name = ?")
          .bind(name)
          .run();
        invalidateConfigCache();
        return jsonResponse({ code: 0, msg: '删除成功' });
      }

      return jsonResponse({ code: 400, msg: '不支持的 action（仅支持 add/delete）' }, 400);
    } catch (err) {
      return jsonResponse({ code: 500, msg: '操作失败', error: String(err) }, 500);
    }
  }

  return jsonResponse({ code: 404, msg: '管理接口不存在' }, 404);
}

async function proxyRequest(targetUrl, request) {
  try {
    const requestConfig = {
      method: request.method,
      headers: new Headers(request.headers),
      body: request.body,
      redirect: 'follow',
      cf: { cacheTtl: CACHE_TTL, cacheEverything: true }
    };

    requestConfig.headers.set('Origin', targetUrl.origin);
    requestConfig.headers.set('Referer', targetUrl.href);
    requestConfig.headers.set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0.0.0 Safari/537.36');
    requestConfig.headers.delete('cookie');
    requestConfig.headers.delete('host');

    let timeoutId;
    const timeoutPromise = new Promise((_, reject) =>
      timeoutId = setTimeout(() => reject('代理请求超时（超过10秒）'), TIMEOUT)
    );
    const response = await Promise.race([
      fetch(targetUrl, requestConfig),
      timeoutPromise
    ]);
    clearTimeout(timeoutId);

    const proxyRes = new Response(response.body, response);
    proxyRes.headers.set('Access-Control-Allow-Origin', '*');
    proxyRes.headers.set('Cache-Control', `public, max-age=${CACHE_TTL}`);
    proxyRes.headers.delete('Content-Security-Policy');
    proxyRes.headers.delete('X-Frame-Options');
    return proxyRes;
  } catch (err) {
    return new Response(JSON.stringify({
      code: 500,
      msg: '代理请求失败',
      error: String(err)
    }), {
      status: 500,
      headers: {
        'Content-Type': 'application/json;charset=utf-8',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }
}

// Worker主入口
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    const adminRes = await handleAdmin(request, env, url);
    if (adminRes) {
      return adminRes;
    }

    let cacheData;
    try {
      cacheData = await fetchRemoteConfig(env);
    } catch (error) {
      return new Response(`
        <div style="text-align:center;margin-top:100px;font-size:18px;color:red;">
          ❌ 代理服务启动失败<br><br>
          原因：${error.message}<br><br>
          请检查：1) Worker 是否已绑定 D1 数据库（变量名 ${D1_BINDING_NAME}）；2) proxy_config 表是否已创建并插入配置项
        </div>
      `, {
        status: 503,
        headers: {
          'Content-Type': 'text/html;charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    const {slugMap,list} = cacheData;

    // 跨域预检
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Admin-Password',
          'Access-Control-Max-Age': '86400'
        }
      });
    }

    // ============ 【新】Slug子域名代理 核心逻辑 ============
    const hostParts = url.hostname.split('.');
    const subSlug = hostParts[0];
    const targetItem = slugMap[subSlug];
    if(targetItem){
        const targetBase = new URL(targetItem.target_url);
        let targetUrl;
        if (url.pathname === '/' || url.pathname === '') {
            targetUrl = new URL(targetItem.target_url);
        } else {
            targetUrl = new URL(targetBase.origin);
            targetUrl.pathname = url.pathname;
        }
        targetUrl.search = url.search;
        return await proxyRequest(targetUrl, request);
    }

    // ============ 向下兼容旧版数字路径代理 /1 /2 ============
    const proxyArray = list;
    const pathIndex = url.pathname.replace(/^\//, '');
    const numIdx = Number(pathIndex)-1;
    if (!isNaN(pathIndex) && proxyArray[numIdx]){
        const item = proxyArray[numIdx];
        const targetUrl = new URL(item.target_url);
        targetUrl.search = url.search;
        return await proxyRequest(targetUrl, request);
    }

    // ============ 首页列表页面 ============
    const proxyListHtml = list.map((row) => {
      const proxyUrl = `https://${row.slug}.${url.hostname}`;
      const originalUrl = row.target_url;

      return `<div class="proxy-item" data-url="${escapeHtml(originalUrl)}" data-name="${encodeURIComponent(row.name)}" data-slug="${escapeHtml(row.slug)}">
        <div class="item-row">
          <div class="item-main">
            <div class="item-name">${escapeHtml(row.name)}</div>
            <a class="proxy-link" href="${proxyUrl}" target="_blank" rel="noopener">${proxyUrl}</a>
          </div>
          <span class="item-actions">
            <button class="edit-btn" style="display:none;">编辑</button>
            <button class="del-btn" style="display:none;">删除</button>
          </span>
        </div>
        <div class="target-row"><span class="arrow">→</span><a class="target-link" href="${originalUrl}" target="_blank" rel="noopener" title="${escapeHtml(originalUrl)}">${originalUrl}</a></div>
      </div>`;
    }).join('');

    const listHtml = list.length > 0
      ? proxyListHtml
      : '<div style="text-align:center;color:#999;padding:40px 0;font-size:15px;">暂无代理配置，请点击右上角「管理」按钮添加</div>';

    return new Response(`
  <!DOCTYPE html>
  <html lang="zh-CN">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>多站代理服务‑Slug版</title>
    <style>
      body{margin:0;padding:20px;font-family:Arial,sans-serif;background:#f5f6f8;color:#1f2937;}
      .container{max-width:1000px;margin:40px auto;background:transparent;}
      h1{text-align:center;color:#1f2937;margin-bottom:24px;font-size:22px;}
      .proxy-item{background:#fff;border:1px solid #eceef1;border-radius:16px;padding:16px 18px;margin-bottom:14px;box-shadow:0 1px 4px rgba(17,24,39,.06);}
      .item-row{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}
      .item-main{min-width:0;}
      .item-name{font-weight:bold;font-size:16px;color:#1f2937;}
      .proxy-link{display:inline-block;margin-top:4px;color:#1677ff;text-decoration:none;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}
      .item-actions{display:flex;gap:8px;flex-shrink:0;}
      .edit-btn{padding:6px 14px;font-size:13px;border:none;border-radius:10px;background:#eef4ff;color:#1677ff;cursor:pointer;}
      .del-btn{padding:6px 14px;font-size:13px;border:none;border-radius:10px;background:#fff1f0;color:#ff4d4f;cursor:pointer;}
      .target-row{margin-top:10px;display:flex;align-items:baseline;gap:6px;min-width:0;}
      .arrow{flex-shrink:0;color:#9ca3af;}
      .target-link{color:#fa8c16;font-weight:bold;text-decoration:underline;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1;font-size:13px;}
      .admin-bar{text-align:right;margin-bottom:15px;}
      .modal-mask{position:fixed;inset:0;background:rgba(17,24,39,.45);display:none;align-items:center;justify-content:center;padding:20px;z-index:1000;}
      .modal-mask.open{display:flex;}
      .modal-card{background:#fff;border-radius:16px;padding:22px;width:100%;max-width:520px;box-shadow:0 8px 30px rgba(17,24,39,.18);}
      .modal-title{font-size:16px;font-weight:bold;color:#1f2937;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;}
      .modal-close{border:none;background:#f3f4f6;color:#666;width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:15px;line-height:1;}
      .admin-input{padding:6px 8px;font-size:13px;border:1px solid #d9d9d9;border-radius:8px;background:#fff;}
      .admin-btn{padding:6px 14px;font-size:13px;border:none;border-radius:10px;cursor:pointer;color:#fff;}
      @media (max-width:600px){
        body{padding:12px;}
        .container{margin:16px auto;}
        .proxy-item{padding:14px 16px;border-radius:14px;}
        .item-row{gap:8px;}
      }
    </style>
  </head>
  <body>
    <div class="container">
      <h1>✅ 多站代理服务运行中</h1>
      <div class="admin-bar">
        <button id="admin-toggle" class="admin-btn" style="background:#722ed1;">管理</button>
      </div>
      <div id="admin-modal" class="modal-mask">
        <div class="modal-card">
          <div class="modal-title"><span>管理代理配置</span><button id="modal-close" class="modal-close" title="关闭">✕</button></div>
          <div id="auth-area">
            <label style="font-size:13px;">管理密码：</label>
            <input id="admin-pwd" type="password" placeholder="输入管理密码" class="admin-input">
            <button id="login-btn" class="admin-btn" style="background:#722ed1;">登录</button>
          </div>
          <div id="manage-area" style="display:none;">
            <div style="font-size:14px;font-weight:bold;color:#722ed1;margin-bottom:10px;">添加 / 更新配置（同名将覆盖）</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
              <input id="m-name" placeholder="源名称" class="admin-input" style="flex:1;min-width:140px;">
              <input id="m-slug" placeholder="子域名标识(留空自动生成)" class="admin-input" style="flex:1;min-width:140px;">
              <input id="m-url" placeholder="目标 URL" class="admin-input" style="flex:2;min-width:200px;">
              <input id="m-order" type="number" placeholder="顺序(可空)" class="admin-input" style="width:110px;">
              <button id="add-btn" class="admin-btn" style="background:#52c41a;">添加/更新</button>
            </div>
            <div id="admin-msg" style="font-size:12px;min-height:16px;"></div>
            <button id="logout-btn" style="margin-top:8px;padding:6px 14px;font-size:12px;border:1px solid #d9d9d9;border-radius:10px;background:#fff;color:#666;cursor:pointer;">退出管理</button>
          </div>
        </div>
      </div>
      <div style="font-size:16px;">${listHtml}</div>
    </div>
    <script>
      var ADMIN_API = '/__admin/config';
      var adminPwd = sessionStorage.getItem('adminPwd') || '';
      var adminToggle = document.getElementById('admin-toggle');
      var adminModal = document.getElementById('admin-modal');
      var authArea = document.getElementById('auth-area');
      var manageArea = document.getElementById('manage-area');
      var adminMsg = document.getElementById('admin-msg');
      var adminConfigData = [];

      function openModal() { adminModal.classList.add('open'); }
      function closeModal() { adminModal.classList.remove('open'); }

      function showMsg(text, ok) {
        adminMsg.textContent = text;
        adminMsg.style.color = ok ? '#52c41a' : '#ff4d4f';
        setTimeout(function() { adminMsg.textContent = ''; }, 3000);
      }

      function setEditBtnsVisible(visible) {
        var btns = document.querySelectorAll('.edit-btn');
        for (var i = 0; i < btns.length; i++) { btns[i].style.display = visible ? 'inline-block' : 'none'; }
      }

      function enterManageMode() {
        authArea.style.display = 'none';
        manageArea.style.display = 'block';
        var btns = document.querySelectorAll('.del-btn');
        for (var i = 0; i < btns.length; i++) { btns[i].style.display = 'inline-block'; }
        setEditBtnsVisible(true);
      }

      function exitManageMode() {
        adminPwd = '';
        adminConfigData = [];
        sessionStorage.removeItem('adminPwd');
        authArea.style.display = 'block';
        manageArea.style.display = 'none';
        var btns = document.querySelectorAll('.del-btn');
        for (var i = 0; i < btns.length; i++) { btns[i].style.display = 'none'; }
        setEditBtnsVisible(false);
        var pwdInput = document.getElementById('admin-pwd');
        if (pwdInput) pwdInput.value = '';
        closeModal();
      }

      adminToggle.addEventListener('click', function() {
        if (adminModal.classList.contains('open')) { closeModal(); }
        else { openModal(); if (adminPwd) enterManageMode(); }
      });

      document.getElementById('modal-close').addEventListener('click', closeModal);

      adminModal.addEventListener('click', function(e) {
        if (e.target === adminModal) closeModal();
      });

      document.getElementById('login-btn').addEventListener('click', function() {
        var pwd = document.getElementById('admin-pwd').value.trim();
        if (!pwd) { showMsg('请输入密码', false); return; }
        fetch(ADMIN_API, { headers: { 'X-Admin-Password': pwd } })
          .then(function(res) { return res.json().then(function(d) { return { status: res.status, data: d }; }); })
          .then(function(r) {
            if (r.status === 200 && r.data.code === 0) {
              adminPwd = pwd;
              adminConfigData = r.data.data || [];
              sessionStorage.setItem('adminPwd', pwd);
              enterManageMode();
              showMsg('登录成功', true);
            } else {
              showMsg(r.data.msg || '登录失败', false);
            }
          })
          .catch(function(e) { showMsg('网络错误：' + e.message, false); });
      });

      document.getElementById('add-btn').addEventListener('click', function() {
        var name = document.getElementById('m-name').value.trim();
        var slug = document.getElementById('m-slug').value.trim();
        var target_url = document.getElementById('m-url').value.trim();
        var sort_order = document.getElementById('m-order').value.trim();
        if (!name || !target_url) { showMsg('名称和 URL 必填', false); return; }
        fetch(ADMIN_API, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Admin-Password': adminPwd },
          body: JSON.stringify({ action: 'add', name: name, slug:slug, target_url: target_url, sort_order: sort_order ? Number(sort_order) : null })
        })
          .then(function(res) { return res.json().then(function(d) { return { status: res.status, data: d }; }); })
          .then(function(r) {
            if (r.status === 200 && r.data.code === 0) {
              showMsg('添加/更新成功，刷新中...', true);
              closeModal();
              setTimeout(function() { location.reload(); }, 600);
            } else {
              showMsg(r.data.msg || '操作失败', false);
              if (r.status === 401) exitManageMode();
            }
          })
          .catch(function(e) { showMsg('网络错误：' + e.message, false); });
      });

      var delBtns = document.querySelectorAll('.del-btn');
      for (var i = 0; i < delBtns.length; i++) {
        (function(btn) {
          btn.addEventListener('click', function() {
            var item = btn.closest('.proxy-item');
            var name = decodeURIComponent(item.dataset.name);
            if (!confirm('确认删除「' + name + '」？')) return;
            fetch(ADMIN_API, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Admin-Password': adminPwd },
              body: JSON.stringify({ action: 'delete', name: name })
            })
              .then(function(res) { return res.json().then(function(d) { return { status: res.status, data: d }; }); })
              .then(function(r) {
                if (r.status === 200 && r.data.code === 0) {
                  showMsg('删除成功，刷新中...', true);
                  setTimeout(function() { location.reload(); }, 600);
                } else {
                  showMsg(r.data.msg || '删除失败', false);
                  if (r.status === 401) exitManageMode();
                }
              })
              .catch(function(e) { showMsg('网络错误：' + e.message, false); });
          });
        })(delBtns[i]);
      }

      var editBtns = document.querySelectorAll('.edit-btn');
      for (var i = 0; i < editBtns.length; i++) {
        (function(btn) {
          btn.addEventListener('click', function() {
            openModal();
            var item = btn.closest('.proxy-item');
            var name = decodeURIComponent(item.dataset.name);
            var targetUrl = item.dataset.url || '';
            var slug = item.dataset.slug || '';
            document.getElementById('m-name').value = name;
            document.getElementById('m-slug').value = slug;
            document.getElementById('m-url').value = targetUrl;
            var order = '';
            for (var j = 0; j < adminConfigData.length; j++) {
              if (adminConfigData[j].name === name) { order = adminConfigData[j].sort_order; break; }
            }
            document.getElementById('m-order').value = order;
            document.getElementById('m-name').scrollIntoView({ behavior: 'smooth', block: 'center' });
            document.getElementById('m-url').focus();
            showMsg('正在编辑「' + name + '」，修改后点添加/更新', true);
          });
        })(editBtns[i]);
      }

      document.getElementById('logout-btn').addEventListener('click', exitManageMode);

      if (adminPwd) {
        fetch(ADMIN_API, { headers: { 'X-Admin-Password': adminPwd } })
          .then(function(res) { return res.json(); })
          .then(function(d) {
            if (d.code === 0) {
              adminConfigData = d.data || [];
              enterManageMode();
            } else {
              exitManageMode();
            }
          })
          .catch(function() { enterManageMode(); });
      }
    </script>
  </body>
  </html>
`, { headers: { 'Content-Type': 'text/html;charset=utf-8' } });
  }
};
