import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  FileCode2,
  Loader2,
  RotateCcw,
  Send,
} from 'lucide-react';
import type { AiEndpointConfig, ChatMessage, ProjectConfig } from '../types';
import { MarkdownText } from './MarkdownText';
import { ToolCallCard } from './ToolCallCard';

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  config: ProjectConfig;
  aiConfig: AiEndpointConfig;
  isSending: boolean;
  onSendMessage: (text: string) => void;
  onResetChat: () => void;
  onInspectFile: (path: string) => void;
}

const QUICK_CHIPS = [
  {
    label: 'Audit Hook & Hold Rate 7 hari',
    prompt:
      'Jalankan audit_video_creative_hook untuk 7 hari terakhir (2026-12-13 s/d 2026-12-20). Tampilkan iklan dengan hook_rate < 25% beserta saran skrip 3 detik pertama.',
  },
  {
    label: 'Deteksi CTR tinggi hold rendah',
    prompt:
      'Tarik get_integrated_report level AUCTION_AD dan deteksi video iklan yang CTR-nya tinggi namun hold_rate rendah (< 30%).',
  },
  {
    label: 'Buat draft kampanye (Paused)',
    prompt:
      'Simulasikan create_paused_campaign bernama "Promo Akhir Tahun Leads" dengan objective LEAD_GENERATION dan anggaran harian sesuai mata uang default dalam status DISABLE (Paused).',
  },
  {
    label: 'Tambah tool creative fatigue',
    prompt:
      'Tambahkan MCP tool baru bernama get_creative_fatigue_report ke kode server utama yang mendeteksi penurunan CTR dan kenaikan CPM dibandingkan periode sebelumnya, lalu perbarui README.md.',
  },
];

export function ChatWorkspace({
  messages,
  config,
  aiConfig,
  isSending,
  onSendMessage,
  onResetChat,
  onInspectFile,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const engineLabel =
    aiConfig.provider === 'gemini'
      ? 'Gemini'
      : `Lokal · ${aiConfig.localModel || 'OpenAI-compatible'}`;

  return (
    <main className="flex flex-col h-full bg-[#090D16] min-w-0">
      {/* Header panel tengah */}
      <div className="px-5 py-3 border-b border-slate-800/80 flex items-center justify-between gap-4 bg-[#0B101B]">
        <div className="min-w-0">
          <h1 className="text-[14px] font-semibold text-white truncate tracking-tight">
            Chat Sandbox &amp; Audit Iklan TikTok
          </h1>
          <div className="flex items-center gap-2 text-[11.5px] text-slate-400 mt-0.5 truncate">
            <span>{engineLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{config.language === 'python' ? 'Python FastMCP' : 'TypeScript SDK'}</span>
            <span aria-hidden="true">·</span>
            <span>{config.strictReadOnly ? 'Read-Only' : 'Aman Paused'}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onResetChat}
          disabled={isSending}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-800 hover:border-slate-600 text-[11.5px] text-slate-300 hover:text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
          <span>Reset Chat</span>
        </button>
      </div>

      {/* Area Percakapan */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              <div className="flex items-center gap-2 mb-1.5 text-[11px] text-slate-500">
                <span className="font-medium text-slate-400">
                  {isUser ? 'Anda' : msg.providerLabel || 'Asisten MCP'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{msg.timestamp}</span>
              </div>

              {isUser ? (
                <div className="max-w-[82%] rounded-xl px-4 py-2.5 bg-[#152033] border border-slate-700/70 text-[13.5px] leading-relaxed text-slate-100 whitespace-pre-wrap">
                  {msg.content}
                </div>
              ) : (
                <div className="w-full max-w-[92%] space-y-2.5">
                  {msg.error && (
                    <div className="flex items-start gap-2.5 p-3 rounded-lg border border-rose-500/40 bg-rose-950/30 text-[12.5px] text-rose-200 leading-relaxed">
                      <AlertCircle className="h-4 w-4 text-[#FE2C55] shrink-0 mt-0.5" />
                      <span>{msg.error}</span>
                    </div>
                  )}

                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="space-y-2">
                      {msg.toolCalls.map((tc) => (
                        <ToolCallCard key={tc.id} toolCall={tc} />
                      ))}
                    </div>
                  )}

                  {msg.content && (
                    <div className="rounded-xl px-4 py-3 bg-[#0F1623] border border-slate-800/80">
                      <MarkdownText content={msg.content} />
                    </div>
                  )}

                  {msg.codeUpdate && msg.codeUpdate.updatedPaths.length > 0 && (
                    <div className="rounded-lg px-3.5 py-2.5 bg-[#0D1A1F] border border-[#25F4EE]/30 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[12px] text-[#25F4EE] font-medium">
                        <span>Kode proyek diperbarui</span>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {msg.codeUpdate.updatedPaths.length} file
                        </span>
                      </div>
                      <p className="text-[12px] text-slate-300 leading-snug">
                        {msg.codeUpdate.note}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.codeUpdate.updatedPaths.map((filePath) => (
                          <button
                            key={filePath}
                            type="button"
                            onClick={() => onInspectFile(filePath)}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B101B] border border-slate-700 hover:border-[#25F4EE]/60 text-[11.5px] font-mono text-slate-200 hover:text-white transition-colors cursor-pointer"
                          >
                            <FileCode2 className="h-3 w-3 text-[#25F4EE]" />
                            <span>Lihat {filePath}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {isSending && (
          <div className="flex flex-col items-start">
            <div className="text-[11px] text-slate-500 mb-1.5">{engineLabel}</div>
            <div className="rounded-xl px-4 py-3 bg-[#0F1623] border border-slate-800/80 flex items-center gap-2.5 text-[12.5px] text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-[#25F4EE]" />
              <span>Memproses simulasi tool &amp; menyusun respons...</span>
            </div>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Quick Chips + Input Composer */}
      <div className="px-5 pt-3 pb-4 border-t border-slate-800/80 bg-[#0B101B] space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {QUICK_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={isSending}
              onClick={() => onSendMessage(chip.prompt)}
              className="px-3 py-1.5 rounded-md border border-slate-800 bg-[#0F1623] hover:border-[#25F4EE]/50 hover:text-white text-[11.5px] text-slate-300 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="flex items-end gap-2 rounded-lg border border-slate-700/80 bg-[#0F1623] px-3 py-2 focus-within:border-[#25F4EE]/70 transition-colors">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            disabled={isSending}
            placeholder="Uji simulasi audit video TikTok atau minta tambah tool baru ke kode server..."
            className="flex-1 resize-none bg-transparent text-[13.5px] text-slate-100 placeholder:text-slate-500 focus:outline-none py-1 max-h-40 leading-relaxed"
          />
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSending || !input.trim()}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-[#FE2C55] hover:bg-[#ff4267] disabled:bg-slate-800 disabled:text-slate-500 text-white text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5 shrink-0" />
            <span>Kirim</span>
          </button>
        </div>
        <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2">
          <span>
            Catatan: eksekusi tool di chat menggunakan data simulasi sandbox; file kode di kanan memanggil API v1.3 asli.
          </span>
          <span className="hidden sm:inline whitespace-nowrap shrink-0">
            Enter kirim · Shift+Enter baris baru
          </span>
        </div>
      </div>
    </main>
  );
}
