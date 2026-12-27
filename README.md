# prooofs-mcp

Browse [prooofs.dev](https://prooofs.dev), see [what's trending in 24 hours](https://prooofs.dev/?sort=24h), or explore [Three.js builds](https://prooofs.dev/?view=threejs).

This read-only MCP server lets your assistant find GPT Astra and Claude Opus builds and link back to their original posts. It runs locally over stdio and reads the [public JSON feed](https://prooofs.dev/data/experiments.json).

## Connect a client

Once the package is published, install Node.js with npm and use `npx -y prooofs-mcp` as the launch command. Choose your client below.

### Claude Desktop

Merge this entry into `claude_desktop_config.json` and restart Claude Desktop.

```json
{
  "mcpServers": {
    "prooofs": {
      "command": "npx",
      "args": ["-y", "prooofs-mcp"]
    }
  }
}
```

### Claude Code

```sh
claude mcp add --transport stdio prooofs -- npx -y prooofs-mcp
```

### Cursor

Add the server to `.cursor/mcp.json` in your project.

```json
{
  "mcpServers": {
    "prooofs": {
      "command": "npx",
      "args": ["-y", "prooofs-mcp"]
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
      "args": ["-y", "prooofs-mcp"]
    }
  }
}
```

## Tools

- `list_builds` filters by `model` (`astra` or `opus`), `stack` and `category`. Choose `sort` from `popular`, `24h`, `7d`, `30d` or `recent`. Set `limit` to cap the result count and `lang` to select a language.
- `search_builds` finds builds matching a keyword `query`. For example, try `{"query":"shader","limit":5,"lang":"en"}`.
- `get_build` takes an `id` from a list or search result and an optional `lang`. It returns details including the title, model, stack and original post URL.

Language codes for `lang` are `en`, `ja`, `zh`, `ko`, `es` and `fr`.

Try asking “Find five shader builds and give me the original post for the first one.”

## Configuration

Leave `PROOOFS_DATA_URL` unset to use `https://prooofs.dev/data/experiments.json`. To use a trusted mirror with the same JSON structure, set this optional environment variable in the server process or supply `dataUrl` in Smithery. Use a public URL without credentials.

## License

[MIT](LICENSE)

[prooofs.dev](https://prooofs.dev) · [24-hour trends](https://prooofs.dev/?sort=24h) · [Three.js builds](https://prooofs.dev/?view=threejs)
