export function safeReturnTo(value: unknown): string {
  return typeof value === 'string' && /^\/e\/[A-Za-z0-9_-]{1,256}$/.test(value) ? value : '/';
}
