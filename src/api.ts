// A tiny REST API: CRUD of tasks, kept in memory.
// Part 2: every request now needs a Bearer token.
import express from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';

type Task = { id: string; title: string; done: boolean };

// The token comes from the environment (.env), never from the code.
const API_TOKEN = process.env.API_TOKEN ?? '';
if (!API_TOKEN) {
  console.error('API_TOKEN is not set. Copy .env.example to .env and set a token.');
  process.exit(1);
}

// Constant-time comparison, so response time doesn't leak the token.
function isValidToken(candidate: string): boolean {
  const a = Buffer.from(candidate);
  const b = Buffer.from(API_TOKEN);
  return a.length === b.length && timingSafeEqual(a, b);
}

const tasks = new Map<string, Task>();
const app = express();
app.use(express.json());

// Auth middleware: no valid "Authorization: Bearer <token>" -> 401.
app.use((req, res, next) => {
  const header = req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!isValidToken(token)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
});

// List
app.get('/tasks', (_req, res) => {
  res.json([...tasks.values()]);
});

// Read one
app.get('/tasks/:id', (req, res) => {
  const task = tasks.get(req.params.id);
  if (!task) { res.status(404).json({ error: 'Task not found' }); return; }
  res.json(task);
});

// Create
app.post('/tasks', (req, res) => {
  const title = req.body?.title;
  if (typeof title !== 'string' || !title.trim()) {
    res.status(400).json({ error: 'title is required' });
    return;
  }
  const task: Task = { id: randomUUID(), title: title.trim(), done: false };
  tasks.set(task.id, task);
  res.status(201).json(task);
});

// Update (partial)
app.put('/tasks/:id', (req, res) => {
  const task = tasks.get(req.params.id);
  if (!task) { res.status(404).json({ error: 'Task not found' }); return; }
  const { title, done } = req.body ?? {};
  if (typeof title === 'string' && title.trim()) task.title = title.trim();
  if (typeof done === 'boolean') task.done = done;
  res.json(task);
});

// Delete
app.delete('/tasks/:id', (req, res) => {
  if (!tasks.delete(req.params.id)) {
    res.status(404).json({ error: 'Task not found' });
    return;
  }
  res.status(204).end();
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`REST API running on http://localhost:${port}`);
});
