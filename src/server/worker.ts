import { Hono } from 'hono';

const app = new Hono();
app.get('/api/health', (c) => c.json({ data: { status: 'ok' } }));

export default app;
