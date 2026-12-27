# prooofs-mcp

[![prooofs.dev MCP connector](https://glama.ai/mcp/connectors/dev.prooofs/prooofs-mcp/badges/score.svg)](https://glama.ai/mcp/connectors/dev.prooofs/prooofs-mcp)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-n-asuy-prooofs-mcp-0e77ae3a/badge.svg)](https://www.tensorblock.co/mcp/servers/github-n-asuy-prooofs-mcp-0e77ae3a)


Browse [prooofs.dev](https://prooofs.dev), see [what's trending in 24 hours](https://prooofs.dev/?sort=24h), or explore [Three.js builds](https://prooofs.dev/?view=threejs).

This read-only MCP server lets your assistant find GPT Astra and Claude Opus builds and link back to their original posts. Both connection options use the [public JSON feed](https://prooofs.dev/data/experiments.json).

## Remote connection (Streamable HTTP)

No local installation is required. Set your MCP client's server URL to `https://prooofs.dev/mcp`. In Claude Code, run

```sh
claude mcp add --transport http prooofs https://prooofs.dev/mcp
```

## Local connection (stdio)

With Node.js 20 or later and npm installed, use `npx -y github:n-asuy/prooofs-mcp`. After publication on npm, you can also use `npx -y prooofs-mcp` or replace `github:n-asuy/prooofs-mcp` with `prooofs-mcp` in the examples below.

### Claude Desktop

Merge this entry into `claude_desktop_config.json` and restart Claude Desktop.

```json
{
  "mcpServers": {
    "prooofs": {
      "command": "npx",
      "args": ["-y", "github:n-asuy/prooofs-mcp"]
    }
  }
}
```

### Claude Code

```sh
claude mcp add --transport stdio prooofs -- npx -y github:n-asuy/prooofs-mcp
```

### Cursor

Add the server to `.cursor/mcp.json` in your project.

```json
{
  "mcpServers": {
    "prooofs": {
      "command": "npx",
      "args": ["-y", "github:n-asuy/prooofs-mcp"]
    }
  }
}
```

### VS Code

Use `.vscode/mcp.json` in your workspace.

```json
{
  "servers": {
    "prooofs": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "github:n-asuy/prooofs-mcp"]
    }
  }
}
```

### Gemini CLI

```sh
gemini extensions install https://github.com/n-asuy/prooofs-mcp
```

## Inspector

Inspect the server's tool definitions and test live calls online via the [Glama MCP Connector](https://glama.ai/mcp/connectors/dev.prooofs/prooofs-mcp) or view the [connection guide](https://prooofs.dev/connect/).

## Tools

- `list_builds` filters by `model` (`astra` or `opus`), `stack` and `category`. Choose `sort` from `popular`, `24h`, `7d`, `30d` or `recent`. Set `limit` to cap the result count and `lang` to select a language.
- `search_builds` finds builds matching a keyword `query`. For example, try `{"query":"shader","limit":5,"lang":"en"}`.
- `get_build` takes an `id` from a list or search result and an optional `lang`. It returns details including the title, model, stack and original post URL.

Language codes for `lang` are `en`, `ja`, `zh`, `ko`, `es` and `fr`.

Try asking “Find five shader builds and give me the original post for the first one.”

## Local configuration

Leave `PROOOFS_DATA_URL` unset to use `https://prooofs.dev/data/experiments.json`. To use a trusted mirror with the same JSON structure, set this optional environment variable in the server process or supply `dataUrl` in Smithery. Use a public URL without credentials.

## License

[MIT](LICENSE)

[prooofs.dev](https://prooofs.dev) · [24-hour trends](https://prooofs.dev/?sort=24h) · [Three.js builds](https://prooofs.dev/?view=threejs)
