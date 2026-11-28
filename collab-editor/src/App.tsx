// src/App.tsx
import { useEffect, useState } from 'react';
import { CodeEditor } from './components/CodeEditor';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { getOrCreateRoomId, getUserProfile, saveUserName } from './utils/session';
import './App.css';

interface ActiveUser {
  clientId: number;
  name: string;
  color: string;
}

// Initialize room and Yjs connection outside component to avoid StrictMode socket resets
const roomId = getOrCreateRoomId();
const initialProfile = getUserProfile();

const doc = new Y.Doc();
const provider = new WebsocketProvider('ws://localhost:1234', roomId, doc, {
  disableBc: true,
});
const yText = doc.getText('codemirror');

function App() {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>(
    provider.wsconnected ? 'connected' : 'connecting'
  );
  const [userName, setUserName] = useState(initialProfile.name);
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleStatus = (event: { status: 'connected' | 'disconnected' | 'connecting' }) => {
      setStatus(event.status);
    };

    const handleSync = (isSynced: boolean) => {
      if (isSynced && yText.length === 0) {
        yText.insert(
          0,
          `// Room: ${roomId}\n// Share the URL to collaborate in real time!\n\nfunction greet(name) {\n  return "Hello, " + name + "!";\n}\n`
        );
      }
    };

    // Extract all active peers from Yjs awareness states
    const updateActiveUsers = () => {
      const states = provider.awareness.getStates();
      const users: ActiveUser[] = [];

      states.forEach((state, clientId) => {
        if (state.user) {
          users.push({
            clientId,
            name: state.user.name,
            color: state.user.color,
          });
        }
      });

      setActiveUsers(users);
    };

    provider.on('status', handleStatus);
    provider.on('sync', handleSync);
    provider.awareness.on('change', updateActiveUsers);

    if (provider.wsconnected) setStatus('connected');
    if (provider.synced) handleSync(true);
    updateActiveUsers();

    return () => {
      provider.off('status', handleStatus);
      provider.off('sync', handleSync);
      provider.awareness.off('change', updateActiveUsers);
    };
  }, []);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const updated = e.target.value;
    setUserName(updated);
    saveUserName(updated || 'Anonymous');
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleNewRoom = () => {
    // Navigating without ?room generates a fresh room ID
    window.location.href = window.location.pathname;
  };

  return (
    <div style={{ padding: '20px', maxWidth: '1200px', margin: '0 auto', fontFamily: 'sans-serif' }}>
      {/* Top Header Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          paddingBottom: '16px',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '22px' }}>Collaborative Code Editor</h1>
          <span style={{ fontSize: '13px', color: '#6b7280' }}>
            Room ID: <strong>{roomId}</strong>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Editable Display Name */}
          <input
            type="text"
            value={userName}
            onChange={handleNameChange}
            placeholder="Your name"
            style={{
              padding: '6px 10px',
              borderRadius: '6px',
              border: '1px solid #d1d5db',
              fontSize: '14px',
              width: '140px',
            }}
          />

          {/* Copy Invite Link */}
          <button
            onClick={handleCopyLink}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid #2563eb',
              backgroundColor: copied ? '#16a34a' : '#2563eb',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            {copied ? 'Copied!' : 'Copy Invite Link'}
          </button>

          {/* Create Fresh Room */}
          <button
            onClick={handleNewRoom}
            style={{
              padding: '6px 12px',
              borderRadius: '6px',
              border: '1px solid #d1d5db',
              backgroundColor: '#f9fafb',
              cursor: 'pointer',
              fontSize: '14px',
            }}
          >
            + New Room
          </button>

          {/* Connection Badge */}
          <span
            style={{
              padding: '5px 10px',
              borderRadius: '12px',
              fontSize: '13px',
              fontWeight: 600,
              backgroundColor: status === 'connected' ? '#dcfce7' : '#fee2e2',
              color: status === 'connected' ? '#166534' : '#991b1b',
            }}
          >
            ● {status}
          </span>
        </div>
      </div>

      {/* Active Collaborators Presence Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          margin: '14px 0',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ fontSize: '13px', color: '#6b7280' }}>
          Active ({activeUsers.length}):
        </span>
        {activeUsers.map((u) => (
          <span
            key={u.clientId}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '3px 10px',
              borderRadius: '999px',
              fontSize: '13px',
              backgroundColor: u.color + '22',
              border: `1px solid ${u.color}`,
              color: '#1f2937',
              fontWeight: u.clientId === doc.clientID ? 700 : 400,
            }}
          >
            <span
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: u.color,
              }}
            />
            {u.name} {u.clientId === doc.clientID ? '(You)' : ''}
          </span>
        ))}
      </div>

      {/* Main Editor */}
      <CodeEditor
        yText={yText}
        provider={provider}
        userName={userName || 'Anonymous'}
        userColor={initialProfile.color}
      />
    </div>
  );
}

export default App;