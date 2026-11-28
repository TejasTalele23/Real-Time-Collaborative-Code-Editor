// src/utils/session.ts

const COLORS = [
  '#e06c75', // Red
  '#98c379', // Green
  '#e5c07b', // Yellow
  '#61afef', // Blue
  '#c678dd', // Purple
  '#56b6c2', // Cyan
  '#d19a66', // Orange
];

export function getOrCreateRoomId(): string {
  const params = new URLSearchParams(window.location.search);
  let roomId = params.get('room');

  if (!roomId) {
    // Generate a clean 8-character room ID (e.g., "a1b2c3d4")
    roomId = crypto.randomUUID().slice(0, 8);
    params.set('room', roomId);
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', newUrl);
  }

  return roomId;
}

export function getUserProfile() {
  const savedName = sessionStorage.getItem('collab-username');
  const savedColor = sessionStorage.getItem('collab-color');

  const name = savedName || `User-${Math.floor(100 + Math.random() * 900)}`;
  const color = savedColor || COLORS[Math.floor(Math.random() * COLORS.length)];

  sessionStorage.setItem('collab-username', name);
  sessionStorage.setItem('collab-color', color);

  return { name, color };
}

export function saveUserName(newName: string) {
  sessionStorage.setItem('collab-username', newName);
}