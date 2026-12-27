import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createCatalog, languages } from "../src/catalog.mjs";
import { createHttpHandler } from "../src/http.mjs";
import { createHandler, serve } from "../src/server.mjs";

async function resolveDataset() {
  const monorepoMain = new URL("../../media/data/experiments.json", import.meta.url);
  if (existsSync(monorepoMain)) return monorepoMain;
  const dir = await mkdtemp(join(tmpdir(), "prooofs-mcp-fixture-"));
  await mkdir(join(dir, "archive"), { recursive: true });
  const makeEntry = (id, overrides = {}) => ({
    id,
    title_ja: "サンプル作品 " + id,
    i18n: {
      en: { title: "Sample Three.js build " + id },
      ja: { title: "サンプル作品 " + id },
      zh: { title: "示例作品 " + id },
      ko: { title: "샘플 작품 " + id },
      es: { title: "Obra de ejemplo " + id },
      fr: { title: "Projet exemple " + id },
    },
    model_tags: ["astra"],
    category: "creative-coding",
    stacks: ["threejs", "webgl-shaders"],
    url: "https://x.com/builder_" + id + "/status/" + id,
    author_handle: "@builder_" + id,
    author_name: "Builder " + id,
    created_at: "2026-12-27T12:00:00.000Z",
    likes: 500 - Number(id.slice(-2)),
    retweets: 20,
    replies: 5,
    bookmarks: 80,
    media_urls: ["https://pbs.twimg.com/media/sample_" + id + ".jpg"],
    media_type: "video",
    is_promo: false,
    summary_ja: "非公開メモ",
    why_notable_ja: "非公開注目点",
    ...overrides,
  });
  const mainFile = join(dir, "experiments.json");
  await writeFile(mainFile, JSON.stringify({
    generated_at: "2026-12-27T15:00:00.000Z",
    experiments: [
      makeEntry("2136000000000000001"),
      makeEntry("2136000000000000002", { model_tags: ["opus"], stacks: ["blender"], created_at: "2026-12-23T12:00:00.000Z" }),
      makeEntry("2136000000000000003", { model_tags: ["opus"], stacks: ["pure-code"], created_at: "2026-12-10T12:00:00.000Z" }),
    ],
  }));
  await writeFile(join(dir, "archive", "experiments.json.part-0001.json"), JSON.stringify({
    experiments: [makeEntry("2135000000000000011", { created_at: "2026-11-15T12:00:00.000Z" })],
  }));
  await writeFile(join(dir, "archive", "experiments.json.part-0002.json"), JSON.stringify({
    experiments: [makeEntry("2135000000000000022", { created_at: "2026-11-01T12:00:00.000Z" })],
  }));
  return pathToFileURL(mainFile);
}

const main = await resolveDataset();
const path = fileURLToPath(main);
const data = JSON.parse(await readFile(main, "utf8"));
const rows = data.experiments.filter(row => !row.is_promo);
const now = Date.parse(data.generated_at);
const handler = createHandler(createCatalog(main.href, () => now));
const rpc = (method, params, id = 1) => ({ jsonrpc: "2.0", id, method, params });
const request = (name, args) => rpc("tools/call", { name, arguments: args });
const forbiddenSchemaTerms = /compare|about|summary_ja|why_notable_ja|source[\s_-]*notes|likes|retweets|replies|bookmarks|♥|いいね/i;
const forbiddenOutputFields = /"(?:summary_ja|why_notable_ja|original_text|likes|retweets|replies|bookmarks)"|[♥]/i;
function checkSchema(value) {
  assert.doesNotMatch(JSON.stringify(value), forbiddenSchemaTerms);
}
function check(value) {
  assert.doesNotMatch(JSON.stringify(value), forbiddenOutputFields);
}
async function call(name, args, handle = handler) {
  const { result, error } = await handle(request(name, args));
  assert.equal(error, undefined);
  check(result);
  assert.ok(!result.isError, result.content[0].text);
  assert.deepEqual(result.content, [{ type: "text", text: JSON.stringify(result.structuredContent) }]);
  return result.structuredContent;
}
const ids = list => list.map(row => row.id);
const newest = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at);
const ranked = (a, b) => b.likes - a.likes || newest(a, b);

test("protocol negotiation, notifications and read-only schemas", async () => {
  for (const version of ["2024-11-05", "2025-03-26", "2025-06-18", "unknown"]) {
    const response = await handler(rpc("initialize", { protocolVersion: version }));
    assert.deepEqual(response.result, {
      protocolVersion: version === "unknown" ? "2025-03-26" : version,
      capabilities: { tools: {} }, serverInfo: { name: "prooofs-mcp", version: "0.1.0" },
    });
  }
  assert.equal(await handler({ jsonrpc: "2.0", method: "notifications/initialized" }), undefined);
  const result = await handler(rpc("tools/list"));
  checkSchema(result);
  assert.deepEqual(result.result.tools.map(t => t.name), ["list_builds", "search_builds", "get_build"]);
  for (const tool of result.result.tools) {
    assert.deepEqual(tool.annotations, {
      readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true,
    });
  }
});

