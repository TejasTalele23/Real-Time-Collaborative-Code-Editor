import http from 'http';
import { WebSocketServer } from 'ws';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, normalize } from 'node:path';

const require = createRequire(import.meta.url);
const Y = require('yjs');
const { setupWSConnection, setPersistence } = require('y-websocket/bin/utils');
const { LeveldbPersistence } = require('y-leveldb');

const ldb = new LeveldbPersistence('./yjs-storage');
const USE_DOCKER = process.env.USE_DOCKER === 'true';
const SERVER_SECRET = process.env.ROOM_SECRET || 'dev-secret-change-in-production-98765';
const ROOMS_META_FILE = './rooms-meta.json';

// --- 1. Room Registry & Password / Token Helpers ---
let roomsRegistry = {};
if (existsSync(ROOMS_META_FILE)) {
  try {
    roomsRegistry = JSON.parse(await readFile(ROOMS_META_FILE, 'utf8'));
  } catch {
    roomsRegistry = {};
  }
}

async function saveRegistry() {
  await writeFile(ROOMS_META_FILE, JSON.stringify(roomsRegistry, null, 2), 'utf8');
}

function hashPassword(pwd) {
  return crypto.createHmac('sha256', SERVER_SECRET).update(pwd).digest('hex');
}

function signRoomToken(roomId, role = 'edit') {
  const payload = Buffer.from(
    JSON.stringify({ roomId, role, exp: Date.now() + 7 * 24 * 60 * 60 * 1000 })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SERVER_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyRoomToken(token, expectedRoomId) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', SERVER_SECRET).update(payload).digest('base64url');
  if (sig !== expectedSig) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.roomId !== expectedRoomId || data.exp < Date.now()) return null;
    return data; // { roomId, role: 'edit' | 'view', exp }
  } catch {
    return null;
  }
}

// --- 2. Per-IP Rate Limiter ---
const rateBuckets = new Map();
function checkRateLimit(ip, bucketKey, maxPerMinute) {
  const key = `${ip}:${bucketKey}`;
  const now = Date.now();
  const windowMs = 60_000;
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxPerMinute) return false;
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

// --- 3. LevelDB Persistence ---
setPersistence({
  bindState: async (docName, ydoc) => {
    const persistedYdoc = await ldb.getYDoc(docName);
    const newUpdates = Y.encodeStateAsUpdate(ydoc);
    ldb.storeUpdate(docName, newUpdates);
    Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(persistedYdoc));

    ydoc.on('update', (update) => {
      ldb.storeUpdate(docName, update);
      if (roomsRegistry[docName]) {
        roomsRegistry[docName].updatedAt = new Date().toISOString();
      }
    });
  },
  writeState: async () => {
    await saveRegistry();
  },
});

// --- 4. Code Execution ---
function runProcess(cmd, args, cwd, stdin = '') {
  return new Promise((resolvePromise) => {
    const child = spawn(cmd, args, { cwd });
    let stdout = '';
    let stderr = '';
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, 5000);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 256 * 1024) stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < 256 * 1024) stderr += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolvePromise({
        exitCode: 1,
        output: err.code === 'ENOENT' ? `Runtime "${cmd}" not found on server PATH.` : err.message,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (killed) {
        resolvePromise({ exitCode: 1, output: 'Execution timed out (5000ms limit).' });
        return;
      }
      const combined = [stdout, stderr].filter(Boolean).join('\n').trim();
      resolvePromise({ exitCode: code ?? 0, output: combined || '(No output)' });
    });

    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

