// client/src/components/WorkspaceDashboard.tsx
import { useState } from 'react';
import { FolderKanban, Plus, Lock, Trash2, ArrowUpRight, Sparkles, X } from 'lucide-react';
import {
  STARTER_TEMPLATES,
  getRecentRooms,
  removeRecentRoom,
  type ProjectTemplate,
  type SavedRoomEntry,
} from '../utils/templates';

interface WorkspaceDashboardProps {
  currentRoomId: string;
  onClose: () => void;
  onCreateFromTemplate: (template: ProjectTemplate, title: string, password: string) => void;
  onOpenRoom: (roomId: string) => void;
}

export function WorkspaceDashboard({
  currentRoomId,
  onClose,
  onCreateFromTemplate,
  onOpenRoom,
}: WorkspaceDashboardProps) {
  const [recentRooms, setRecentRooms] = useState<SavedRoomEntry[]>(getRecentRooms());
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplate>(STARTER_TEMPLATES[0]);
  const [projectTitle, setProjectTitle] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [joinId, setJoinId] = useState('');

  const handleDeleteHistory = (id: string) => {
    removeRecentRoom(id);
    setRecentRooms(getRecentRooms());
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(3, 5, 9, 0.78)',
        backdropFilter: 'blur(12px)',
        zIndex: 100,
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
      }}
      onClick={onClose}
    >
      <div
        className="glass-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '880px',
          borderRadius: '16px',
          padding: '24px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          maxHeight: '88vh',
          overflowY: 'auto',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FolderKanban size={20} color="#818cf8" />
            <div>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Workspaces & Templates</h2>
              <p style={{ margin: 0, fontSize: '12px', color: '#94a3b8' }}>
                Launch a template, protect a room with a password, or jump back into recent projects.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="ide-btn" style={{ padding: '6px' }}>
            <X size={16} />
          </button>
        </div>

        {/* Create New Project from Template */}
        <div
          style={{
            background: 'rgba(6, 8, 13, 0.55)',
            border: '1px solid rgba(255, 255, 255, 0.07)',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
          }}
        >
          <div style={{ fontSize: '12px', fontWeight: 700, color: '#a5b4fc', letterSpacing: '0.05em' }}>
            NEW WORKSPACE FROM TEMPLATE
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px' }}>
            {STARTER_TEMPLATES.map((tpl) => {
              const active = tpl.id === selectedTemplate.id;
              return (
                <div
                  key={tpl.id}
                  onClick={() => setSelectedTemplate(tpl)}
                  style={{
                    padding: '12px',
                    borderRadius: '10px',
                    border: active ? '1px solid #6366f1' : '1px solid rgba(255, 255, 255, 0.08)',
                    background: active ? 'rgba(99, 102, 241, 0.14)' : 'rgba(255, 255, 255, 0.02)',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        color: '#818cf8',
                        background: 'rgba(99, 102, 241, 0.18)',
                        padding: '2px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      {tpl.badge}
                    </span>
                  </div>
                  <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '4px' }}>{tpl.name}</div>
                  <div style={{ fontSize: '11.5px', color: '#94a3b8', lineHeight: 1.4 }}>{tpl.description}</div>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              placeholder="Project title (optional)"
              className="ide-input"
              style={{ flex: 1, minWidth: '180px' }}
            />
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Lock size={13} color="#64748b" style={{ position: 'absolute', left: '10px' }} />
              <input
                type="password"
                value={roomPassword}
                onChange={(e) => setRoomPassword(e.target.value)}
                placeholder="Optional room password"
                className="ide-input"
                style={{ paddingLeft: '30px', width: '200px' }}
              />
            </div>
            <button
              onClick={() => onCreateFromTemplate(selectedTemplate, projectTitle, roomPassword)}
              className="ide-btn ide-btn-primary"
            >
              <Sparkles size={14} /> Create Workspace
            </button>
          </div>
        </div>

        {/* Recent Rooms & Direct Room Join */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 260px', gap: '16px' }}>
          <div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', marginBottom: '8px', letterSpacing: '0.06em' }}>
              RECENT WORKSPACES ({recentRooms.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '200px', overflowY: 'auto' }}>
              {recentRooms.length === 0 && (
                <div style={{ fontSize: '12px', color: '#64748b' }}>No recent rooms saved yet.</div>
              )}
              {recentRooms.map((room) => (
                <div
                  key={room.roomId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid rgba(255, 255, 255, 0.06)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600 }}>
                      {room.title}{' '}
                      {room.roomId === currentRoomId && (
                        <span style={{ fontSize: '11px', color: '#10b981' }}>(Current)</span>
                      )}
                    </div>
                    <div style={{ fontSize: '11px', color: '#64748b' }}>
                      #{room.roomId} • {room.role.toUpperCase()} • {room.lastVisited}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <button
                      onClick={() => onOpenRoom(room.roomId)}
                      className="ide-btn"
                      style={{ padding: '4px 9px', fontSize: '11.5px' }}
                    >
                      Open <ArrowUpRight size={12} />
                    </button>
                    <button
                      onClick={() => handleDeleteHistory(room.roomId)}
                      className="ide-btn"
                      style={{ padding: '4px 7px', color: '#f43f5e' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div
            style={{
              background: 'rgba(6, 8, 13, 0.45)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '10px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', letterSpacing: '0.06em' }}>
              JOIN BY ROOM ID
            </div>
            <input
              type="text"
              value={joinId}
              onChange={(e) => setJoinId(e.target.value)}
              placeholder="e.g. a1b2c3d4"
              className="ide-input"
            />
            <button
              onClick={() => joinId.trim() && onOpenRoom(joinId.trim())}
              className="ide-btn ide-btn-primary"
              style={{ justifyContent: 'center' }}
            >
              <Plus size={13} /> Join Room
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}