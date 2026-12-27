const site = "https://prooofs.dev/";
export const languages = ["en", "ja", "zh", "ko", "es", "fr"];
export const categories = ["game-interactive", "3d-visual", "simulation", "motion-video",
  "ui-web", "creative-coding", "tool-app", "research-demo"];
const labels = {
  threejs: "Three.js",
  blender: "Blender",
  "webgl-shaders": "Shaders & WebGPU シェーダー・WebGPU 着色器与 WebGPU 셰이더 · WebGPU Shaders y WebGPU Shaders et WebGPU",
  "pure-code": "Pure Code コードのみ 纯代码 순수 코드 Código puro Code pur",
  "game-engine": "Unreal & Unity Unreal・Unity Unreal 与 Unity Unreal · Unity Unreal y Unity Unreal et Unity",
  "gen-media": "Gen Video & 3D 動画・3D生成 视频与 3D 生成 영상 · 3D 생성 Vídeo y 3D gen. Vidéo et 3D gén.",
};
export const stacks = Object.keys(labels);
const fold = value => value.normalize("NFKC").toLowerCase();
const compact = value => fold(value).replace(/[.\s_&-]/g, "");
const stackNames = new Map([...stacks, "all"].map(key => [compact(key), key]));
for (const [key, names] of Object.entries({
  threejs: ["three"], "webgl-shaders": ["webgl", "shader", "shaders", "webgpu", "shaders & webgpu"],
  "game-engine": ["unity", "unreal", "unreal & unity"], "gen-media": ["gen video & 3d"],
})) {
  for (const name of names) stackNames.set(compact(name), key);
}
export const normalizeStack = value => stackNames.get(compact(value));

const clean = value => typeof value === "string" ? value.trim() : "";
const strings = values => Array.isArray(values) ? values.map(clean).filter(Boolean) : [];

function httpsUrl(value) {
  try {
    const url = new URL(clean(value));
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch {
    return null;
  }
}

function postId(url) {
  if (url?.origin === "https://x.com") return /^\/\w+\/status\/(\d+)\/?$/.exec(url.pathname)?.[1];
}

export function extractId(value) {
  if (Number.isSafeInteger(value) && value >= 0) return String(value);
  if (typeof value !== "string") return;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return raw;
  const url = httpsUrl(raw);
  if (url?.origin === "https://prooofs.dev" && url.pathname === "/") {
    return /^#exp=(\d+)$/.exec(url.hash)?.[1];
  }
  return postId(url);
}

function normalize(row) {
  const id = String(row.id);
  const titles = {};
  for (const lang of languages) {
    const title = clean(row.i18n?.[lang]?.title);
    if (title) titles[lang] = title;
  }
  titles.ja ||= clean(row.title_ja);
  const models = strings(row.model_tags).map(fold);
  const rawStacks = strings(row.stacks);
  const tags = rawStacks.map(normalizeStack).filter(key => stacks.includes(key));
  const url = httpsUrl(row.url);
  const fields = {
    id, models, stacks: tags, category: clean(row.category),
    author_handle: clean(row.author_handle), author_name: clean(row.author_name),
    created_at: clean(row.created_at), media_type: clean(row.media_type),
    gallery_url: site + "#exp=" + id,
    source_url: postId(url) === id ? url.origin + url.pathname : "https://x.com/i/status/" + id,
  };
  const index = fold([id, ...Object.values(titles), clean(row.title_ja), fields.author_handle,
    fields.author_name, fields.category, ...models, ...rawStacks, ...tags, ...tags.map(key => labels[key])].join("\n"));
  return {
    fields, titles, index, time: Date.parse(fields.created_at), score: Number(row.likes) || 0,
    media: strings(row.media_urls).map(value => httpsUrl(value)?.href).filter(Boolean),
  };
}

function project(item, lang, detail = false) {
  const { fields, titles, media } = item;
  const title = titles[lang] || titles.en || titles.ja || "";
  return detail ? { ...fields, title, titles, media_urls: media } : { ...fields, title };
}

// Keep Node built-ins out of the Pages bundle. Only local sources use this loader.
const loadBuiltin = specifier => import(specifier);

async function load(url, fetcher) {
  const signal = AbortSignal.timeout(10_000);
  let data;
  if (url.protocol === "file:") {
    const { readFile } = await loadBuiltin("node:fs/promises");
    data = JSON.parse(await readFile(url, { encoding: "utf8", signal }));
  } else {
    const response = await fetcher(url, { signal });
    if (!response.ok) {
      await response.body?.cancel();
      throw Object.assign(new Error("Catalog request failed"), { status: response.status });
    }
    data = await response.json();
  }
  const rows = Array.isArray(data) ? data : data.experiments;
  return rows.filter(row => row?.is_promo !== true && /^\d+$/.test(row?.id)).map(normalize);
}

function gallery({ model, stack, category, sort, lang, query }) {
  const url = new URL(site);
  const view = stack === "all" ? model : stack;
  if (view !== "all") url.searchParams.set("view", view);
  if (category !== "all") url.searchParams.set("cat", category);
  // The gallery supports one sidebar selection. Add a second filter as a search term.
  const terms = [stack !== "all" && model !== "all" && model, clean(query)].filter(Boolean);
  if (terms.length) url.searchParams.set("q", terms.join(" "));
  if (sort !== "popular") url.searchParams.set("sort", sort);
  if (lang !== "en") url.searchParams.set("lang", lang);
  return url.href;
}

const days = { "24h": 1, "7d": 7, "30d": 30 };
export function createCatalog(
  source = globalThis.process?.env?.PROOOFS_DATA_URL || site + "data/experiments.json",
  now = Date.now,
  fetcher = globalThis.fetch,
) {
  const main = /^(https?:\/\/|file:)/i.test(source)
    ? new URL(source)
    : loadBuiltin("node:url").then(({ pathToFileURL }) => pathToFileURL(source));
  const cache = new Map();

  function read(url) {
    const cached = cache.get(url.href);
    if (cached && cached.until > now()) return cached.promise;
    const promise = load(url, fetcher).catch(error => {
      cache.delete(url.href);
      throw error;
    });
    cache.set(url.href, { promise, until: now() + 300_000 });
    return promise;
  }

  async function get({ id, lang }) {
    const base = await main;
    let item = (await read(base)).find(entry => entry.fields.id === id);
    for (let part = 1; !item && part <= 5; part++) {
      const url = new URL("archive/experiments.json.part-000" + part + ".json", base);
      try {
        item = (await read(url)).find(entry => entry.fields.id === id);
      } catch (error) {
        if (error.status === 404 || error.code === "ENOENT") break;
        throw error;
      }
    }
    return item && project(item, lang, true);
  }

  async function list(options) {
    const { model, stack, category, query = "", sort, lang, limit } = options;
    const terms = fold(query).split(/\s+/).filter(Boolean);
    const entries = await read(await main);
    const end = now();
    const window = days[sort] * 86_400_000;
    const matches = entries.filter(({ fields, time, index }) =>
      (model === "all" || fields.models.includes(model)) &&
      (stack === "all" || fields.stacks.includes(stack)) &&
      (category === "all" || fields.category === category) &&
      (!window || (time >= end - window && time <= end)) &&
      terms.every(term => index.includes(term)));
    matches.sort((a, b) => (sort === "recent" ? 0 : b.score - a.score) ||
      (b.time || 0) - (a.time || 0));
    return { gallery_url: gallery(options), builds: matches.slice(0, limit).map(item => project(item, lang)) };
  }
  return { get, list };
}
