import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Mic,
  MicOff,
  PhoneOff,
  Download,
  Share2,
  Eye,
  Plus,
  Pencil,
  Trash2,
  Sparkles,
  MessageSquare,
  History,
  Send,
  RotateCcw,
  FolderGit2,
  FolderKanban,
  Terminal,
  Check,
  Radio,
  Code2,
  Lock,
  PanelLeft,
  PanelRight,
} from 'lucide-react';
import { CodeEditor, type CodeEditorHandle } from './components/CodeEditor';
import { WorkspaceDashboard } from './components/WorkspaceDashboard';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import {
  getRoomConfig,
  buildShareUrl,
  getUserProfile,
  saveUserName,
} from './utils/session';
import { runJavaScriptSandboxed } from './utils/runner';
import {
  exportWorkspaceAsZip,
  fetchGitHubGistFiles,
  buildHtmlPreviewDoc,
} from './utils/workspaceTools';
import {
  STARTER_TEMPLATES,
  recordRecentRoom,
  type ProjectTemplate,
} from './utils/templates';
import { AwarenessVoiceHuddle } from './utils/webrtcHuddle';
import './App.css';

interface ActiveUser {
  clientId: number;
  name: string;
  color: string;
  activeFile?: string;
  inVoice?: boolean;
  isMuted?: boolean;
}

interface Snapshot {
  id: string;
  label: string;
  fileName: string;
  content: string;
  author: string;
  timestamp: string;
}

interface ChatMessage {
  id: string;
  sender: string;
  color: string;
  text: string;
  time: string;
}

const BADGE_COLORS: Record<string, string> = {
  py: '#38bdf8',
  js: '#facc15',
  ts: '#3b82f6',
  tsx: '#3b82f6',
  jsx: '#facc15',
  cpp: '#a855f7',
  c: '#818cf8',
  java: '#f97316',
  go: '#22d3ee',
  rs: '#fb7185',
  html: '#fb923c',
  css: '#34d399',
  json: '#a3e635',
  md: '#cbd5e1',
  sql: '#f472b6',
  rb: '#f43f5e',
  php: '#a78bfa',
  sh: '#4ade80',
};

const getFileBadge = (fileName: string) => {
  const ext = fileName.split('.').pop()?.toLowerCase() || 'txt';
  return {
    tag: ext.slice(0, 4).toUpperCase(),
    color: BADGE_COLORS[ext] || '#94a3b8',
  };
};

const { roomId, isReadOnly, urlToken } = getRoomConfig();
const initialProfile = getUserProfile();
const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:1234';
const API_URL = WS_URL.replace(/^ws/, 'http');

const doc = new Y.Doc();
const provider = new WebsocketProvider(WS_URL, roomId, doc, {
  disableBc: true,
  connect: false,
});

const yFiles = doc.getMap<Y.Text>('files');
const yMeta = doc.getMap<unknown>('meta');
const ySnapshots = doc.getArray<Snapshot>('snapshots');
const yMessages = doc.getArray<ChatMessage>('messages');