test("real catalog defaults, recent order, aliases and public fields", async () => {
  const list = await call("list_builds");
  assert.equal(list.gallery_url, "https://prooofs.dev/");
  assert.deepEqual(ids(list.builds), ids([...rows].sort(ranked).slice(0, 10)));
  const fields = ["id", "title", "models", "stacks", "category", "author_handle", "author_name",
    "created_at", "media_type", "gallery_url", "source_url"];
  assert.deepEqual(Object.keys(list.builds[0]).sort(), fields.sort());
  for (const sort of ["newest", "recent"]) {
    const { builds } = await call("list_builds", { sort, limit: 50 });
    assert.deepEqual(ids(builds), ids([...rows].sort(newest).slice(0, 50)));
  }
  for (const stack of ["webgl", "shaders", "WebGPU"]) {
    const { builds } = await call("list_builds", { stack });
    assert.ok(builds.length && builds.every(b => b.stacks.includes("webgl-shaders")));
  }
  const result = await call("list_builds", { stack: "three.js", sort: "24h" });
  assert.equal(result.gallery_url, "https://prooofs.dev/?view=threejs&sort=24h");
});

for (const [sort, days] of [["24h", 1], ["7d", 7], ["30d", 30]]) {
  test("publication window and ranking " + sort, async () => {
    const expected = rows.filter(row => {
      const age = now - Date.parse(row.created_at);
      return age >= 0 && age <= days * 86400000;
    }).sort(ranked).slice(0, 50);
    assert.ok(expected.length);
    for (const key of [sort, "likes-" + sort]) {
      const list = await call("list_builds", { sort: key, limit: 50 });
      assert.deepEqual(ids(list.builds), ids(expected));
      assert.equal(list.gallery_url, "https://prooofs.dev/?sort=" + sort);
    }
  });
}

test("localized titles, normalized AND search and combined filters", async () => {
  const row = rows.find(r => r.stacks.includes("threejs") && r.model_tags.includes("astra"));
  for (const lang of languages) {
    const query = [row.i18n[lang].title, row.id, row.author_handle.toUpperCase(), row.author_name,
      "ＴＨＲＥＥ．ＪＳ", row.category, "ASTRA"].join("　");
    const { builds } = await call("search_builds", {
      query, lang, category: row.category, model: "astra", stack: "three.js",
    });
    assert.deepEqual(ids(builds), [row.id]);
    assert.equal(builds[0].title, row.i18n[lang].title);
  }
  const missing = await call("search_builds", { query: row.id + " unmatched_token" });
  assert.deepEqual(missing.builds, []);
  await call("search_builds", { query: "About Compare likes" });
});

test("local paths, X and gallery links, both real archive parts and missing IDs", async () => {
  const local = createHandler(createCatalog(path));
  for (const part of [1, 2]) {
    const file = new URL("archive/experiments.json.part-000" + part + ".json", main);
    const archive = JSON.parse(await readFile(file, "utf8"));
    const row = archive.experiments.find(r => !r.is_promo && !rows.some(item => item.id === r.id));
    assert.deepEqual((await call("search_builds", { query: row.id })).builds, []);
    for (const id of [row.id, row.url, "https://prooofs.dev/#exp=" + row.id]) {
      const build = await call("get_build", { id, lang: "ja" }, local);
      assert.equal(build.id, row.id);
      assert.equal(build.title, row.i18n.ja.title);
      assert.equal(build.titles.en, row.i18n.en.title);
      assert.equal(build.source_url, row.url);
      assert.deepEqual(build.media_urls, row.media_urls);
    }
  }
  const { result } = await local(request("get_build", { id: 123 }));
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /not found/i);
  check(result);
});

test("invalid requests and arguments never echo input", async () => {
  assert.equal((await handler(null)).error.code, -32600);
  assert.equal((await handler(rpc("unknown"))).error.code, -32601);
  const invalid = [
    ...[0, 51, 1.5, "10", null].map(limit => request("list_builds", { limit })),
    ...[{ model: "other" }, { stack: "unknown" }, { sort: "likes" }, { category: "bad" },
      { lang: "xx" }, { extra: true }, null, []].map(args => request("list_builds", args)),
    ...[undefined, " ", 1].map(query => request("search_builds", { query })),
    ...[undefined, "x", "https://x.com.evil.test/user/status/1", 1e19].map(id => request("get_build", { id })),
    request("About", {}),
  ];
  for (const req of invalid) {
    const response = await handler(req);
    assert.equal(response.error.code, -32602);
    check(response);
  }
});

