import JSZip from 'jszip';
import * as Y from 'yjs';

export async function exportWorkspaceAsZip(roomId: string, yFiles: Y.Map<Y.Text>) {
  const zip = new JSZip();
  yFiles.forEach((yText, fileName) => {
    zip.file(fileName, yText.toString());
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `collab-workspace-${roomId}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function fetchGitHubGistFiles(gistUrlOrId: string): Promise<Record<string, string>> {
  const match = gistUrlOrId.trim().match(/([a-f0-9]{20,32})/i);
  if (!match) {
    throw new Error('Invalid GitHub Gist URL or ID.');
  }
  const gistId = match[1];
  const res = await fetch(`[https://api.github.com/gists/$](https://api.github.com/gists/$){gistId}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch Gist (${res.status}). Ensure it is a public Gist.`);
  }

  const data = await res.json();
  const imported: Record<string, string> = {};
  for (const [filename, fileObj] of Object.entries<{ content?: string }>(data.files || {})) {
    if (typeof fileObj.content === 'string') {
      imported[filename] = fileObj.content;
    }
  }
  return imported;
}

export function buildHtmlPreviewDoc(activeHtmlFile: string, yFiles: Y.Map<Y.Text>): string {
  const htmlContent = yFiles.get(activeHtmlFile)?.toString() || '';

  const cssBlocks: string[] = [];
  const jsBlocks: string[] = [];

  yFiles.forEach((yText, name) => {
    if (name.endsWith('.css')) {
      cssBlocks.push(`/* ${name} */\n${yText.toString()}`);
    } else if (name.endsWith('.js')) {
      jsBlocks.push(`// ${name}\n${yText.toString()}`);
    }
  });

  const styleTag = cssBlocks.length > 0 ? `<style>\n${cssBlocks.join('\n')}\n</style>` : '';
  const scriptTag = jsBlocks.length > 0 ? `<script>\n${jsBlocks.join('\n')}\n</script>` : '';

  if (htmlContent.includes('</head>')) {
    return htmlContent
      .replace('</head>', `${styleTag}\n</head>`)
      .replace('</body>', `${scriptTag}\n</body>`);
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  ${styleTag}
</head>
<body>
  ${htmlContent}
  ${scriptTag}
</body>
</html>`;
}