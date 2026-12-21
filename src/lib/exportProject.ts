import JSZip from 'jszip';
import type { ProjectConfig, ProjectFile } from '../types';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadProjectZip(
  files: ProjectFile[],
  config: ProjectConfig
): Promise<void> {
  const zip = new JSZip();
  const rootName = (config.customServerName || 'tiktok-ads-mcp-server').trim() || 'tiktok-ads-mcp-server';
  const rootFolder = zip.folder(rootName);
  if (!rootFolder) {
    throw new Error('Gagal menyiapkan arsip ZIP proyek.');
  }

  for (const file of files) {
    rootFolder.file(file.path, file.content);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, `${rootName}.zip`);
}

export function downloadProjectMarkdown(files: ProjectFile[], config: ProjectConfig): void {
  const rootName = (config.customServerName || 'tiktok-ads-mcp-server').trim() || 'tiktok-ads-mcp-server';
  const header = [
    `# Blueprint Proyek: ${rootName}`,
    '',
    `- Bahasa SDK: ${config.language === 'python' ? 'Python (FastMCP + httpx)' : 'TypeScript (@modelcontextprotocol/sdk + zod)'}`,
    `- Transport: ${config.transport === 'http' ? 'Streamable HTTP / SSE (Remote)' : 'stdio (Lokal Desktop/CLI)'}`,
    `- Auto Video Hook/Hold Rate: ${config.autoVideoMetrics ? 'Aktif' : 'Nonaktif'}`,
    `- Mode Read-Only Ketat: ${config.strictReadOnly ? 'Aktif' : 'Nonaktif'}`,
    '',
    '---',
    '',
  ].join('\n');

  const fenceMap: Record<ProjectFile['language'], string> = {
    python: 'python',
    typescript: 'typescript',
    json: 'json',
    markdown: 'markdown',
    env: 'bash',
    text: 'text',
  };

  const body = files
    .map(
      (f) =>
        `## \`${f.path}\`\n\n${f.description ? `_${f.description}_\n\n` : ''}\`\`\`${fenceMap[f.language] ?? 'text'}\n${f.content.trimEnd()}\n\`\`\``
    )
    .join('\n\n---\n\n');

  const blob = new Blob([header + body + '\n'], { type: 'text/markdown;charset=utf-8' });
  triggerDownload(blob, `${rootName}.md`);
}
