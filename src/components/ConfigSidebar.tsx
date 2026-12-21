import { Loader2, RefreshCw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type { AiEndpointConfig, ProjectConfig, SdkLanguage, TransportMode } from '../types';

interface ConfigSidebarProps {
  config: ProjectConfig;
  aiConfig: AiEndpointConfig;
  isGenerating: boolean;
  onConfigChange: (patch: Partial<ProjectConfig>) => void;
  onGenerateProject: () => void;
  onOpenAiSettings: () => void;
}

export function ConfigSidebar({
  config,
  aiConfig,
  isGenerating,
  onConfigChange,
  onGenerateProject,
  onOpenAiSettings,
}: ConfigSidebarProps) {
  const sdkOptions: Array<{ value: SdkLanguage; label: string; meta: string }> = [
    { value: 'python', label: 'Python FastMCP', meta: 'httpx async' },
    { value: 'typescript', label: 'TypeScript SDK', meta: 'Zod validation' },
  ];

  const transportOptions: Array<{ value: TransportMode; label: string; meta: string }> = [
    { value: 'stdio', label: 'stdio', meta: 'Desktop / CLI lokal' },
    { value: 'http', label: 'Streamable HTTP', meta: 'Remote SSE / Bearer' },
  ];

  return (
    <aside className="flex flex-col h-full bg-[#0F1623] border-r border-slate-800/80 overflow-y-auto">
      <div className="p-4 space-y-5 flex-1">
        <div>
          <h2 className="text-[13px] font-semibold text-white tracking-tight">
            Konfigurasi Proyek
          </h2>
          <p className="text-[12px] text-slate-400 mt-1 leading-relaxed">
            Atur arsitektur server MCP untuk TikTok Marketing API v1.3 sebelum men-generate kode.
          </p>
        </div>

        {/* Nama Server */}
        <div className="space-y-1.5">
          <label
            htmlFor="server-name"
            className="block text-[12px] font-medium text-slate-300"
          >
            Nama Proyek
          </label>
          <input
            id="server-name"
            type="text"
            value={config.customServerName}
            onChange={(e) => onConfigChange({ customServerName: e.target.value })}
            placeholder="tiktok-ads-mcp-server"
            className="w-full px-3 py-2 text-[12.5px] font-mono bg-[#0B101B] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#25F4EE]/70 transition-colors"
          />
        </div>

        {/* Pilihan Bahasa SDK */}
        <div className="space-y-2">
          <span className="block text-[12px] font-medium text-slate-300">
            Bahasa &amp; SDK
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            {sdkOptions.map((opt) => {
              const active = config.language === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onConfigChange({ language: opt.value })}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#25F4EE]/10 border-[#25F4EE]/60 text-white'
                      : 'bg-[#0B101B] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span className="text-[12.5px] font-medium">{opt.label}</span>
                  <span className={`text-[11px] font-mono ${active ? 'text-[#25F4EE]' : 'text-slate-500'}`}>
                    {opt.meta}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pilihan Transport */}
        <div className="space-y-2">
          <span className="block text-[12px] font-medium text-slate-300">
            Transport MCP
          </span>
          <div className="grid grid-cols-1 gap-1.5">
            {transportOptions.map((opt) => {
              const active = config.transport === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onConfigChange({ transport: opt.value })}
                  className={`flex items-center justify-between px-3 py-2.5 rounded-md border text-left transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#FE2C55]/10 border-[#FE2C55]/60 text-white'
                      : 'bg-[#0B101B] border-slate-800/90 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span className="text-[12.5px] font-medium">{opt.label}</span>
                  <span className={`text-[11px] ${active ? 'text-[#FE2C55]' : 'text-slate-500'}`}>
                    {opt.meta}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fitur Tambahan */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800/70">
          <span className="block text-[12px] font-medium text-slate-300">
            Fitur Keamanan &amp; Metrik
          </span>

          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.autoVideoMetrics}
              onChange={(e) => onConfigChange({ autoVideoMetrics: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-[#0B101B] accent-[#25F4EE] cursor-pointer shrink-0"
            />
            <span className="text-[12.5px] leading-snug text-slate-200 group-hover:text-white">
              Auto-Hitung Video Hook &amp; Hold Rate
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Hitung 2s/Impressions &amp; 6s/2s otomatis di server.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer group">
            <input
              type="checkbox"
              checked={config.strictReadOnly}
              onChange={(e) => onConfigChange({ strictReadOnly: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-700 bg-[#0B101B] accent-emerald-500 cursor-pointer shrink-0"
            />
            <span className="text-[12.5px] leading-snug text-slate-200 group-hover:text-white">
              Mode Read-Only Ketat
              <span className="block text-[11px] text-slate-500 mt-0.5">
                Nonaktifkan tool tulis &amp; ubah status kampanye.
              </span>
            </span>
          </label>
        </div>

        {/* Default Advertiser ID & Mata Uang */}
        <div className="space-y-3 pt-2 border-t border-slate-800/70">
          <div className="space-y-1.5">
            <label
              htmlFor="adv-id"
              className="block text-[12px] font-medium text-slate-300"
            >
              Default Advertiser ID
            </label>
            <input
              id="adv-id"
              type="text"
              inputMode="numeric"
              value={config.defaultAdvertiserId}
              onChange={(e) =>
                onConfigChange({ defaultAdvertiserId: e.target.value.replace(/[^\d]/g, '') })
              }
              placeholder="7123456789012345678"
              className="w-full px-3 py-2 text-[12.5px] font-mono tabular-nums bg-[#0B101B] border border-slate-800 rounded-md text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#25F4EE]/70 transition-colors"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-slate-300">Mata Uang</span>
            <div className="flex items-center gap-1 p-0.5 bg-[#0B101B] border border-slate-800 rounded-md">
              {(['IDR', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => onConfigChange({ currency: cur })}
                  className={`px-2.5 py-1 text-[11.5px] font-mono rounded transition-colors cursor-pointer ${
                    config.currency === cur
                      ? 'bg-slate-800 text-white font-medium'
                      : 'text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Ringkasan Engine AI */}
        <div className="pt-2 border-t border-slate-800/70">
          <button
            type="button"
            onClick={onOpenAiSettings}
            className="w-full flex items-center justify-between px-3 py-2 rounded-md bg-[#0B101B] border border-slate-800 hover:border-slate-700 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-[11px] text-slate-500">Mesin AI Aktif</div>
              <div className="text-[12px] font-medium text-slate-200 truncate">
                {aiConfig.provider === 'gemini'
                  ? 'Gemini (Server Default)'
                  : `Lokal · ${aiConfig.localModel || 'OpenAI-compatible'}`}
              </div>
            </div>
            <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400 shrink-0 ml-2" />
          </button>
        </div>

        {/* Status Keamanan Ringkas */}
        <div className="flex items-start gap-2 text-[11.5px] text-slate-400 leading-relaxed pt-1">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            {config.strictReadOnly
              ? 'Read-Only aktif: hanya 4 tool pembacaan & audit yang didaftarkan.'
              : '6 tool lengkap aktif: kampanye baru dikunci status DISABLE (Paused).'}
          </span>
        </div>
      </div>

      {/* Tombol Generate Utama */}
      <div className="p-4 border-t border-slate-800/80 bg-[#0D1320]">
        <button
          type="button"
          onClick={onGenerateProject}
          disabled={isGenerating}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-md bg-[#25F4EE] text-[#061318] hover:bg-[#49f7f2] disabled:opacity-60 disabled:cursor-not-allowed font-semibold text-[12.5px] transition-colors cursor-pointer whitespace-nowrap"
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin shrink-0" />
              <span>Membuat Kode...</span>
            </>
          ) : (
            <>
              <RefreshCw className="h-4 w-4 shrink-0" />
              <span>Generate Kode MCP</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
