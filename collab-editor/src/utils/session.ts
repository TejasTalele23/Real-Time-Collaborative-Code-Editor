const COLORS = [
  '#e06c75',
  '#98c379',
  '#e5c07b',
  '#61afef',
  '#c678dd',
  '#56b6c2',
  '#d19a66',
];

export function getRoomConfig() {
  const params = new URLSearchParams(window.location.search);
  let roomId = params.get('room');
  const isReadOnly = params.get('mode') === 'view';
  const urlToken = params.get('token') || '';

  if (!roomId) {
    roomId = crypto.randomUUID().slice(0, 8);
    params.set('room', roomId);
    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState({}, '', newUrl);
  }

  return { roomId, isReadOnly, urlToken };
}

export function buildShareUrl(mode: 'edit' | 'view', token?: string): string {
  const url = new URL(window.location.href);
  if (mode === 'view') {
    url.searchParams.set('mode', 'view');
  } else {
    url.searchParams.delete('mode');
  }
  if (token) {
    url.searchParams.set('token', token);
  }
  return url.toString();
}

export function getUserProfile() {
  const savedName = localStorage.getItem('collab-username');
  const savedColor = sessionStorage.getItem('collab-color');

  const name = savedName || `Dev-${Math.floor(100 + Math.random() * 900)}`;
  const color = savedColor || COLORS[Math.floor(Math.random() * COLORS.length)];

  localStorage.setItem('collab-username', name);
  sessionStorage.setItem('collab-color', color);

  return { name, color };
}

export function saveUserName(newName: string) {
  localStorage.setItem('collab-username', newName);
}