test("mock HTTP cache, promo exclusion, safe projection and archive stop", async t => {
  let clock = now;
  const calls = [];
  const record = { ...rows[0], id: "1", url: "https://x.com.evil.test/u/status/1",
    i18n: { ...rows[0].i18n, en: { title: "A game about shaders comparing two worlds" } },
    summary_ja: "hidden_token", why_notable_ja: "hidden_token", media_urls: ["javascript:alert(1)"] };
  t.mock.method(globalThis, "fetch", async (url, { signal }) => {
    assert.ok(signal instanceof AbortSignal);
    calls.push(url.pathname);
    if (url.pathname.includes("archive")) return new Response(null, { status: 404 });
    return Response.json({ experiments: [record, { ...record, id: "2", is_promo: true }] });
  });
  const handle = createHandler(createCatalog("http://example.invalid/data/main.json", () => clock));
  const build = await call("get_build", { id: 1 }, handle);
  assert.equal(build.title, "A game about shaders comparing two worlds");
  assert.equal(build.source_url, "https://x.com/i/status/1");
  assert.deepEqual(build.media_urls, []);
  assert.deepEqual((await call("search_builds", { query: "hidden_token" }, handle)).builds, []);
  clock += 299999;
  assert.deepEqual(ids((await call("list_builds", {}, handle)).builds), ["1"]);
  assert.equal(calls.length, 1);
  clock++;
  assert.equal((await handle(request("get_build", { id: "2" }))).result.isError, true);
  assert.deepEqual(calls, ["/data/main.json", "/data/main.json", "/data/archive/experiments.json.part-0001.json"]);
});

test("fragmented UTF-8 framing and adjacent messages", async () => {
  const payload = JSON.stringify(rpc("ping", {}, "日本語"));
  const bytes = Buffer.from("Content-Length: " + Buffer.byteLength(payload) + "\r\n\r\n" + payload + payload + "\n");
  const replies = [];
  await serve(Readable.from([...bytes].map(byte => Buffer.from([byte]))),
    { write: line => replies.push(JSON.parse(line)) }, handler);
  assert.deepEqual(replies.map(r => r.id), ["日本語", "日本語"]);
});

test("stdio CLI round trip with both frame styles and parse recovery", { timeout: 10000 }, async t => {
  const bin = fileURLToPath(new URL("../bin/prooofs-mcp.mjs", import.meta.url));
  const child = spawn(process.execPath, [bin], { env: { ...process.env, PROOOFS_DATA_URL: path } });
  t.after(() => child.kill());
  const closed = once(child, "close");
  let stdout = "", stderr = "";
  child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
  const payload = JSON.stringify(request("search_builds", { query: rows[0].title_ja }));
  child.stdin.end([
    JSON.stringify(rpc("initialize", {}, 0)),
    JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    "{invalid", JSON.stringify(rpc("ping", {}, "ping")),
    JSON.stringify(rpc("tools/list")), "Content-Length: " + Buffer.byteLength(payload) + "\r\n\r\n" + payload,
    JSON.stringify(request("get_build", { id: rows[0].id })), "",
  ].join("\n"));
  assert.equal((await closed)[0], 0, stderr);
  assert.equal(stderr, "");
  check(stdout);
  const results = stdout.trim().split("\n").map(line => JSON.parse(line));
  assert.deepEqual(results.map(r => r.id), [0, null, "ping", 1, 1, 1]);
  assert.equal(results[0].result.serverInfo.name, "prooofs-mcp");
  assert.equal(results[1].error.code, -32700);
  assert.deepEqual(results[2].result, {});
  assert.equal(results[3].result.tools.length, 3);
  assert.equal(results[4].result.structuredContent.builds[0].id, rows[0].id);
  assert.equal(results[5].result.structuredContent.id, rows[0].id);
});

test("every real detail response uses only public fields and safe post links", async () => {
  const entries = [...rows];
  for (let part = 1; part <= 5; part++) {
    const url = new URL("archive/experiments.json.part-000" + part + ".json", main);
    try {
      const archive = JSON.parse(await readFile(url, "utf8"));
      entries.push(...archive.experiments.filter(row => !row.is_promo));
    } catch (error) {
      if (error.code === "ENOENT") break;
      throw error;
    }
  }
  const keys = ["id", "title", "titles", "models", "stacks", "category", "author_handle",
    "author_name", "created_at", "media_type", "media_urls", "gallery_url", "source_url"].sort();
  for (const { id } of entries) {
    const detail = await call("get_build", { id });
    assert.deepEqual(Object.keys(detail).sort(), keys);
    assert.equal(detail.gallery_url, "https://prooofs.dev/#exp=" + id);
    assert.match(detail.source_url, /^https:\/\/x\.com\/\w+\/status\/\d+$/);
    assert.equal(detail.source_url.split("/").at(-1), id);
  }
});

