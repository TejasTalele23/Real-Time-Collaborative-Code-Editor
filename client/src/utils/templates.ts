// client/src/utils/templates.ts
export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  badge: string;
  files: Record<string, string>;
}

export interface SavedRoomEntry {
  roomId: string;
  title: string;
  lastVisited: string;
  role: 'edit' | 'view';
}

export const STARTER_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'polyglot',
    name: 'Polyglot Starter (JS / Python / HTML)',
    description: 'Multi-file sandbox with JavaScript, Python stdin runner, and live HTML preview.',
    badge: 'DEFAULT',
    files: {
      'main.js': `// Real-time collaborative JavaScript\nfunction greet(name) {\n  return \`Hello, \${name}! Ready to ship.\`;\n}\n\nconsole.log(greet("Team"));\n`,
      'script.py': `# Multi-file Python + stdin ready\nimport sys\n\ndata = sys.stdin.read().strip()\nprint("Stdin received:", data if data else "(empty)")\n`,
      'index.html': `<div style="font-family: system-ui; padding: 32px; background: #0f172a; color: #f8fafc; min-height: 100vh;">\n  <h1 style="background: linear-gradient(90deg, #818cf8, #34d399); -webkit-background-clip: text; color: transparent;">\n    Live Glass Preview\n  </h1>\n  <p style="color: #94a3b8;">Edit HTML, CSS, or JS files to see instant live updates.</p>\n</div>\n`,
    },
  },
  {
    id: 'cp-cpp',
    name: 'Competitive Programming (C++20)',
    description: 'Fast I/O C++20 template with sample test input ready for stdin.',
    badge: 'C++20',
    files: {
      'solution.cpp': `#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int n;\n    if (!(cin >> n)) {\n        cout << "Pass n via STDIN panel!\\n";\n        return 0;\n    }\n    vector<long long> a(n);\n    for (int i = 0; i < n; ++i) cin >> a[i];\n    cout << "Sum: " << accumulate(a.begin(), a.end(), 0LL) << "\\n";\n    return 0;\n}\n`,
    },
  },
  {
    id: 'web-app',
    name: 'Interactive Web App (HTML + CSS + JS)',
    description: 'Split-screen live preview bundle combining index.html, style.css, and app.js.',
    badge: 'WEB',
    files: {
      'index.html': `<div class="card">\n  <h1>Interactive Counter</h1>\n  <p id="count">0</p>\n  <button id="inc">+ Increment</button>\n</div>\n`,
      'style.css': `body {\n  margin: 0;\n  min-height: 100vh;\n  display: grid;\n  place-items: center;\n  background: #090d16;\n  font-family: system-ui, sans-serif;\n  color: #f8fafc;\n}\n.card {\n  background: #131b2e;\n  border: 1px solid #263354;\n  padding: 28px 36px;\n  border-radius: 14px;\n  text-align: center;\n}\nbutton {\n  background: #6366f1;\n  color: white;\n  border: none;\n  padding: 10px 18px;\n  border-radius: 8px;\n  cursor: pointer;\n  font-weight: 600;\n}\n`,
      'app.js': `let n = 0;\ndocument.getElementById('inc')?.addEventListener('click', () => {\n  n++;\n  const el = document.getElementById('count');\n  if (el) el.textContent = String(n);\n});\n`,
    },
  },
  {
    id: 'rust-algo',
    name: 'Systems & Algorithms (Rust)',
    description: 'Zero-dependency Rust template compiled with rustc -O.',
    badge: 'RUST',
    files: {
      'main.rs': `use std::io::{self, Read};\n\nfn main() {\n    let mut input = String::new();\n    io::stdin().read_to_string(&mut input).unwrap();\n    println!("Hello from Rust! Input length: {}", input.trim().len());\n}\n`,
    },
  },
];

const HISTORY_KEY = 'collabide-recent-rooms';

export function getRecentRooms(): SavedRoomEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

export function recordRecentRoom(entry: SavedRoomEntry) {
  const existing = getRecentRooms().filter((r) => r.roomId !== entry.roomId);
  const updated = [entry, ...existing].slice(0, 12);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
}

export function removeRecentRoom(roomId: string) {
  const updated = getRecentRooms().filter((r) => r.roomId !== roomId);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
}