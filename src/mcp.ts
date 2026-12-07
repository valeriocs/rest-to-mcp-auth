// MCP server that wraps the REST API.
// Part 2: the API requires a token. The MCP server holds it and adds it
// to every request. The token is NOT a tool argument, so the AI agent
// never sees it, can't leak it in a reply, and can't be tricked into
// sending it somewhere else.
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const API_URL = process.env.API_URL ?? 'http://localhost:3000';
const API_TOKEN = process.env.API_TOKEN ?? '';
if (!API_TOKEN) {
  // stdout belongs to the protocol: log to stderr.
  console.error('API_TOKEN is not set for the MCP server.');
  process.exit(1);
}

// Small helper to call the REST API, always authenticated.
async function api(path: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_TOKEN}`,
      ...init.headers,
    },
  });
  if (res.status === 401) {
    // Tell the agent what happened, without revealing anything about the token.
    throw new Error('The API rejected the credentials configured for this MCP server.');
  }
  const body = res.status === 204 ? { deleted: true } : await res.json();
  if (!res.ok) {
    const message = (body as { error?: string })?.error ?? `HTTP ${res.status}`;
    throw new Error(message);
  }
  return body;
}

// Turns any result (or error) into the format MCP expects.
async function run(fn: () => Promise<unknown>) {
  try {
    const data = await fn();
    return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { content: [{ type: 'text' as const, text: `Error: ${message}` }], isError: true };
  }
}

function createServer(): McpServer {
  const server = new McpServer({ name: 'tasks-mcp', version: '2.0.0' });

  // GET /tasks
  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description: 'List all tasks with their id, title and status.',
      annotations: { readOnlyHint: true },
    },
    async () => run(() => api('/tasks')),
  );

  // GET /tasks/:id
  server.registerTool(
    'get_task',
    {
      title: 'Get task',
      description: 'Get a single task by its id.',
      inputSchema: z.object({ id: z.string().describe('Task id') }),
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => run(() => api(`/tasks/${encodeURIComponent(id)}`)),
  );

  // POST /tasks
  server.registerTool(
    'create_task',
    {
      title: 'Create task',
      description: 'Create a new task. Returns the created task with its id.',
      inputSchema: z.object({ title: z.string().min(1).describe('What needs to be done') }),
    },
    async ({ title }) => run(() => api('/tasks', { method: 'POST', body: JSON.stringify({ title }) })),
  );

  // PUT /tasks/:id
  server.registerTool(
    'update_task',
    {
      title: 'Update task',
      description: 'Change the title of a task and/or mark it as done or not done.',
      inputSchema: z.object({
        id: z.string().describe('Task id'),
        title: z.string().min(1).optional().describe('New title'),
        done: z.boolean().optional().describe('true = done, false = not done'),
      }),
      annotations: { idempotentHint: true },
    },
    async ({ id, title, done }) =>
      run(() =>
        api(`/tasks/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: JSON.stringify({ title, done }),
        }),
      ),
  );

  // DELETE /tasks/:id
  server.registerTool(
    'delete_task',
    {
      title: 'Delete task',
      description: 'Permanently delete a task by its id.',
      inputSchema: z.object({ id: z.string().describe('Task id') }),
      annotations: { destructiveHint: true },
    },
    async ({ id }) => run(() => api(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' })),
  );

  return server;
}

// stdio: the AI client (Claude Desktop, Claude Code, Cursor...) starts this
// process and talks to it over stdin/stdout. Never use console.log here:
// stdout carries the protocol. Log with console.error instead.
void serveStdio(createServer);