async function executeWorkspace({ entryFile, files, stdin }) {
  const dir = await mkdtemp(join(tmpdir(), 'collab-run-'));
  try {
    for (const [relPath, content] of Object.entries(files || {})) {
      const safeRel = normalize(relPath).replace(/^(\.\.(\/|\\|$))+/, '');
      const fullPath = resolve(dir, safeRel);
      if (!fullPath.startsWith(dir)) continue;
      await mkdir(dirname(fullPath), { recursive: true });
      await writeFile(fullPath, String(content), 'utf8');
    }

    const safeEntry = normalize(entryFile || '').replace(/^(\.\.(\/|\\|$))+/, '');
    const ext = safeEntry.split('.').pop()?.toLowerCase() || '';
    const isWin = process.platform === 'win32';
    const binOut = isWin ? 'app.exe' : './app';

    const runDocker = (image, shellCmd) =>
      runProcess(
        'docker',
        [
          'run', '--rm', '-i', '--network', 'none',
          '--memory=256m', '--cpus=0.5',
          '-v', `${dir}:/workspace`, '-w', '/workspace',
          image, 'sh', '-c', shellCmd,
        ],
        dir,
        stdin
      );

    switch (ext) {
      case 'py':
        return USE_DOCKER
          ? runDocker('python:3.12-alpine', `python "${safeEntry}"`)
          : runProcess(isWin ? 'python' : 'python3', [safeEntry], dir, stdin);
      case 'js':
      case 'mjs':
        return USE_DOCKER
          ? runDocker('node:22-alpine', `node "${safeEntry}"`)
          : runProcess('node', [safeEntry], dir, stdin);
      case 'ts':
        return USE_DOCKER
          ? runDocker('node:22-alpine', `node --experimental-strip-types "${safeEntry}"`)
          : runProcess('node', ['--experimental-strip-types', safeEntry], dir, stdin);
      case 'c': {
        if (USE_DOCKER) return runDocker('gcc:14', `gcc "${safeEntry}" -O2 -o app && ./app`);
        const comp = await runProcess('gcc', [safeEntry, '-O2', '-o', 'app'], dir);
        return comp.exitCode !== 0
          ? { exitCode: 1, output: `Compilation Error:\n${comp.output}` }
          : runProcess(binOut, [], dir, stdin);
      }
      case 'cpp':
      case 'cc':
      case 'cxx': {
        if (USE_DOCKER) return runDocker('gcc:14', `g++ "${safeEntry}" -O2 -std=c++20 -o app && ./app`);
        const comp = await runProcess('g++', [safeEntry, '-O2', '-std=c++20', '-o', 'app'], dir);
        return comp.exitCode !== 0
          ? { exitCode: 1, output: `Compilation Error:\n${comp.output}` }
          : runProcess(binOut, [], dir, stdin);
      }
      case 'java':
        return USE_DOCKER
          ? runDocker('eclipse-temurin:21-jdk', `java "${safeEntry}"`)
          : runProcess('java', [safeEntry], dir, stdin);
      case 'go':
        return USE_DOCKER
          ? runDocker('golang:1.23-alpine', `go run "${safeEntry}"`)
          : runProcess('go', ['run', safeEntry], dir, stdin);
      case 'rs': {
        if (USE_DOCKER) return runDocker('rust:1.82-slim', `rustc "${safeEntry}" -O -o app && ./app`);
        const comp = await runProcess('rustc', [safeEntry, '-O', '-o', 'app'], dir);
        return comp.exitCode !== 0
          ? { exitCode: 1, output: `Compilation Error:\n${comp.output}` }
          : runProcess(binOut, [], dir, stdin);
      }
      case 'rb':
        return USE_DOCKER
          ? runDocker('ruby:3.3-alpine', `ruby "${safeEntry}"`)
          : runProcess('ruby', [safeEntry], dir, stdin);
      case 'php':
        return USE_DOCKER
          ? runDocker('php:8.3-cli-alpine', `php "${safeEntry}"`)
          : runProcess('php', [safeEntry], dir, stdin);
      case 'sh':
        return USE_DOCKER
          ? runDocker('alpine:latest', `sh "${safeEntry}"`)
          : runProcess('sh', [safeEntry], dir, stdin);
      default:
        return { exitCode: 1, output: `Execution is not configured for ".${ext}" files.` };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// --- 5. AI Pair Programmer ---
async function handleAiRequest({ prompt, fileName, code, consoleOutput }) {
  const apiKey = process.env.OPENAI_API_KEY;
  const baseUrl = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!apiKey) {
    return {
      reply:
        `[AI Offline Mode — Configure OPENAI_API_KEY on the server]\n\n` +
        `Diagnostics for ${fileName}: ${code.split('\n').length} lines.\nPrompt: "${prompt}"`,
      suggestedCode: null,
    };
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are an expert pair-programming assistant inside a collaborative IDE. Be concise. ' +
            'If asked to fix or refactor code, provide a brief explanation and the full updated file in a single ``` code block.',
        },
        {
          role: 'user',
          content: `File: ${fileName}\nConsole:\n${consoleOutput || '(none)'}\n\nCode:\n\`\`\`\n${code}\n\`\`\`\n\nRequest: ${prompt}`,
        },
      ],
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    throw new Error(`LLM API Error (${response.status}): ${await response.text()}`);
  }

  const data = await response.json();
  const reply = data.choices?.[0]?.message?.content || 'No response.';
  const codeBlockMatch = reply.match(/```[a-zA-Z0-9_-]*\n([\s\S]*?)```/);
  return { reply, suggestedCode: codeBlockMatch ? codeBlockMatch[1] : null };
}

