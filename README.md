# REST → MCP, Part 2: authentication

In [Part 1](https://github.com/valeriocs/rest-to-mcp-crud) we turned a REST CRUD into an MCP server with 5 tools. But the API was wide open.

In Part 2 the API requires a **Bearer token**, and the question becomes: *who holds the token?*

**Answer: the MCP server, never the agent.**

```
 AI agent ──MCP──▶ src/mcp.ts ──HTTP + Bearer token──▶ src/api.ts
 (no token)        (reads API_TOKEN         (rejects any request
                    from the environment)    without a valid token)
```

The token is **not** a tool argument. The model never sees it, so it can't:

- leak it in a reply or a log the user shares
- be tricked by a prompt injection into sending it somewhere else
- "decide" to use a different credential

## What changed from Part 1

| File            | Change                                                                 |
| --------------- | ---------------------------------------------------------------------- |
| `src/api.ts`    | Auth middleware: no valid `Authorization: Bearer <token>` → `401`      |
| `src/mcp.ts`    | Reads `API_TOKEN` from the environment and adds it to every request    |
| `.env.example`  | Template for the token (the real `.env` is in `.gitignore`)            |

The 5 tools are exactly the same. Auth is invisible to the agent.

## Run it

Requires Node.js 20.12+ (for `--env-file`).

```bash
npm install
cp .env.example .env        # then set API_TOKEN to a long random value
```

Generate a token:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

```bash
# Terminal 1: REST API on http://localhost:3000
npm run api

# Terminal 2: test the MCP server in the MCP Inspector
npm run inspect
```

Try it without the token, too:

```bash
curl -i http://localhost:3000/tasks
# HTTP/1.1 401 Unauthorized
```

## Connect it to an AI client

The token goes in the client's **environment config**, not in the prompt.

**Claude Code**

```bash
claude mcp add tasks \
  -e API_URL=http://localhost:3000 \
  -e API_TOKEN=your-token-here \
  -- npx tsx /absolute/path/rest-to-mcp-auth/src/mcp.ts
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "tasks": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/rest-to-mcp-auth/src/mcp.ts"],
      "env": {
        "API_URL": "http://localhost:3000",
        "API_TOKEN": "your-token-here"
      }
    }
  }
}
```

## Worth noticing in the code

- **The secret lives in the environment, not in code or prompts.** `.env` is git-ignored; `.env.example` documents what's needed.
- **Constant-time comparison.** `timingSafeEqual` avoids leaking the token through response timing.
- **Fail fast.** Both processes refuse to start without `API_TOKEN`.
- **Helpful but safe errors.** A `401` becomes a clear message for the agent ("the API rejected the credentials") without exposing anything about the token.

## Limits of this example

This is a **single shared token**, which is fine for a local/internal tool. It does not identify *which user* is acting. Per-user identity (OAuth) and running the MCP server over HTTP instead of stdio come in the next parts.

## Series

1. [REST → MCP: a CRUD in 5 tools](https://github.com/valeriocs/rest-to-mcp-crud)
2. **Authentication: the agent never sees the token** (this repo)
3. Coming next: MCP over HTTP

## Stack

TypeScript · Express · [MCP TypeScript SDK v2](https://ts.sdk.modelcontextprotocol.io/v2/) · Zod

## License

MIT