function App() {
  const editorHandleRef = useRef<CodeEditorHandle>(null);
  const voiceRef = useRef<AwarenessVoiceHuddle | null>(null);

  const [status, setStatus] = useState<'connecting' | 'connected' | 'disconnected'>(
    provider.wsconnected ? 'connected' : 'connecting'
  );
  const [userName, setUserName] = useState(initialProfile.name);
  const [activeUsers, setActiveUsers] = useState<ActiveUser[]>([]);
  const [followingClientId, setFollowingClientId] = useState<number | null>(null);
  const [copiedType, setCopiedType] = useState<'edit' | 'view' | null>(null);

  // Responsive drawer states
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  // Dashboard, Room Metadata & Signed Tokens
  const [showDashboard, setShowDashboard] = useState(false);
  const [roomTitle, setRoomTitle] = useState(`Workspace ${roomId}`);
  const [tokens, setTokens] = useState<{ editToken?: string; viewToken?: string }>({
    editToken: !isReadOnly ? urlToken : undefined,
    viewToken: isReadOnly ? urlToken : undefined,
  });

  // WebRTC Voice Huddle
  const [inVoice, setInVoice] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  // Multi-File Workspace & Live HTML Preview
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [activeFile, setActiveFile] = useState<string>('main.js');
  const [detectedLanguage, setDetectedLanguage] = useState<string>('JavaScript');
  const [newFileName, setNewFileName] = useState('');
  const [showLivePreview, setShowLivePreview] = useState(true);
  const [previewSrcDoc, setPreviewSrcDoc] = useState('');

  // Execution & stdin
  const [stdinInput, setStdinInput] = useState('');
  const [output, setOutput] = useState<string[]>([
    'Ready — press Run to execute JS, TS, Python, C, C++, Java, Go, Rust, Ruby, PHP, or Shell.',
  ]);
  const [isRunning, setIsRunning] = useState(false);

  // Right Inspector Tabs
  const [rightTab, setRightTab] = useState<'chat' | 'ai' | 'history'>('chat');
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');

  // AI Pair Programmer
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiReply, setAiReply] = useState(
    'Ask AI to explain code, diagnose console errors, or generate clean refactors.'
  );
  const [aiSuggestedCode, setAiSuggestedCode] = useState<string | null>(null);
  const [isAiLoading, setIsAiLoading] = useState(false);

  const activeYText = yFiles.get(activeFile);
  const isHtmlPreviewActive = activeFile.endsWith('.html') && showLivePreview;

  // Keep browser tab title synced to roomId
  useEffect(() => {
    document.title = roomId;
  }, []);

  // 1. Authenticate Room & Connect WebSocket
  useEffect(() => {
    let cancelled = false;

    async function initRoomAuth(passwordAttempt = '') {
      try {
        const res = await fetch(`${API_URL}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomId,
            owner: initialProfile.name,
            password: passwordAttempt || undefined,
          }),
        });
        const data = await res.json();

        if (res.status === 401 && data.requiresPassword && !urlToken) {
          const pwd = window.prompt(
            `Room "${data.title || roomId}" is password-protected. Enter password:`
          );
          if (pwd !== null && !cancelled) {
            return initRoomAuth(pwd);
          }
          return;
        }

        if (!cancelled) {
          const activeToken = urlToken || (isReadOnly ? data.viewToken : data.editToken);
          setRoomTitle(data.title || `Workspace ${roomId}`);
          setTokens({ editToken: data.editToken, viewToken: data.viewToken });

          provider.params = {
            ...(activeToken ? { token: activeToken } : {}),
            ...(isReadOnly ? { mode: 'view' } : {}),
          };
          provider.connect();

          recordRecentRoom({
            roomId,
            title: data.title || `Workspace ${roomId}`,
            lastVisited: new Date().toLocaleDateString(),
            role: isReadOnly ? 'view' : 'edit',
          });
        }
      } catch {
        if (!cancelled) {
          provider.connect();
        }
      }
    }

    initRoomAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Initialize WebRTC Voice Huddle
  useEffect(() => {
    const huddle = new AwarenessVoiceHuddle(provider);
    voiceRef.current = huddle;
    return () => huddle.destroy();
  }, []);

  // 3. Live HTML/CSS/JS Preview Listener
  useEffect(() => {
    if (!activeFile.endsWith('.html')) return;

    const refreshPreview = () => {
      setPreviewSrcDoc(buildHtmlPreviewDoc(activeFile, yFiles));
    };

    refreshPreview();
    const observers: Array<() => void> = [];
    yFiles.forEach((yText) => {
      yText.observe(refreshPreview);
      observers.push(() => yText.unobserve(refreshPreview));
    });

    return () => observers.forEach((cleanup) => cleanup());
  }, [activeFile, fileNames]);

  // 4. Yjs CRDT & Awareness Sync Listeners
  useEffect(() => {
    const syncFileList = () => {
      const names = Array.from(yFiles.keys()).sort();
      setFileNames(names);
      if (names.length > 0 && !yFiles.has(activeFile)) {
        setActiveFile(names[0]);
      }
    };

    const handleStatus = (event: { status: 'connected' | 'disconnected' | 'connecting' }) => {
      setStatus(event.status);
    };

    const handleSync = (isSynced: boolean) => {
      if (isSynced && yFiles.size === 0) {
        const seedKey = `seed-template-${roomId}`;
        const rawSeed = sessionStorage.getItem(seedKey);
        let initialFiles: Record<string, string> = STARTER_TEMPLATES[0].files;

        if (rawSeed) {
          try {
            initialFiles = JSON.parse(rawSeed);
          } catch {
            initialFiles = STARTER_TEMPLATES[0].files;
          }
          sessionStorage.removeItem(seedKey);
        }

        doc.transact(() => {
          for (const [name, content] of Object.entries(initialFiles)) {
            const t = new Y.Text();
            t.insert(0, content);
            yFiles.set(name, t);
          }
        });
      }
      syncFileList();
    };

    const handleMetaChange = () => {
      const sharedOutput = yMeta.get('output') as string[] | undefined;
      if (sharedOutput) setOutput(sharedOutput);
    };

    const updateActiveUsers = () => {
      const states = provider.awareness.getStates();
      const users: ActiveUser[] = [];
      states.forEach((state, clientId) => {
        if (state.user) {
          users.push({
            clientId,
            name: state.user.name,
            color: state.user.color,
            activeFile: state.user.activeFile,
            inVoice: Boolean(state.voice?.joined),
            isMuted: Boolean(state.voice?.muted),
          });
        }
      });
      setActiveUsers(users);

      if (followingClientId !== null) {
        const targetState = states.get(followingClientId);
        if (!targetState) {
          setFollowingClientId(null);
        } else {
          const targetFile = targetState.user?.activeFile;
          if (targetFile && yFiles.has(targetFile) && targetFile !== activeFile) {
            setActiveFile(targetFile);
            setTimeout(() => editorHandleRef.current?.scrollToCursor(followingClientId), 80);
          } else {
            editorHandleRef.current?.scrollToCursor(followingClientId);
          }
        }
      }
    };

    const syncSnapshots = () => setSnapshots(ySnapshots.toArray());
    const syncMessages = () => setMessages(yMessages.toArray());

    provider.on('status', handleStatus);
    provider.on('sync', handleSync);
    provider.awareness.on('change', updateActiveUsers);
    yFiles.observe(syncFileList);
    yMeta.observe(handleMetaChange);
    ySnapshots.observe(syncSnapshots);
    yMessages.observe(syncMessages);

    if (provider.wsconnected) setStatus('connected');
    if (provider.synced) handleSync(true);
    syncFileList();
    handleMetaChange();
    syncSnapshots();
    syncMessages();
    updateActiveUsers();

    return () => {
      provider.off('status', handleStatus);
      provider.off('sync', handleSync);
      provider.awareness.off('change', updateActiveUsers);
      yFiles.unobserve(syncFileList);
      yMeta.unobserve(handleMetaChange);
      ySnapshots.unobserve(syncSnapshots);
      yMessages.unobserve(syncMessages);
    };
  }, [activeFile, followingClientId]);

  const handleCreateFromTemplate = async (
    template: ProjectTemplate,
    title: string,
    password: string
  ) => {
    const newId = crypto.randomUUID().slice(0, 8);
    try {
      const res = await fetch(`${API_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: newId,
          title: title.trim() || template.name,
          owner: userName,
          password: password || undefined,
        }),
      });
      const data = await res.json();

      sessionStorage.setItem(`seed-template-${newId}`, JSON.stringify(template.files));
      const nextUrl = new URL(window.location.origin + window.location.pathname);
      nextUrl.searchParams.set('room', newId);
      if (data.editToken) nextUrl.searchParams.set('token', data.editToken);
      window.location.href = nextUrl.toString();
    } catch (err) {
      alert(`Failed to create workspace: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleToggleVoice = async () => {
    if (!voiceRef.current) return;
    if (!inVoice) {
      try {
        await voiceRef.current.join();
        setInVoice(true);
        setIsMuted(false);
      } catch (err) {
        alert(`Microphone access failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      voiceRef.current.leave();
      setInVoice(false);
      setIsMuted(false);
    }
  };

  const handleToggleMute = () => {
    if (!voiceRef.current || !inVoice) return;
    setIsMuted(voiceRef.current.toggleMute());
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;
    const trimmed = newFileName.trim();
    if (!trimmed || yFiles.has(trimmed)) return;

    const text = new Y.Text();
    yFiles.set(trimmed, text);
    setActiveFile(trimmed);
    setNewFileName('');
    setLeftDrawerOpen(false);
  };

  const handleImportGist = async () => {
    if (isReadOnly) return;
    const input = window.prompt('Paste public GitHub Gist URL or ID:');
    if (!input) return;
    try {
      const files = await fetchGitHubGistFiles(input);
      const entries = Object.entries(files);
      if (entries.length === 0) return;
      doc.transact(() => {
        for (const [name, content] of entries) {
          const t = new Y.Text();
          t.insert(0, content);
          yFiles.set(name, t);
        }
      });
      setActiveFile(entries[0][0]);
      setLeftDrawerOpen(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to import Gist');
    }
  };

  const handleRenameFile = (oldName: string) => {
    if (isReadOnly) return;
    const nextName = window.prompt('Rename file to:', oldName)?.trim();
    if (!nextName || nextName === oldName || yFiles.has(nextName)) return;

    const existing = yFiles.get(oldName);
    if (!existing) return;

    doc.transact(() => {
      const clone = new Y.Text();
      clone.insert(0, existing.toString());
      yFiles.set(nextName, clone);
      yFiles.delete(oldName);
    });
    if (activeFile === oldName) setActiveFile(nextName);
  };

  const handleDeleteFile = (fileName: string) => {
    if (isReadOnly || fileNames.length <= 1) return;
    if (!window.confirm(`Delete ${fileName}?`)) return;
    yFiles.delete(fileName);
  };

  const handleRunCode = async () => {
    if (!activeYText) return;
    const code = activeYText.toString();
    const ext = activeFile.split('.').pop()?.toLowerCase() || '';

    if (ext === 'html' || ext === 'htm' || ext === 'css') {
      setShowLivePreview(true);
      setPreviewSrcDoc(
        buildHtmlPreviewDoc(activeFile.endsWith('.html') ? activeFile : 'index.html', yFiles)
      );
      return;
    }

    setIsRunning(true);
    try {
      if (ext === 'js') {
        const logs = await runJavaScriptSandboxed(code);
        const formatted = [`[JS • ${activeFile}]`, ...logs];
        setOutput(formatted);
        yMeta.set('output', formatted);
      } else {
        const allFiles: Record<string, string> = {};
        yFiles.forEach((yTxt, name) => {
          allFiles[name] = yTxt.toString();
        });

        const res = await fetch(`${API_URL}/api/execute`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entryFile: activeFile,
            files: allFiles,
            stdin: stdinInput,
          }),
        });
        const data = await res.json();
        const formatted = [
          `[${detectedLanguage.toUpperCase()} • ${activeFile}]`,
          ...String(data.output).split('\n'),
        ];
        setOutput(formatted);
        yMeta.set('output', formatted);
      }
    } catch (err) {
      const msg = [`Execution failed: ${err instanceof Error ? err.message : String(err)}`];
      setOutput(msg);
      yMeta.set('output', msg);
    } finally {
      setIsRunning(false);
    }
  };

  const handleAskAi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeYText || !aiPrompt.trim()) return;
    setIsAiLoading(true);
    setAiSuggestedCode(null);

    try {
      const res = await fetch(`${API_URL}/api/ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: aiPrompt.trim(),
          fileName: activeFile,
          code: activeYText.toString(),
          consoleOutput: output.join('\n'),
        }),
      });
      const data = await res.json();
      setAiReply(data.reply || data.error || 'No response.');
      setAiSuggestedCode(data.suggestedCode || null);
      setAiPrompt('');
    } catch (err) {
      setAiReply(`AI request failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleApplyAiCode = () => {
    if (isReadOnly || !activeYText || !aiSuggestedCode) return;
    doc.transact(() => {
      activeYText.delete(0, activeYText.length);
      activeYText.insert(0, aiSuggestedCode);
    });
    setAiSuggestedCode(null);
  };

  const handleSaveSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || !activeYText) return;
    ySnapshots.insert(0, [
      {
        id: crypto.randomUUID(),
        label: snapshotLabel.trim() || `Checkpoint (${activeFile})`,
        fileName: activeFile,
        content: activeYText.toString(),
        author: userName,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setSnapshotLabel('');
  };

  const handleRestoreSnapshot = (snap: Snapshot) => {
    if (isReadOnly) return;
    if (!window.confirm(`Restore "${snap.label}" into ${snap.fileName}?`)) return;
    doc.transact(() => {
      let target = yFiles.get(snap.fileName);
      if (!target) {
        target = new Y.Text();
        yFiles.set(snap.fileName, target);
      }
      target.delete(0, target.length);
      target.insert(0, snap.content);
    });
    setActiveFile(snap.fileName);
    setRightDrawerOpen(false);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    yMessages.push([
      {
        id: crypto.randomUUID(),
        sender: userName,
        color: initialProfile.color,
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setChatInput('');
  };

  const handleToggleFollowUser = (user: ActiveUser) => {
    if (user.clientId === doc.clientID) return;
    if (followingClientId === user.clientId) {
      setFollowingClientId(null);
    } else {
      setFollowingClientId(user.clientId);
      if (user.activeFile && yFiles.has(user.activeFile) && user.activeFile !== activeFile) {
        setActiveFile(user.activeFile);
        setTimeout(() => editorHandleRef.current?.scrollToCursor(user.clientId), 80);
      } else {
        editorHandleRef.current?.scrollToCursor(user.clientId);
      }
    }
  };

  const handleCopyInvite = async (mode: 'edit' | 'view') => {
    const token = mode === 'edit' ? tokens.editToken : tokens.viewToken;
    const url = buildShareUrl(mode, token);
    await navigator.clipboard.writeText(url);
    setCopiedType(mode);
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const updated = e.target.value;
    setUserName(updated);
    saveUserName(updated || 'Anonymous');
  };

  return (
    <div className="ide-shell">
      {/* Top Responsive Glass Header */}
      <header className="ide-header glass-panel">
        <div className="ide-header-left">
          <button
            onClick={() => setLeftDrawerOpen((prev) => !prev)}
            className="ide-btn mobile-only-btn explorer-toggle"
            title="Toggle Files"
          >
            <PanelLeft size={14} />
            Files
          </button>

          <div
            style={{
              width: '28px',
              height: '28px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 18px rgba(99, 102, 241, 0.45)',
              flexShrink: 0,
            }}
          >
            <Code2 size={15} color="#fff" />
          </div>

          <span style={{ fontWeight: 700, fontSize: '15px', letterSpacing: '-0.02em' }}>
            CollabIDE
          </span>

          <button onClick={() => setShowDashboard(true)} className="ide-btn">
            <FolderKanban size={13} color="#818cf8" />
            {roomTitle}
          </button>

          <span
            style={{
              fontSize: '11px',
              fontFamily: "'JetBrains Mono', monospace",
              color: '#a5b4fc',
              background: 'rgba(99, 102, 241, 0.14)',
              border: '1px solid rgba(99, 102, 241, 0.3)',
              padding: '2px 8px',
              borderRadius: '999px',
            }}
          >
            #{roomId}
          </span>

          {isReadOnly && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '11px',
                background: 'rgba(245, 158, 11, 0.15)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#fcd34d',
                padding: '2px 8px',
                borderRadius: '999px',
              }}
            >
              <Lock size={11} /> Spectator
            </span>
          )}
        </div>

        {/* Active Collaborators */}
        <div className="ide-users-bar">
          {activeUsers.map((u) => {
            const isMe = u.clientId === doc.clientID;
            const isFollowing = followingClientId === u.clientId;
            return (
              <button
                key={u.clientId}
                onClick={() => handleToggleFollowUser(u)}
                title={
                  isMe ? 'You' : `Click to ${isFollowing ? 'stop following' : 'follow'} ${u.name}`
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '12px',
                  background: isFollowing ? u.color : 'rgba(255, 255, 255, 0.04)',
                  border: `1px solid ${isFollowing ? u.color : u.color + '66'}`,
                  color: isFollowing ? '#06080d' : '#f1f5f9',
                  fontWeight: isFollowing ? 700 : 500,
                  cursor: isMe ? 'default' : 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <span
                  style={{
                    width: '7px',
                    height: '7px',
                    borderRadius: '50%',
                    backgroundColor: isFollowing ? '#06080d' : u.color,
                    boxShadow: `0 0 8px ${u.color}`,
                  }}
                />
                <span>{u.name}</span>
                {u.activeFile && (
                  <span style={{ opacity: 0.65, fontSize: '11px' }}>{u.activeFile}</span>
                )}
                {u.inVoice && (
                  <Radio
                    size={12}
                    color={u.isMuted ? '#f43f5e' : '#10b981'}
                    className={u.isMuted ? '' : 'pulse-dot'}
                  />
                )}
                {isFollowing && <span style={{ fontSize: '10px' }}>FOLLOWING</span>}
              </button>
            );
          })}
        </div>

        {/* Right Toolbar */}
        <div className="ide-toolbar">
          <button onClick={handleRunCode} disabled={isRunning} className="ide-btn ide-btn-run">
            <Play size={13} fill="currentColor" />
            {isRunning ? 'Running...' : 'Run'}
          </button>

          <button
            onClick={handleToggleVoice}
            className={`ide-btn ${inVoice ? 'ide-btn-danger' : ''}`}
          >
            {inVoice ? <PhoneOff size={13} /> : <Mic size={13} />}
            {inVoice ? 'Leave' : 'Voice'}
          </button>

          {inVoice && (
            <button onClick={handleToggleMute} className="ide-btn">
              {isMuted ? <MicOff size={13} color="#f43f5e" /> : <Mic size={13} color="#10b981" />}
            </button>
          )}

          <button onClick={() => exportWorkspaceAsZip(roomId, yFiles)} className="ide-btn">
            <Download size={13} />
            ZIP
          </button>

          <input
            type="text"
            value={userName}
            onChange={handleNameChange}
            placeholder="Your name"
            className="ide-input ide-username-input"
            style={{ width: '110px' }}
          />

          <button onClick={() => handleCopyInvite('edit')} className="ide-btn ide-btn-primary">
            {copiedType === 'edit' ? <Check size={13} /> : <Share2 size={13} />}
            {copiedType === 'edit' ? 'Copied' : 'Invite'}
          </button>

          <button
            onClick={() => handleCopyInvite('view')}
            className="ide-btn"
            title="Copy server-enforced read-only spectator link"
          >
            {copiedType === 'view' ? <Check size={13} color="#10b981" /> : <Eye size={13} />}
          </button>

          <button
            onClick={() => setRightDrawerOpen((prev) => !prev)}
            className="ide-btn mobile-only-btn inspector-toggle"
            title="Toggle Chat / AI / History"
          >
            <PanelRight size={14} />
            Panel
          </button>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <div className="ide-workspace">
        <div
          className={`drawer-backdrop ${leftDrawerOpen || rightDrawerOpen ? 'open' : ''}`}
          onClick={() => {
            setLeftDrawerOpen(false);
            setRightDrawerOpen(false);
          }}
        />

        {/* Left Glass Explorer */}
        <aside className={`ide-sidebar-left glass-panel ${leftDrawerOpen ? 'open' : ''}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.08em',
                color: '#64748b',
              }}
            >
              EXPLORER
            </span>
            {!isReadOnly && (
              <button
                onClick={handleImportGist}
                className="ide-btn"
                style={{ padding: '3px 8px', fontSize: '11px' }}
              >
                <FolderGit2 size={12} /> Gist
              </button>
            )}
          </div>

          {!isReadOnly && (
            <form onSubmit={handleCreateFile} style={{ display: 'flex', gap: '6px' }}>
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="main.rs / App.java"
                className="ide-input"
                style={{ flex: 1, minWidth: 0, fontSize: '12px' }}
              />
              <button
                type="submit"
                className="ide-btn ide-btn-primary"
                style={{ padding: '6px 9px' }}
              >
                <Plus size={14} />
              </button>
            </form>
          )}

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '3px',
            }}
          >
            {fileNames.map((name) => {
              const isSelected = name === activeFile;
              const badge = getFileBadge(name);
              return (
                <div
                  key={name}
                  onClick={() => {
                    setFollowingClientId(null);
                    setActiveFile(name);
                    setLeftDrawerOpen(false);
                  }}
                  className={`file-row ${isSelected ? 'active' : ''}`}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      minWidth: 0,
                    }}
                  >
                    <span
                      style={{
                        fontSize: '9.5px',
                        fontWeight: 700,
                        fontFamily: "'JetBrains Mono', monospace",
                        color: badge.color,
                        background: `${badge.color}18`,
                        border: `1px solid ${badge.color}40`,
                        padding: '1px 5px',
                        borderRadius: '4px',
                      }}
                    >
                      {badge.tag}
                    </span>
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {name}
                    </span>
                  </div>

                  {!isReadOnly && (
                    <div
                      style={{ display: 'flex', gap: '4px', opacity: 0.7 }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => handleRenameFile(name)}
                        title="Rename"
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#94a3b8',
                          cursor: 'pointer',
                          padding: '2px',
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      {fileNames.length > 1 && (
                        <button
                          onClick={() => handleDeleteFile(name)}
                          title="Delete"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#f43f5e',
                            cursor: 'pointer',
                            padding: '2px',
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center Editor + Live Preview + Terminal */}
        <main className="ide-main">
          {/* Open File Tab Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 12px',
              minHeight: '38px',
              gap: '8px',
              borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
              background: 'rgba(15, 19, 29, 0.5)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflowX: 'auto' }}>
              {fileNames.map((name) => {
                const isSelected = name === activeFile;
                const badge = getFileBadge(name);
                return (
                  <button
                    key={name}
                    onClick={() => {
                      setFollowingClientId(null);
                      setActiveFile(name);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '6px 12px',
                      fontSize: '12px',
                      fontWeight: isSelected ? 600 : 400,
                      color: isSelected ? '#f8fafc' : '#64748b',
                      background: isSelected ? 'rgba(99, 102, 241, 0.14)' : 'transparent',
                      border: 'none',
                      borderBottom: isSelected
                        ? '2px solid #6366f1'
                        : '2px solid transparent',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ color: badge.color, fontSize: '10px', fontWeight: 700 }}>●</span>
                    {name}
                  </button>
                );
              })}
            </div>

            {activeFile.endsWith('.html') && (
              <button
                onClick={() => setShowLivePreview((prev) => !prev)}
                className="ide-btn"
                style={{ padding: '3px 9px', fontSize: '11px' }}
              >
                <Eye size={12} />
                {showLivePreview ? 'Hide Preview' : 'Live Preview'}
              </button>
            )}
          </div>

          {/* Code Canvas (+ Split Live Preview) */}
          <div className={`ide-split-canvas ${isHtmlPreviewActive ? '' : 'single-pane'}`}>
            <div style={{ minHeight: 0, overflow: 'hidden' }}>
              {activeYText ? (
                <CodeEditor
                  ref={editorHandleRef}
                  yText={activeYText}
                  doc={doc}
                  provider={provider}
                  activeFile={activeFile}
                  userName={userName || 'Anonymous'}
                  userColor={initialProfile.color}
                  readOnly={isReadOnly}
                  onLanguageDetected={setDetectedLanguage}
                />
              ) : (
                <div style={{ padding: '24px', color: '#64748b', fontSize: '13px' }}>
                  Initializing collaborative buffer...
                </div>
              )}
            </div>

            {isHtmlPreviewActive && (
              <div className="ide-preview-pane">
                <iframe
                  title="Live HTML Preview"
                  sandbox="allow-scripts"
                  srcDoc={previewSrcDoc}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              </div>
            )}
          </div>

          {/* Bottom Console & stdin Dock */}
          <div className="ide-console-dock glass-panel">
            <div className="ide-stdin-box">
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: '#64748b',
                }}
              >
                STDIN INPUT
              </span>
              <textarea
                value={stdinInput}
                onChange={(e) => setStdinInput(e.target.value)}
                placeholder="Input passed to program..."
                className="ide-input"
                style={{
                  flex: 1,
                  resize: 'none',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '12px',
                }}
              />
            </div>

            <div
              style={{
                padding: '10px 14px',
                display: 'flex',
                flexDirection: 'column',
                minHeight: 0,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '10.5px',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  color: '#64748b',
                  marginBottom: '6px',
                }}
              >
                <Terminal size={12} color="#10b981" />
                SHARED CONSOLE OUTPUT
              </div>
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: '12.5px',
                  color: '#e2e8f0',
                  lineHeight: 1.55,
                }}
              >
                {output.map((line, i) => (
                  <div
                    key={i}
                    style={{
                      whiteSpace: 'pre-wrap',
                      color: i === 0 ? '#34d399' : '#e2e8f0',
                    }}
                  >
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </main>

        {/* Right Glass Inspector (Chat, AI Pair Programmer, Snapshots) */}
        <aside className={`ide-sidebar-right glass-panel ${rightDrawerOpen ? 'open' : ''}`}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: '4px',
              padding: '4px',
              borderRadius: '10px',
              background: 'rgba(6, 8, 13, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              marginBottom: '12px',
            }}
          >
            <button
              onClick={() => setRightTab('chat')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '6px',
                borderRadius: '7px',
                border: 'none',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
                background: rightTab === 'chat' ? 'rgba(99, 102, 241, 0.25)' : 'transparent',
                color: rightTab === 'chat' ? '#a5b4fc' : '#64748b',
              }}
            >
              <MessageSquare size={12} /> Chat
            </button>

            <button
              onClick={() => setRightTab('ai')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '6px',
                borderRadius: '7px',
                border: 'none',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
                background: rightTab === 'ai' ? 'rgba(139, 92, 246, 0.28)' : 'transparent',
                color: rightTab === 'ai' ? '#c4b5fd' : '#64748b',
              }}
            >
              <Sparkles size={12} /> AI
            </button>

            <button
              onClick={() => setRightTab('history')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                padding: '6px',
                borderRadius: '7px',
                border: 'none',
                fontSize: '11.5px',
                fontWeight: 600,
                cursor: 'pointer',
                background: rightTab === 'history' ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                color: rightTab === 'history' ? '#6ee7b7' : '#64748b',
              }}
            >
              <History size={12} /> History
            </button>
          </div>

          {rightTab === 'chat' && (
            <>
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  marginBottom: '10px',
                }}
              >
                {messages.length === 0 && (
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#64748b',
                      textAlign: 'center',
                      marginTop: '24px',
                    }}
                  >
                    Room chat is synced live across all peers.
                  </div>
                )}
                {messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      padding: '8px 10px',
                      borderRadius: '10px',
                      fontSize: '12.5px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: '4px',
                        fontSize: '11px',
                      }}
                    >
                      <strong style={{ color: m.color }}>{m.sender}</strong>
                      <span style={{ color: '#64748b' }}>{m.time}</span>
                    </div>
                    <div style={{ color: '#e2e8f0', lineHeight: 1.45, wordBreak: 'break-word' }}>
                      {m.text}
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendChat} style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send a message..."
                  className="ide-input"
                  style={{ flex: 1, minWidth: 0 }}
                />
                <button
                  type="submit"
                  className="ide-btn ide-btn-primary"
                  style={{ padding: '6px 10px' }}
                >
                  <Send size={13} />
                </button>
              </form>
            </>
          )}

          {rightTab === 'ai' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                flex: 1,
                gap: '10px',
                minHeight: 0,
              }}
            >
              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  background: 'rgba(6, 8, 13, 0.55)',
                  border: '1px solid rgba(139, 92, 246, 0.25)',
                  padding: '12px',
                  borderRadius: '10px',
                  fontSize: '12.5px',
                  lineHeight: 1.55,
                  color: '#e2e8f0',
                  whiteSpace: 'pre-wrap',
                }}
              >
                {aiReply}
              </div>

              {aiSuggestedCode && !isReadOnly && (
                <button
                  onClick={handleApplyAiCode}
                  className="ide-btn ide-btn-run"
                  style={{ justifyContent: 'center' }}
                >
                  <Sparkles size={13} /> Apply AI Fix to {activeFile}
                </button>
              )}

              <form
                onSubmit={handleAskAi}
                style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}
              >
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Ask AI to explain, debug, or refactor..."
                  rows={2}
                  className="ide-input"
                  style={{ resize: 'none' }}
                />
                <button
                  type="submit"
                  disabled={isAiLoading}
                  className="ide-btn ide-btn-ai"
                  style={{ justifyContent: 'center' }}
                >
                  <Sparkles size={13} />
                  {isAiLoading ? 'Analyzing code...' : 'Ask AI Pair Programmer'}
                </button>
              </form>
            </div>
          )}

          {rightTab === 'history' && (
            <>
              {!isReadOnly && (
                <form
                  onSubmit={handleSaveSnapshot}
                  style={{ display: 'flex', gap: '6px', marginBottom: '12px' }}
                >
                  <input
                    type="text"
                    value={snapshotLabel}
                    onChange={(e) => setSnapshotLabel(e.target.value)}
                    placeholder="Checkpoint name..."
                    className="ide-input"
                    style={{ flex: 1, minWidth: 0 }}
                  />
                  <button type="submit" className="ide-btn ide-btn-run">
                    Save
                  </button>
                </form>
              )}

              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                {snapshots.length === 0 && (
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#64748b',
                      textAlign: 'center',
                      marginTop: '24px',
                    }}
                  >
                    Create checkpoints to restore any file state with one click.
                  </div>
                )}
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    style={{
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.06)',
                      padding: '10px',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  >
                    <div style={{ fontWeight: 600, color: '#f8fafc' }}>{snap.label}</div>
                    <div style={{ color: '#64748b', fontSize: '11px', margin: '4px 0 8px' }}>
                      {snap.fileName} • {snap.author} • {snap.timestamp}
                    </div>
                    {!isReadOnly && (
                      <button
                        onClick={() => handleRestoreSnapshot(snap)}
                        className="ide-btn"
                        style={{ padding: '4px 9px', fontSize: '11px' }}
                      >
                        <RotateCcw size={11} /> Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Workspaces & Templates Dashboard Modal */}
      {showDashboard && (
        <WorkspaceDashboard
          currentRoomId={roomId}
          onClose={() => setShowDashboard(false)}
          onCreateFromTemplate={handleCreateFromTemplate}
          onOpenRoom={(targetId) => {
            window.location.href = `${window.location.pathname}?room=${targetId}`;
          }}
        />
      )}

      {/* Sleek Bottom IDE Status Bar */}
      <footer
        style={{
          height: '24px',
          padding: '0 16px',
          background: 'rgba(9, 12, 19, 0.95)',
          borderTop: '1px solid rgba(255, 255, 255, 0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '11px',
          color: '#64748b',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span
              className={status === 'connected' ? 'pulse-dot' : ''}
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: status === 'connected' ? '#10b981' : '#f43f5e',
              }}
            />
            {status === 'connected' ? 'Yjs CRDT Synced' : status}
          </span>
          <span>UTF-8</span>
          <span style={{ textTransform: 'uppercase', color: '#94a3b8' }}>{detectedLanguage}</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <span>{activeUsers.length} online</span>
          <span>LevelDB Persisted</span>
        </div>
      </footer>
    </div>
  );
}

export default App;