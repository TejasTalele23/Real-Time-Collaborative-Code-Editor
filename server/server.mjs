import http from 'http';
import { WebSocketServer } from 'ws';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Works across y-websocket v1.x (resolves package subpath cleanly)
let setupWSConnection;
try {
  ({ setupWSConnection } = require('y-websocket/bin/utils'));
} catch {
  // Fallback if using y-websocket v2/v3 where bin/utils was moved to @y/websocket-server
  ({ setupWSConnection } = require('@y/websocket-server/utils'));
}

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('✅ Yjs WebSocket Server is running!\n');
});

const wss = new WebSocketServer({ server });

wss.on('connection', (conn, req) => {
  // req.url shows the room name (e.g., "/my-awesome-room")
  const roomName = req.url?.slice(1) || 'default';
  console.log(`✅ Client connected to room: "${roomName}" | Total clients: ${wss.clients.size}`);

  conn.on('close', () => {
    console.log(`❌ Client disconnected from "${roomName}" | Total clients: ${wss.clients.size}`);
  });

  setupWSConnection(conn, req, { gc: true });
});

const PORT = 1234;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server is listening on http://localhost:${PORT}`);
});