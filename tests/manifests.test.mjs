import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const path = file => new URL('../' + file, import.meta.url);
const read = file => readFileSync(path(file), 'utf8');
const server = JSON.parse(read('server.json'));
const [pkg] = server.packages;
const readme = read('README.md');
const site = 'https://prooofs.dev';

test('registry identity and description', () => {
  assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
  assert.match(server.name, /^[a-z][a-z0-9-]*(?:\.[a-z0-9-]+)+\/prooofs-mcp$/);
  assert.equal(server.name, 'dev.prooofs/prooofs-mcp');
  assert.equal(server.title, 'prooofs.dev');
  assert.equal(server.websiteUrl, site);
  assert.equal(server.version, '0.1.0');
  assert.match(server.description, /[a-z]/i);
  assert.ok([...server.description].length <= 100);
  assert.equal(server.repository.source, 'github');
  assert.match(server.repository.url, /^https:\/\/github\.com\/[\w-]+\/prooofs-mcp$/);
});

test('one npm package over stdio with an optional feed override', () => {
  assert.equal(server.packages.length, 1);
  assert.equal(pkg.registryType, 'npm');
  assert.equal(pkg.identifier, 'prooofs-mcp');
  assert.equal(pkg.version, server.version);
  assert.deepEqual(pkg.transport, { type: 'stdio' });
  assert.equal(pkg.environmentVariables.length, 1);
  const [feed] = pkg.environmentVariables;
  assert.equal(feed.name, 'PROOOFS_DATA_URL');
  assert.equal(feed.isRequired, false);
  assert.equal(feed.isSecret, false);
});

if (existsSync(path('package.json'))) {
  test('npm metadata matches the registry', () => {
    const manifest = JSON.parse(read('package.json'));
    assert.equal(manifest.mcpName, server.name);
    assert.equal(manifest.version, server.version);
    assert.equal(manifest.homepage, server.websiteUrl);
    assert.equal(manifest.name, pkg.identifier);
  });
}

test('Smithery stdio launch and optional dataUrl mapping', () => {
  const yaml = read('smithery.yaml');
  assert.match(yaml, /^startCommand:\n  type: stdio\n  configSchema:\n    type: object\n    properties:\n      dataUrl:\n        type: string\n/);
  assert.doesNotMatch(yaml, /^\s*required:/m);
  assert.match(yaml, /^  commandFunction: \|-\n    \(config\) => \(\{\n      command: "node",\n      args: \["bin\/prooofs-mcp\.mjs"\],\n      env: config\.dataUrl \? \{ PROOOFS_DATA_URL: config\.dataUrl \} : \{\}\n    \}\)\s*$/m);
});

test('Glama ownership metadata', () => {
  const glama = JSON.parse(read('glama.json'));
  assert.equal(glama.$schema, 'https://glama.ai/mcp/schemas/server.json');
  assert.equal(glama.maintainers.length, 1);
  assert.match(glama.maintainers[0], /^[\w-]+$/);
});

test('MIT license and attribution', () => {
  const license = read('LICENSE');
  assert.match(license, /^MIT License\n\nCopyright \(c\) 2026 prooofs\.dev/);
  assert.ok(license.includes('Permission is hereby granted, free of charge'));
  assert.ok(license.includes('THE SOFTWARE IS PROVIDED "AS IS"'));
});

test('README navigation, tools and supported terminology', () => {
  for (const section of [readme.split('## ')[0], readme.trim().split('\n').at(-1)]) {
    for (const suffix of ['', '/?sort=24h', '/?view=threejs']) {
      assert.ok(section.includes('](' + site + suffix + ')'), suffix || site);
    }
  }
  for (const token of ['list_builds', 'search_builds', 'get_build', 'PROOOFS_DATA_URL',
    'model', 'stack', 'category', 'sort', 'popular', '24h', '7d', '30d', 'recent',
    'lang', 'en', 'ja', 'zh', 'ko', 'es', 'fr', 'limit', 'query', 'id']) {
    assert.ok(readme.includes('`' + token + '`'), token);
  }
  assert.doesNotMatch(readme, /\b(?:compare|about|source[\s_-]+notes?|summary|likes?)\b|[♥❤]|いいね/iu);
});

test('client examples launch the npm executable', () => {
  assert.match(readme, /claude mcp add --transport stdio prooofs -- npx -y prooofs-mcp/);
  for (const client of ['Claude Desktop', 'Cursor', 'VS Code']) {
    const section = readme.split('### ' + client + '\n')[1].split('### ')[0];
    const config = JSON.parse(section.split('```json')[1].split('```')[0]);
    const entry = client === 'VS Code' ? config.servers.prooofs : config.mcpServers.prooofs;
    assert.equal(entry.command, 'npx');
    assert.deepEqual(entry.args, ['-y', 'prooofs-mcp']);
  }
});

test('no em dash in any publication file or this test', () => {
  for (const file of ['server.json', 'smithery.yaml', 'glama.json', 'LICENSE',
    'README.md', 'tests/manifests.test.mjs']) {
    assert.doesNotMatch(read(file), /\u2014/u, file);
  }
});
