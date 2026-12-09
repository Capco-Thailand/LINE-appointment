import { Hono } from 'hono';

const app = new Hono<{ Variables: { requestId: string } }>();

app.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-ID', requestId);
  c.header('Cache-Control', 'private, no-store');
  await next();
});

app.get('/api/health', (c) => c.json({ data: { status: 'ok' } }));

app.notFound((c) =>
  c.json({
    error: {
      code: 'NOT_FOUND',
      message: 'ไม่พบรายการที่ขอ',
      requestId: c.get('requestId'),
      fields: {},
    },
  }, 404),
);

app.onError((_error, c) =>
  c.json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'เกิดข้อผิดพลาด กรุณาลองอีกครั้ง',
      requestId: c.get('requestId'),
      fields: {},
    },
  }, 500),
);

export default app;
