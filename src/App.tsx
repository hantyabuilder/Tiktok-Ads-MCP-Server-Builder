import { useEffect, useState } from 'react';
import { Code2, Download, MessageSquare, Sliders } from 'lucide-react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ConfigSidebar } from './components/ConfigSidebar';
import { FileExplorerPanel } from './components/FileExplorerPanel';
import { AiSettingsModal, ToolSpecModal } from './components/Modals';
import { downloadProjectZip } from './lib/exportProject';
import { generateProjectViaLocal, sendChatViaLocal } from './lib/localLlmClient';
import { generateBaselineProject } from './lib/mcpTemplates';
import type {
  AiEndpointConfig,
  ChatApiResponse,
  ChatMessage,
  GenerateProjectResponse,
  ProjectConfig,
  ProjectFile,
} from './types';

const STORAGE_CONFIG_KEY = 'tiktok_mcp_config_v1';
const STORAGE_AI_KEY = 'tiktok_mcp_ai_v1';

const DEFAULT_CONFIG: ProjectConfig = {
  language: 'python',
  transport: 'stdio',
  autoVideoMetrics: true,
  strictReadOnly: false,
  defaultAdvertiserId: '',
  currency: 'IDR',
  apiVersion: 'v1.3',
  customServerName: 'tiktok-ads-mcp-server',
};

const DEFAULT_AI_CONFIG: AiEndpointConfig = {
  provider: 'gemini',
  localBaseUrl: 'http://localhost:11434/v1',
  localModel: 'qwen2.5-coder:7b',
};

