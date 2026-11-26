/**
 * 分片上传端到端测试
 * 用法：node test-mpu.mjs <大文件路径> [BASE_URL]
 * 默认打在本地 wrangler dev（http://127.0.0.1:8787）；线上站点需要先过 Turnstile，不适合脚本直连。
 */
import { open, stat } from "node:fs/promises";

const file = process.argv[2];
const BASE = process.argv[3] || "http://127.0.0.1:8787";

if (!file) {
  console.error("用法: node test-mpu.mjs <大文件路径> [BASE_URL]");
  process.exit(1);
}

const size = (await stat(file)).size;
console.log(`文件大小: ${size} 字节 (${(size / 1048576).toFixed(1)} MB)`);

let fails = 0;
const ok = (cond, label, extra) => {
  if (cond) console.log(`  PASS  ${label}`);
  else {
    fails++;
    console.log(`  FAIL  ${label}${extra ? " -> " + extra : ""}`);
  }
};

const t0 = Date.now();

/* 1. 创建分片会话 */
const createRes = await fetch(BASE + "/api/mpu/create", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "big-test.bin", size, type: "application/octet-stream", expire: 1 }),
});
const create = await createRes.json();
ok(createRes.status === 200 && create.ok, "创建分片会话", JSON.stringify(create).slice(0, 200));
if (!create.ok) process.exit(1);

const { key, uploadId, token, partSize, partCount } = create;
console.log(`  partSize=${(partSize / 1048576).toFixed(1)}MB partCount=${partCount}`);

/* 2. 逐片上传 */
const fh = await open(file, "r");
const parts = [];
for (let pn = 1; pn <= partCount; pn++) {
  const start = (pn - 1) * partSize;
  const len = Math.min(partSize, size - start);
  const buf = Buffer.alloc(len);
  await fh.read(buf, 0, len, start);

  const url = BASE + "/api/mpu/part?key=" + encodeURIComponent(key) +
    "&uploadId=" + encodeURIComponent(uploadId) +
    "&partNumber=" + pn + "&size=" + size;
  const r = await fetch(url, {
    method: "PUT",
    headers: { "x-mpu": token, "content-type": "application/octet-stream", "content-length": String(len) },
    body: buf,
  });
  const d = await r.json();
  if (!d.ok) {
    ok(false, `分片 ${pn} 上传`, JSON.stringify(d));
    break;
  }
  parts.push({ partNumber: d.partNumber, etag: d.etag });
  if (pn % 5 === 0 || pn === partCount) console.log(`    分片 ${pn}/${partCount} 完成`);
}
await fh.close();
ok(parts.length === partCount, `全部 ${partCount} 片上传完成`, `${parts.length} 片`);

/* 3. 合并 */
const completeRes = await fetch(BASE + "/api/mpu/complete", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ key, uploadId, token, parts }),
});
const complete = await completeRes.json();
ok(completeRes.status === 200 && complete.ok, "合并分片", JSON.stringify(complete).slice(0, 200));

/* 4. 下载校验 */
const dl = await fetch(BASE + "/f/" + encodeURIComponent(key));
ok(dl.status === 200, "下载返回 200", String(dl.status));
ok(Number(dl.headers.get("content-length")) === size, "下载大小一致", dl.headers.get("content-length"));
const ab = Buffer.from(await dl.arrayBuffer());
ok(ab.length === size, "下载字节数一致", String(ab.length));

/* 5. 清单里能看到 */
const list = await (await fetch(BASE + "/api/list")).json();
const hit = (list.items || []).find((it) => it.key === key);
ok(!!hit, "文件清单包含该文件", hit ? `${hit.name} ${hit.size}` : "未找到");

/* 6. 错误场景：坏令牌必须被拒 */
const bad = await fetch(BASE + "/api/mpu/part?key=" + encodeURIComponent(key) +
  "&uploadId=" + encodeURIComponent(uploadId) + "&partNumber=1&size=" + size, {
  method: "PUT",
  headers: { "x-mpu": "1.deadbeef", "content-type": "application/octet-stream", "content-length": "1048576" },
  body: Buffer.alloc(1048576),
});
ok(bad.status === 403, "伪造令牌被拒绝", String(bad.status));

/* 7. 清理测试文件 */
const del = await (await fetch(BASE + "/api/delete", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ key }),
})).json();
ok(del.ok, "删除测试文件", JSON.stringify(del));

console.log(`\n耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s，失败 ${fails} 项`);
process.exit(fails ? 1 : 0);
