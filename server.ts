import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBenchmarkInput } from './src/metrics.ts';
import { runBenchmark } from './src/runner.ts';
import { SOURCE_FILES } from './src/sources.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

let benchmarkRunning = false;

app.use(express.json());
app.use(express.static(PUBLIC_DIR));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/sources', (_req, res) => {
  res.json({ sources: SOURCE_FILES });
});

app.post('/api/run', async (req, res) => {
  const validated = validateBenchmarkInput(req.body?.n, req.body?.repeats);
  if (!validated.ok) {
    res.status(400).json({ error: validated.error });
    return;
  }

  if (benchmarkRunning) {
    res.status(409).json({ error: 'A benchmark is already running.' });
    return;
  }

  benchmarkRunning = true;
  try {
    const data = await runBenchmark(validated.n, validated.repeats);
    res.status(200).json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected benchmark error';
    res.status(500).json({ error: message });
  } finally {
    benchmarkRunning = false;
  }
});

app.get('/', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`OS Project benchmark dashboard listening on http://${HOST}:${PORT}`);
});
