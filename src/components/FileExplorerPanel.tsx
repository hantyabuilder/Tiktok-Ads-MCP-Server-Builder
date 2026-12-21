import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileJson, FileText } from 'lucide-react';
import type { ProjectConfig, ProjectFile } from '../types';
import { downloadProjectMarkdown, downloadProjectZip } from '../lib/exportProject';
import { CodeViewer } from './CodeViewer';

interface FileExplorerPanelProps {
  files: ProjectFile[];
  config: ProjectConfig;
  activeFilePath: string;
  recentlyUpdatedPaths: string[];
  onSelectFile: (path: string) => void;
}

function getFileIcon(language: ProjectFile['language']) {
  if (language === 'json') return <FileJson className="h-3.5 w-3.5 text-amber-300 shrink-0" />;
  if (language === 'markdown' || language === 'text' || language === 'env') {
    return <FileText className="h-3.5 w-3.5 text-slate-400 shrink-0" />;
  }
  return <FileCode2 className="h-3.5 w-3.5 text-[#25F4EE] shrink-0" />;
}

export function FileExplorerPanel({
  files,
  config,
  activeFilePath,
  recentlyUpdatedPaths,
  onSelectFile,
}: FileExplorerPanelProps) {
  const [copied, setCopied] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const activeFile = useMemo(
    () => files.find((f) => f.path === activeFilePath) ?? files[0],
    [files, activeFilePath]
  );

  const lineCount = useMemo(
    () => (activeFile ? activeFile.content.replace(/\r\n/g, '\n').split('\n').length : 0),
    [activeFile]
  );

  const byteSize = useMemo(
    () => (activeFile ? new TextEncoder().encode(activeFile.content).length : 0),
    [activeFile]
  );

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownloadZip = async () => {
    setDownloadingZip(true);
    try {
      await downloadProjectZip(files, config);
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadMd = () => {
    downloadProjectMarkdown(files, config);
  };

  return (
    <aside className="flex flex-col h-full bg-[#0F1623] border-l border-slate-800/80 min-w-0">
      {/* Header panel kanan */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-white truncate">
            File Proyek MCP
          </h2>
          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5">
            {files.length} file · {config.language === 'python' ? 'Python' : 'TypeScript'}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            title="Salin kode file aktif"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-700/80 bg-[#0B101B] hover:border-slate-500 text-[11.5px] font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-400">Disalin</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Salin</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Daftar File Proyek */}
      <div className="px-2.5 py-2 border-b border-slate-800/70 flex flex-wrap gap-1 bg-[#0C121E]">
        {files.map((file) => {
          const isActive = activeFile?.path === file.path;
          const isUpdated = recentlyUpdatedPaths.includes(file.path);
          return (
            <button
              key={file.path}
              type="button"
              onClick={() => onSelectFile(file.path)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11.5px] font-mono transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-slate-800 text-white border border-slate-700'
                  : 'text-slate-400 border border-transparent hover:bg-slate-800/45 hover:text-slate-200'
              }`}
            >
              {getFileIcon(file.language)}
              <span>{file.path}</span>
              {isUpdated && (
                <span className="text-[10px] font-sans text-emerald-400 font-medium">
                  · baru
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Info File Aktif */}
      {activeFile && (
        <div className="px-4 py-2 border-b border-slate-800/60 bg-[#0B101B] flex items-center justify-between gap-3 text-[11px] text-slate-400">
          <span className="truncate">{activeFile.description}</span>
          <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-slate-500">
            {lineCount} baris · {(byteSize / 1024).toFixed(1)} KB
          </span>
        </div>
      )}

      {/* Code Viewer */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {activeFile ? (
          <CodeViewer code={activeFile.content} language={activeFile.language} />
        ) : (
          <div className="h-full flex items-center justify-center p-6 text-[12.5px] text-slate-500">
            Belum ada file proyek. Klik Generate Kode MCP untuk memulai.
          </div>
        )}
      </div>

      {/* Action Unduh Siap Pakai */}
      <div className="p-3 border-t border-slate-800/80 bg-[#0D1320] flex items-center gap-2">
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloadingZip || files.length === 0}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-slate-100 text-slate-950 hover:bg-white disabled:opacity-60 font-semibold text-[12px] transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>{downloadingZip ? 'Menyiapkan ZIP...' : 'Unduh Semua (.zip)'}</span>
        </button>

        <button
          type="button"
          onClick={handleDownloadMd}
          disabled={files.length === 0}
          className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border border-slate-700 bg-[#0B101B] hover:border-slate-500 text-slate-200 font-medium text-[12px] transition-colors cursor-pointer whitespace-nowrap"
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span>.md</span>
        </button>
      </div>
    </aside>
  );
}
