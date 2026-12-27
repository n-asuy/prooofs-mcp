import { categories, createCatalog, extractId, languages, normalizeStack, stacks } from "./catalog.mjs";

const versions = ["2024-11-05", "2025-03-26", "2025-06-18"];
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const choice = (...values) => ({ type: "string", enum: values, default: values[0] });
const lang = choice(...languages);
const filters = {
  model: choice("all", "astra", "opus"),
  stack: choice("all", ...stacks),
  category: choice("all", ...categories),
  sort: choice("popular", "24h", "7d", "30d", "recent"),
  lang,
  limit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
};
function tool(name, description, properties, required = []) {
  return { name, description, annotations,
    inputSchema: { type: "object", properties, required, additionalProperties: false } };
}
const tools = [
  tool("list_builds", "Browse curated builds by model, stack, category and publication period.", filters),
  tool("search_builds", "Find builds matching every search term across languages.", {
    ...filters, query: { type: "string", minLength: 1, pattern: "\\S" },
  }, ["query"]),
  tool("get_build", "Retrieve a build, its translations, media and original post.", {
    id: { type: ["string", "integer"], description: "Use a decimal string for long IDs, a gallery link or an X post URL." },
    lang,
  }, ["id"]),
];
const aliases = new Map([["likes-24h", "24h"], ["likes-7d", "7d"], ["likes-30d", "30d"], ["newest", "recent"]]);
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

function validate(schema, args) {
  if (!object(args) || Object.keys(args).some(key => !Object.hasOwn(schema.properties, key))) return;
  const options = {};
  for (const [key, rule] of Object.entries(schema.properties)) {
    let value = Object.hasOwn(args, key) ? args[key] : rule.default;
    if (key === "id") {
      value = extractId(value);
      if (!value) return;
    } else if (rule.type === "integer") {
      if (!Number.isInteger(value) || value < rule.minimum || value > rule.maximum) return;
    } else {
      if (typeof value !== "string" || !value.trim()) return;
      value = value.trim();
      if (key === "stack") value = normalizeStack(value);
      if (key === "sort") value = aliases.get(value) ?? value;
      if (rule.enum && !rule.enum.includes(value)) return;
    }
    options[key] = value;
  }
  return options;
}

const error = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
const failure = text => ({ isError: true, content: [{ type: "text", text }] });

export function createHandler(catalog = createCatalog()) {
  return async request => {
    if (!object(request) || request.jsonrpc !== "2.0" || typeof request.method !== "string" ||
        (request.id != null && !["number", "string"].includes(typeof request.id))) {
      return error(null, -32600, "Invalid request");
    }
    const { id, method, params = {} } = request;
    if (id === undefined) return;
    const reply = result => ({ jsonrpc: "2.0", id, result });
    const invalid = () => error(id, -32602, "Invalid parameters");
    if (!object(params)) return invalid();
    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : "2025-03-26",
          capabilities: { tools: {} }, serverInfo: { name: "prooofs-mcp", version: "0.1.0" },
        });
      case "ping": return reply({});
      case "tools/list": return reply({ tools });
      case "tools/call": {
        const spec = tools.find(entry => entry.name === params.name);
        if (!spec) return invalid();
        const options = validate(spec.inputSchema, params.arguments === undefined ? {} : params.arguments);
        if (!options) return invalid();
        try {
          const data = spec.name === "get_build" ? await catalog.get(options) : await catalog.list(options);
          if (!data) return reply(failure("Build not found: " + options.id));
          return reply({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
        } catch {
          return reply(failure("Unable to load the build catalog."));
        }
      }
      default: return error(id, -32601, "Method not found");
    }
  };
}

// Count bytes before decoding so a chunk boundary can split a UTF-8 character.
async function* frames(input) {
  let buffer = Buffer.alloc(0);
  let length;
  let headers = false;
  for await (const chunk of input) {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length) {
      if (length !== undefined && !headers) {
        if (buffer.length < length) break;
        yield buffer.toString("utf8", 0, length);
        buffer = buffer.subarray(length);
        length = undefined;
        continue;
      }
      const end = buffer.indexOf(10);
      if (end < 0) break;
      const line = buffer.toString("utf8", 0, end).trim();
      buffer = buffer.subarray(end + 1);
      const match = /^Content-Length:\s*(\d+)$/i.exec(line);
      if (match && Number.isSafeInteger(Number(match[1]))) {
        length = Number(match[1]);
        headers = true;
      } else if (headers) {
        if (!line) headers = false;
      } else if (line) {
        yield line;
      }
    }
  }
  if (length !== undefined) yield "";
  else if (buffer.toString().trim()) yield buffer.toString();
}

export async function serve(input = process.stdin, output = process.stdout, handle = createHandler()) {
  for await (const frame of frames(input)) {
    let request;
    try {
      request = JSON.parse(frame);
    } catch {
      output.write(JSON.stringify(error(null, -32700, "Parse error")) + "\n");
      continue;
    }
    const response = await handle(request);
    if (response) output.write(JSON.stringify(response) + "\n");
  }
}
