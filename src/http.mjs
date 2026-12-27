import { createHandler } from "./server.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id",
};

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function createHttpHandler(handler = createHandler()) {
  return async request => {
    if (request.method === "OPTIONS" || request.method === "DELETE") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { ...cors, Allow: "POST, DELETE, OPTIONS" } });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
    }

    const batch = Array.isArray(body);
    if (batch && !body.length) {
      return json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }, 400);
    }
    const replies = [];
    for (const message of batch ? body : [body]) {
      const reply = await handler(message);
      if (reply !== undefined) replies.push(reply);
    }
    if (!replies.length) return new Response(null, { status: 202, headers: cors });
    return json(batch ? replies : replies[0]);
  };
}
