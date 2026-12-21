import { X } from 'lucide-react';
import type { AiEndpointConfig, ProjectConfig } from '../types';

interface ModalShellProps {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}

function ModalShell({ title, subtitle, onClose, children }: ModalShellProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-[#0F1623] border border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-800 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-semibold text-white">{title}</h2>
            <p className="text-[12.5px] text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Tutup dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

const TOOL_SPECS = [
  {
    name: 'list_advertiser_accounts',
    endpoint: 'GET /oauth2/advertiser/get/ & /advertiser/info/',
    access: 'Baca',
    description:
      'Mengambil daftar advertiser_id, nama bisnis, mata uang, status akun, dan saldo yang terhubung dengan token.',
  },
  {
    name: 'get_integrated_report',
    endpoint: 'GET /report/integrated/get/',
    access: 'Baca',
    description:
      'Menarik spend, impressions, clicks, ctr, cpc, cpm, conversion, cost_per_conversion, video_watched_2s, video_watched_6s, video_views_p100 pada level AUCTION_CAMPAIGN, AUCTION_ADGROUP, atau AUCTION_AD.',
  },
  {
    name: 'audit_video_creative_hook',
    endpoint: 'GET /report/integrated/get/ (AUCTION_AD)',
    access: 'Baca',
    description:
      'Mendeteksi video dengan hook_rate < 25% atau CTR tinggi namun hold_rate rendah (< 30%), lengkap dengan rekomendasi perbaikan skrip 3 detik pertama.',
  },
  {
    name: 'list_custom_audiences',
    endpoint: 'GET /dmp/custom_audience/list/',
    access: 'Baca',
    description:
      'Mengambil daftar DMP Custom Audiences & Lookalike Audiences yang tersedia pada akun pengiklan.',
  },
  {
    name: 'create_paused_campaign',
    endpoint: 'POST /campaign/create/',
    access: 'Tulis (Terkunci Paused)',
    description:
      'Membuat kampanye LEAD_GENERATION, WEB_CONVERSIONS, TRAFFIC, atau REACH dengan status wajib DISABLE (Paused) demi keamanan saldo iklan.',
  },
  {
    name: 'update_ad_status',
    endpoint: 'POST /{entity}/status/update/',
    access: 'Tulis',
    description:
      'Menjeda (DISABLE) atau mengaktifkan (ENABLE) kampanye, ad group, atau iklan berdasarkan ID.',
  },
];

export function ToolSpecModal({
  config,
  onClose,
}: {
  config: ProjectConfig;
  onClose: () => void;
}) {
  return (
    <ModalShell
      title="Spesifikasi 6 MCP Tools TikTok Ads"
      subtitle="Referensi endpoint TikTok for Business Marketing API v1.3 dan rumus metrik video otomatis."
      onClose={onClose}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-3 border-b border-slate-800">
        <div className="p-3 rounded-lg bg-[#0B101B] border border-slate-800">
          <div className="text-[11.5px] text-slate-400">Rumus Hook Rate (Server-Side)</div>
          <div className="font-mono text-[12px] text-[#25F4EE] mt-1 tabular-nums">
            (video_watched_2s / impressions) * 100
          </div>
        </div>
        <div className="p-3 rounded-lg bg-[#0B101B] border border-slate-800">
          <div className="text-[11.5px] text-slate-400">Rumus Hold Rate (Server-Side)</div>
          <div className="font-mono text-[12px] text-emerald-300 mt-1 tabular-nums">
            (video_watched_6s / video_watched_2s) * 100
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="py-2 pr-3 text-left font-medium">Tool</th>
              <th className="py-2 px-2 text-left font-medium">Akses</th>
              <th className="py-2 pl-2 text-left font-medium">Fungsi &amp; Endpoint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {TOOL_SPECS.map((tool) => {
              const isMutating = tool.access.startsWith('Tulis');
              const disabled = config.strictReadOnly && isMutating;
              return (
                <tr key={tool.name} className={disabled ? 'opacity-50' : ''}>
                  <td className="py-2.5 pr-3 align-top font-mono text-[11.5px] text-white whitespace-nowrap">
                    {tool.name}
                  </td>
                  <td className="py-2.5 px-2 align-top whitespace-nowrap text-[11.5px]">
                    <span className={disabled ? 'text-amber-300' : isMutating ? 'text-[#FE2C55]' : 'text-emerald-300'}>
                      {disabled ? 'Nonaktif (Read-Only)' : tool.access}
                    </span>
                  </td>
                  <td className="py-2.5 pl-2 align-top text-slate-300 leading-relaxed">
                    <div>{tool.description}</div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {tool.endpoint}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </ModalShell>
  );
}

export function AiSettingsModal({
  aiConfig,
  onChange,
  onClose,
}: {
  aiConfig: AiEndpointConfig;
  onChange: (patch: Partial<AiEndpointConfig>) => void;
  onClose: () => void;
}) {
  return (
    <ModalShell
      title="Koneksi Model AI"
      subtitle="Pilih Gemini bawaan server atau sambungkan ke endpoint lokal OpenAI-compatible (Ollama / llama-server)."
      onClose={onClose}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange({ provider: 'gemini' })}
          className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
            aiConfig.provider === 'gemini'
              ? 'bg-[#25F4EE]/10 border-[#25F4EE]/60 text-white'
              : 'bg-[#0B101B] border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <div className="text-[13px] font-semibold">Gemini (Bawaan Server)</div>
          <div className="text-[11.5px] text-slate-400 mt-1 leading-relaxed">
            Berjalan langsung melalui rute backend aplikasi tanpa perlu pengaturan tambahan.
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChange({ provider: 'local' })}
          className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
            aiConfig.provider === 'local'
              ? 'bg-[#FE2C55]/10 border-[#FE2C55]/60 text-white'
              : 'bg-[#0B101B] border-slate-800 text-slate-300 hover:border-slate-600'
          }`}
        >
          <div className="text-[13px] font-semibold">Endpoint Lokal OpenAI-Compatible</div>
          <div className="text-[11.5px] text-slate-400 mt-1 leading-relaxed">
            Terhubung langsung dari browser ke Ollama atau llama-server di komputer Anda.
          </div>
        </button>
      </div>

      {aiConfig.provider === 'local' && (
        <div className="space-y-3.5 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onChange({
                  localBaseUrl: 'http://localhost:11434/v1',
                  localModel: 'qwen2.5-coder:7b',
                })
              }
              className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:border-slate-500 text-[11.5px] text-slate-200 cursor-pointer"
            >
              Preset Ollama (11434)
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  localBaseUrl: 'http://localhost:8080/v1',
                  localModel: 'local-model',
                })
              }
              className="px-2.5 py-1.5 rounded-md border border-slate-700 bg-[#0B101B] hover:border-slate-500 text-[11.5px] text-slate-200 cursor-pointer"
            >
              Preset llama-server (8080)
            </button>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="local-base-url" className="block text-[12px] font-medium text-slate-300">
              Base URL OpenAI-Compatible
            </label>
            <input
              id="local-base-url"
              type="url"
              value={aiConfig.localBaseUrl}
              onChange={(e) => onChange({ localBaseUrl: e.target.value })}
              placeholder="http://localhost:11434/v1"
              className="w-full px-3 py-2 rounded-md bg-[#0B101B] border border-slate-800 font-mono text-[12.5px] text-slate-100 focus:outline-none focus:border-[#25F4EE]/70"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="local-model" className="block text-[12px] font-medium text-slate-300">
              Nama Model Lokal
            </label>
            <input
              id="local-model"
              type="text"
              value={aiConfig.localModel}
              onChange={(e) => onChange({ localModel: e.target.value })}
              placeholder="qwen2.5-coder:7b"
              className="w-full px-3 py-2 rounded-md bg-[#0B101B] border border-slate-800 font-mono text-[12.5px] text-slate-100 focus:outline-none focus:border-[#25F4EE]/70"
            />
          </div>

          <p className="text-[11.5px] text-slate-400 leading-relaxed">
            Pastikan server lokal Anda mengizinkan CORS dari origin aplikasi ini (misalnya pada Ollama gunakan environment variable <code className="font-mono text-[#25F4EE]">OLLAMA_ORIGINS=*</code>).
          </p>
        </div>
      )}

      <div className="flex justify-end pt-2 border-t border-slate-800">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-md bg-[#25F4EE] text-[#061318] font-semibold text-[12.5px] hover:bg-[#49f7f2] transition-colors cursor-pointer"
        >
          Simpan Pengaturan
        </button>
      </div>
    </ModalShell>
  );
}
