/**
 * ============================================================
 *  AI Chatbot — Node.js Backend
 *  Serves index.html and streams NVIDIA Qwen API responses
 * ============================================================
 */

import express from 'express';
import axios from 'axios';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// Pre-load the HTML once at startup
const HTML = readFileSync(join(__dirname, 'index.html'), 'utf8');

// ── NVIDIA Qwen config ───────────────────────────────────────
const NVIDIA_API_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_API_KEY = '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';
const AI_MODEL = 'qwen/qwen3.5-122b-a10b';

app.use(express.json());

// ── POST /api/chat — stream NVIDIA Qwen tokens to client ────
app.post('/api/chat', async (req, res) => {
  const { messages } = req.body;
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'messages array is required.' });
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const payload = {
    model: AI_MODEL, messages,
    max_tokens: 16384, temperature: 0.60, top_p: 0.95, stream: true,
    chat_template_kwargs: { enable_thinking: true }
  };

  try {
    const upstream = await axios.post(NVIDIA_API_URL, payload, {
      headers: { Authorization: `Bearer ${NVIDIA_API_KEY}`, Accept: 'text/event-stream' },
      responseType: 'stream'
    });

    let buffer = '';
    upstream.data.on('data', chunk => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (jsonStr === '[DONE]') { res.write('data: [DONE]\n\n'); return; }
        try {
          const parsed = JSON.parse(jsonStr);
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) res.write(`data: ${JSON.stringify({ delta })}\n\n`);
        } catch (_) { }
      }
    });
    upstream.data.on('end', () => { res.write('data: [DONE]\n\n'); res.end(); });
    upstream.data.on('error', err => {
      res.write(`data: ${JSON.stringify({ error: 'Stream error.' })}\n\n`);
      res.end();
    });
  } catch (err) {
    const status = err.response?.status || 500;
    const message = err.message || 'Unknown error';
    console.error(`NVIDIA API error [${status}]:`, message);
    res.write(`data: ${JSON.stringify({ error: `AI error (${status}): ${message}` })}\n\n`);
    res.end();
  }
});

// ── GET / — serve the frontend ───────────────────────────────
app.get('/', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(HTML);
});

app.listen(PORT, () => {
  console.log(`\n  🤖  AI Chatbot running → http://localhost:${PORT}\n`);
});