// --- 6. HTTP API Server ---
function readJsonBody(req) {
  return new Promise((resolvePromise, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolvePromise(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const clientIp = req.socket.remoteAddress || 'unknown';
  const parsedUrl = new URL(req.url, `http://${req.headers.host}`);

  // Health & Metrics Endpoint
  if (req.method === 'GET' && parsedUrl.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        status: 'ok',
        activeSockets: wss.clients.size,
        trackedRooms: Object.keys(roomsRegistry).length,
        uptimeSeconds: Math.floor(process.uptime()),
      })
    );
    return;
  }

  // Create or Register a Room with Signed Edit & View Tokens
  if (req.method === 'POST' && parsedUrl.pathname === '/api/rooms') {
    try {
      const { roomId, title, owner, password } = await readJsonBody(req);
      const id = (roomId || crypto.randomUUID().slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, '');

      if (!roomsRegistry[id]) {
        roomsRegistry[id] = {
          roomId: id,
          title: title || `Workspace ${id}`,
          owner: owner || 'Anonymous',
          passwordHash: password ? hashPassword(password) : null,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        await saveRegistry();
      }

      const meta = roomsRegistry[id];
      if (meta.passwordHash && (!password || hashPassword(password) !== meta.passwordHash)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Password required', requiresPassword: true, title: meta.title }));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          roomId: id,
          title: meta.title,
          hasPassword: Boolean(meta.passwordHash),
          editToken: signRoomToken(id, 'edit'),
          viewToken: signRoomToken(id, 'view'),
        })
      );
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  // Execute Code (Rate-limited: 15 runs/min per IP)
  if (req.method === 'POST' && parsedUrl.pathname === '/api/execute') {
    if (!checkRateLimit(clientIp, 'execute', 15)) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ output: 'Rate limit exceeded (max 15 runs per minute).' }));
      return;
    }
    try {
      const payload = await readJsonBody(req);
      const result = await executeWorkspace(payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ output: result.output }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ output: `Server Error: ${err.message}` }));
    }
    return;
  }

  // AI Pair Programmer (Rate-limited: 10 prompts/min per IP)
  if (req.method === 'POST' && parsedUrl.pathname === '/api/ai') {
    if (!checkRateLimit(clientIp, 'ai', 10)) {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'AI rate limit exceeded (max 10 requests per minute).' }));
      return;
    }
    try {
      const payload = await readJsonBody(req);
      const aiResult = await handleAiRequest(payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(aiResult));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end(`CollabIDE Production Server Running (Docker: ${USE_DOCKER})\n`);
});

// --- 7. WebSocket Server with Token Verification & Server-Side Read-Only Enforcement ---
const wss = new WebSocketServer({ server });

wss.on('connection', (conn, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const roomId = url.pathname.replace(/^\//, '');
  const token = url.searchParams.get('token');

  const verified = verifyRoomToken(token, roomId);
  const meta = roomsRegistry[roomId];

  // If room is password-protected, require a valid signed token
  if (meta?.passwordHash && !verified) {
    conn.close(4001, 'Unauthorized: valid room token required');
    return;
  }

  const role = verified?.role || (url.searchParams.get('mode') === 'view' ? 'view' : 'edit');

  // Server-side read-only enforcement: block Yjs SyncStep2 (subtype 1) and Update (subtype 2) frames
  if (role === 'view') {
    const originalOn = conn.on.bind(conn);
    conn.on = (event, listener) => {
      if (event === 'message') {
        return originalOn('message', (data, isBinary) => {
          const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
          // Yjs protocol: byte 0 = messageSync (0), byte 1 = syncStep2 (1) or syncUpdate (2)
          if (buf.length >= 2 && buf[0] === 0 && (buf[1] === 1 || buf[1] === 2)) {
            return; // Silently drop write mutations from read-only spectators
          }
          listener(data, isBinary);
        });
      }
      return originalOn(event, listener);
    };
  }

  // Strip query string so y-websocket uses clean roomId as the docName
  req.url = `/${roomId}`;
  console.log(`Client connected to room: /${roomId} [role=${role}]`);
  setupWSConnection(conn, req, { gc: true });
});

const PORT = process.env.PORT || 1234;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on http://localhost:${PORT} (Docker mode: ${USE_DOCKER})`);
});