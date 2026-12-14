// Перевірка стану контейнера (HEALTHCHECK): код 0 – працює, 1 – ні
const port = process.env.PORT ?? 3000;
try {
  const res = await fetch(`http://127.0.0.1:${port}/api/ready`, { signal: AbortSignal.timeout(2000) });
  process.exit(res.ok ? 0 : 1);
} catch {
  process.exit(1);
}