test("archive lookup stops after five parts and retries failed loads", async t => {
  const paths = [];
  t.mock.method(globalThis, "fetch", async url => {
    paths.push(url.pathname);
    if (paths.length === 2) return new Response(null, { status: 500 });
    return Response.json({ experiments: [] });
  });
  const handle = createHandler(createCatalog("https://example.invalid/data/experiments.json"));
  const req = request("get_build", { id: "123" });
  assert.match((await handle(req)).result.content[0].text, /Unable to load/);
  assert.match((await handle(req)).result.content[0].text, /not found/i);
  assert.deepEqual(paths, ["/data/experiments.json", ...[1, 1, 2, 3, 4, 5].map(part =>
    "/data/archive/experiments.json.part-000" + part + ".json")]);
});

const endpoint = "https://prooofs.dev/mcp";
const initialized = { jsonrpc: "2.0", method: "notifications/initialized" };
function post(message, url = endpoint) {
  return new Request(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(message),
  });
}

function checkHttp(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "POST, GET, DELETE, OPTIONS");
  assert.equal(response.headers.get("Access-Control-Allow-Headers"),
    "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id");
  if (status === 200 || status === 400) {
    assert.equal(response.headers.get("Content-Type"), "application/json; charset=utf-8");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  } else {
    assert.equal(response.body, null);
  }
}

test("HTTP handles invalid input, notification batches and unsupported methods", async () => {
  const handle = createHttpHandler();
  for (const method of ["OPTIONS", "DELETE", "GET", "PUT"]) {
    const response = await handle(new Request(endpoint, { method }));
    checkHttp(response, ["OPTIONS", "DELETE"].includes(method) ? 204 : 405);
    if (response.status === 405) assert.equal(response.headers.get("Allow"), "POST, DELETE, OPTIONS");
  }
  for (const [body, code] of [["{", -32700], ["[]", -32600]]) {
    const response = await handle(new Request(endpoint, { method: "POST", body }));
    checkHttp(response, 400);
    assert.equal((await response.json()).error.code, code);
  }
  checkHttp(await handle(post([initialized, initialized])), 202);
  const response = await handle(post([initialized, rpc("ping")]));
  checkHttp(response, 200);
  assert.deepEqual(await response.json(), [{ jsonrpc: "2.0", id: 1, result: {} }]);
});

const workerUrl = new URL("../../media/_worker.js", import.meta.url);
// The standalone stdio repository does not include the Pages site.
test("Pages serves MCP from cached assets and passes other requests through", {
  skip: !existsSync(new URL("../../media/", import.meta.url)),
}, async () => {
  const { default: worker } = await import(workerUrl);
  const assets = [];
  const env = { ASSETS: { fetch(req) {
    assets.push(req);
    return Response.json({ experiments: [rows[0]] });
  } } };
  const send = req => worker.fetch(req, env);
  async function invoke(message, url) {
    const response = await send(post(message, url));
    checkHttp(response, 200);
    return response.json();
  }

  checkHttp(await send(new Request(endpoint, { method: "OPTIONS" })), 204);
  const get = await send(new Request(endpoint));
  checkHttp(get, 405);
  assert.equal(get.headers.get("Allow"), "POST, DELETE, OPTIONS");
  const init = await invoke(rpc("initialize", { protocolVersion: "2025-06-18" }), endpoint + "/");
  assert.equal(init.result.protocolVersion, "2025-06-18");
  checkHttp(await send(post(initialized)), 202);
  const list = await invoke(rpc("tools/list"));
  assert.deepEqual(list, await handler(rpc("tools/list")));
  assert.equal(assets.length, 0);

  const builds = await invoke(request("list_builds", {}));
  assert.deepEqual(ids(builds.result.structuredContent.builds), [rows[0].id]);
  const batch = await invoke([request("get_build", { id: rows[0].id }), initialized, rpc("ping", {}, 2)]);
  assert.deepEqual(batch.map(reply => reply.id), [1, 2]);
  assert.equal(batch[0].result.structuredContent.id, rows[0].id);
  assert.equal(assets.length, 1);
  assert.equal(assets[0].url, "https://prooofs.dev/data/experiments.json");
  assert.ok(assets[0].signal instanceof AbortSignal);

  for (const path of ["/", "/robots.txt", "/sitemap.xml", "/mcp/other", "/mcp.txt"]) {
    const req = new Request(new URL(path, endpoint));
    const asset = new Response("static");
    const response = await worker.fetch(req, { ASSETS: { fetch(input) {
      assert.equal(input, req);
      return asset;
    } } });
    assert.equal(response, asset);
  }
});