function formatTimeNow(): string {
  return new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

function createWelcomeMessage(config: ProjectConfig): ChatMessage {
  const sdkLabel = config.language === 'python' ? 'Python FastMCP' : 'TypeScript MCP SDK';
  const toolCount = config.strictReadOnly ? 4 : 6;
  return {
    id: 'welcome_init',
    role: 'assistant',
    timestamp: formatTimeNow(),
    providerLabel: 'TikTokAds MCP Studio',
    content: `Proyek awal **${config.customServerName || 'tiktok-ads-mcp-server'}** (${sdkLabel}, **${toolCount} tool**) sudah siap di panel kanan dan dapat langsung disalin atau diunduh sebagai ZIP.\n\nGunakan ruang chat ini untuk:\n- Menguji simulasi pemanggilan tool (Audit Hook & Hold Rate, Laporan Kampanye, Draft Kampanye Paused).\n- Meminta penambahan tool baru atau modifikasi langsung pada kode server.`,
  };
}

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [config, setConfig] = useState<ProjectConfig>(() =>
    loadStoredJson(STORAGE_CONFIG_KEY, DEFAULT_CONFIG)
  );
  const [aiConfig, setAiConfig] = useState<AiEndpointConfig>(() =>
    loadStoredJson(STORAGE_AI_KEY, DEFAULT_AI_CONFIG)
  );

  const [files, setFiles] = useState<ProjectFile[]>(() => generateBaselineProject(config));
  const [activeFilePath, setActiveFilePath] = useState<string>(() =>
    config.language === 'python' ? 'tiktok_ads_mcp.py' : 'src/index.ts'
  );
  const [recentlyUpdatedPaths, setRecentlyUpdatedPaths] = useState<string[]>([]);
  const [hasCustomAiEdits, setHasCustomAiEdits] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage(config)]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const [showToolSpec, setShowToolSpec] = useState(false);
  const [showAiSettings, setShowAiSettings] = useState(false);
  const [mobileTab, setMobileTab] = useState<'config' | 'chat' | 'files'>('chat');

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_AI_KEY, JSON.stringify(aiConfig));
    } catch {
      // Ignore storage quota errors
    }
  }, [aiConfig]);

  const handleConfigChange = (patch: Partial<ProjectConfig>) => {
    const nextConfig = { ...config, ...patch };
    setConfig(nextConfig);

    // Perbarui preview template otomatis bila pengguna belum menerapkan modifikasi kustom AI,
    // atau ketika bahasa SDK diganti.
    if (!hasCustomAiEdits || (patch.language && patch.language !== config.language)) {
      const nextFiles = generateBaselineProject(nextConfig);
      setFiles(nextFiles);
      setRecentlyUpdatedPaths([]);
      setHasCustomAiEdits(false);
      if (patch.language && patch.language !== config.language) {
        setActiveFilePath(patch.language === 'python' ? 'tiktok_ads_mcp.py' : 'src/index.ts');
      } else if (!nextFiles.some((f) => f.path === activeFilePath)) {
        setActiveFilePath(nextFiles[0]?.path ?? '');
      }
    }
  };

  const handleAiConfigChange = (patch: Partial<AiEndpointConfig>) => {
    setAiConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleGenerateProject = async () => {
    if (isGenerating) return;
    setIsGenerating(true);
    setMobileTab('chat');

    try {
      let result: GenerateProjectResponse;
      if (aiConfig.provider === 'local') {
        result = await generateProjectViaLocal(aiConfig, config);
      } else {
        const res = await fetch('/api/generate-project', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ config }),
        });
        const data = (await res.json()) as GenerateProjectResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `Gagal menghasilkan proyek (HTTP ${res.status}).`);
        }
        result = data;
      }

      setFiles(result.files);
      setHasCustomAiEdits(true);
      const updatedPaths = result.files.map((f) => f.path);
      setRecentlyUpdatedPaths(updatedPaths);
      const preferredMain = config.language === 'python' ? 'tiktok_ads_mcp.py' : 'src/index.ts';
      setActiveFilePath(
        result.files.some((f) => f.path === preferredMain)
          ? preferredMain
          : result.files[0]?.path ?? ''
      );

      setMessages((prev) => [
        ...prev,
        {
          id: `gen_${Date.now()}`,
          role: 'assistant',
          timestamp: formatTimeNow(),
          providerLabel: result.modelUsed,
          content: result.summary,
          codeUpdate: {
            note: `Kode lengkap berhasil di-generate untuk ${config.language === 'python' ? 'Python FastMCP' : 'TypeScript MCP SDK'} (${config.transport === 'http' ? 'Streamable HTTP' : 'stdio'}).`,
            updatedPaths,
          },
        },
      ]);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      setMessages((prev) => [
        ...prev,
        {
          id: `gen_err_${Date.now()}`,
          role: 'assistant',
          timestamp: formatTimeNow(),
          providerLabel: aiConfig.provider === 'gemini' ? 'Gemini' : 'Endpoint Lokal',
          content: '',
          error: errorMessage,
        },
      ]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSendMessage = async (text: string) => {
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: formatTimeNow(),
    };
    const nextHistory = [...messages, userMsg]
      .filter((m) => m.content)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, userMsg]);
    setIsSending(true);

    try {
      let data: ChatApiResponse;
      if (aiConfig.provider === 'local') {
        data = await sendChatViaLocal(aiConfig, text, nextHistory.slice(0, -1), config, files);
      } else {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: nextHistory.slice(0, -1),
            config,
            files,
          }),
        });
        const json = (await res.json()) as ChatApiResponse & { error?: string };
        if (!res.ok) {
          throw new Error(json.error || `Gagal mengirim pesan (HTTP ${res.status}).`);
        }
        data = json;
      }

      let updatedPaths: string[] = [];
      if (data.updatedFiles && data.updatedFiles.length > 0) {
        setFiles((prevFiles) => {
          const map = new Map(prevFiles.map((f) => [f.path, f]));
          for (const updated of data.updatedFiles ?? []) {
            map.set(updated.path, updated);
          }
          return Array.from(map.values());
        });
        updatedPaths = data.updatedFiles.map((f) => f.path);
        setRecentlyUpdatedPaths(updatedPaths);
        setHasCustomAiEdits(true);
        setActiveFilePath(updatedPaths[0]);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          timestamp: formatTimeNow(),
          providerLabel: data.modelUsed,
          content: data.reply,
          toolCalls: data.toolCalls,
          codeUpdate:
            updatedPaths.length > 0
              ? {
                  note:
                    data.codeUpdateNote ||
                    'Perubahan kode telah diterapkan ke File Explorer di sebelah kanan.',
                  updatedPaths,
                }
              : undefined,
        },
      ]);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          timestamp: formatTimeNow(),
          providerLabel: aiConfig.provider === 'gemini' ? 'Gemini' : 'Endpoint Lokal',
          content: '',
          error: errorMessage,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleResetChat = () => {
    setMessages([createWelcomeMessage(config)]);
  };

  const handleInspectFile = (path: string) => {
    setActiveFilePath(path);
    setMobileTab('files');
  };

  const handleHeaderDownload = async () => {
    await downloadProjectZip(files, config);
  };

  return (
    <div className="h-screen w-full flex flex-col bg-[#090D16] text-slate-100 overflow-hidden">
      {/* Top Bar — 3-Zone Contract */}
      <header className="h-14 shrink-0 px-5 border-b border-slate-800/80 bg-[#0B101B] flex items-center justify-between gap-8">
        <span className="text-[15px] font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          TikTokAds MCP Studio
        </span>

        <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-slate-400">
          <button
            type="button"
            onClick={() => setMobileTab('chat')}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setShowToolSpec(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Spesifikasi Tool
          </button>
          <button
            type="button"
            onClick={() => setShowAiSettings(true)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Koneksi Model
          </button>
        </nav>

        <button
          type="button"
          onClick={handleHeaderDownload}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-slate-100 text-slate-950 hover:bg-white text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>Unduh ZIP</span>
        </button>
      </header>

      {/* Switcher Mobile/Tablet */}
      <div className="lg:hidden shrink-0 grid grid-cols-3 border-b border-slate-800/80 bg-[#0F1623]">
        {[
          { id: 'config' as const, label: 'Konfigurasi', icon: Sliders },
          { id: 'chat' as const, label: 'Chat', icon: MessageSquare },
          { id: 'files' as const, label: 'File Kode', icon: Code2 },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobileTab(id)}
            className={`flex items-center justify-center gap-1.5 py-2.5 text-[12px] font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              mobileTab === id
                ? 'border-[#25F4EE] text-white'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Workspace 3 Kolom */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Kolom Kiri — Konfigurasi Proyek */}
        <div
          className={`${
            mobileTab === 'config' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-[276px] xl:w-[292px] shrink-0 h-full flex-col`}
        >
          <ConfigSidebar
            config={config}
            aiConfig={aiConfig}
            isGenerating={isGenerating}
            onConfigChange={handleConfigChange}
            onGenerateProject={handleGenerateProject}
            onOpenAiSettings={() => setShowAiSettings(true)}
          />
        </div>

        {/* Kolom Tengah — Interactive TikTok Ads MCP Chatbox (utama lebar) */}
        <div
          className={`${
            mobileTab === 'chat' ? 'flex' : 'hidden'
          } lg:flex flex-1 min-w-0 h-full flex-col`}
        >
          <ChatWorkspace
            messages={messages}
            config={config}
            aiConfig={aiConfig}
            isSending={isSending}
            onSendMessage={handleSendMessage}
            onResetChat={handleResetChat}
            onInspectFile={handleInspectFile}
          />
        </div>

        {/* Kolom Kanan — File Explorer & Download */}
        <div
          className={`${
            mobileTab === 'files' ? 'flex w-full' : 'hidden'
          } lg:flex lg:w-[390px] xl:w-[460px] shrink-0 h-full flex-col`}
        >
          <FileExplorerPanel
            files={files}
            config={config}
            activeFilePath={activeFilePath}
            recentlyUpdatedPaths={recentlyUpdatedPaths}
            onSelectFile={setActiveFilePath}
          />
        </div>
      </div>

      {showToolSpec && (
        <ToolSpecModal config={config} onClose={() => setShowToolSpec(false)} />
      )}

      {showAiSettings && (
        <AiSettingsModal
          aiConfig={aiConfig}
          onChange={handleAiConfigChange}
          onClose={() => setShowAiSettings(false)}
        />
      )}
    </div>
  );
}
