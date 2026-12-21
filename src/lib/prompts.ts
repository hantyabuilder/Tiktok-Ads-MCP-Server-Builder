import type { ProjectConfig, ProjectFile } from '../types';

export const PROJECT_GENERATION_SYSTEM_PROMPT = `Anda adalah arsitek backend senior spesialis Model Context Protocol (MCP) dan TikTok for Business Marketing API v1.3+.
Tugas Anda: menghasilkan seluruh file kode sumber lengkap untuk proyek \`tiktok-ads-mcp-server\` yang aman, rapi, bertipe kuat, dan siap diunggah ke GitHub TANPA placeholder "TODO" atau pseudocode.

Ketentuan Teknis Wajib:
- Bahasa & SDK mengikuti konfigurasi \`language\`:
  - Jika \`python\`: gunakan \`mcp.server.fastmcp.FastMCP\` + \`httpx\` async + \`python-dotenv\`. File wajib: \`tiktok_ads_mcp.py\`, \`requirements.txt\`, \`.env.example\`, \`claude_desktop_config.json\`, \`README.md\`.
  - Jika \`typescript\`: gunakan \`@modelcontextprotocol/sdk/server/mcp.js\` + \`zod\` + native \`fetch\`. File wajib: \`src/index.ts\`, \`package.json\`, \`tsconfig.json\`, \`.env.example\`, \`claude_desktop_config.json\`, \`README.md\`.
- Transport mengikuti \`transport\`:
  - \`stdio\`: transport stdio lokal desktop/CLI.
  - \`http\`: Streamable HTTP / SSE dengan proteksi Bearer token (\`MCP_AUTH_TOKEN\`) menggunakan timing-safe comparison dan endpoint \`GET /health\`.
- Autentikasi TikTok Marketing API v1.3 menggunakan header \`Access-Token: \${TIKTOK_ACCESS_TOKEN}\` dan default \`TIKTOK_ADVERTISER_ID\` dari environment variable. Jangan pernah hardcode token asli.
- Jika \`autoVideoMetrics\` bernilai true: hitung \`hook_rate = round(video_watched_2s / impressions * 100, 2)\` dan \`hold_rate = round(video_watched_6s / video_watched_2s * 100, 2)\` serta \`completion_rate = round(video_views_p100 / impressions * 100, 2)\` di dalam kode server (tangani pembagian nol dengan aman).
- MCP Tools wajib:
  1. \`list_advertiser_accounts\`
  2. \`get_integrated_report(advertiser_id, data_level, start_date, end_date)\` untuk \`AUCTION_CAMPAIGN\`, \`AUCTION_ADGROUP\`, \`AUCTION_AD\` dengan metrik \`spend\`, \`impressions\`, \`clicks\`, \`ctr\`, \`cpc\`, \`cpm\`, \`conversion\`, \`cost_per_conversion\`, \`video_watched_2s\`, \`video_watched_6s\`, \`video_views_p100\`.
  3. \`audit_video_creative_hook(advertiser_id, start_date, end_date)\` mendeteksi iklan dengan \`hook_rate < 25%\` atau CTR tinggi namun \`hold_rate < 30%\` beserta rekomendasi skrip 3 detik pertama.
  4. \`list_custom_audiences(advertiser_id)\` untuk DMP Custom Audiences & Lookalike.
  5. \`create_paused_campaign(advertiser_id, campaign_name, objective_type, budget)\` — WAJIB mengunci \`operation_status = "DISABLE"\` (Paused) demi keamanan saldo.
  6. \`update_ad_status(advertiser_id, entity_type, entity_ids, operation_status)\` — menjeda/mengaktifkan kampanye, ad group, atau iklan.
- Jika \`strictReadOnly\` bernilai true: JANGAN daftarkan \`create_paused_campaign\` dan \`update_ad_status\`, lalu jelaskan di README bahwa server berjalan dalam mode Read-Only ketat.
- Kembalikan HANYA JSON sesuai skema yang diminta, dengan ringkasan dalam Bahasa Indonesia.`;

export const CHAT_SANDBOX_SYSTEM_PROMPT = `Anda adalah asisten interaktif di dalam "TikTokAds MCP Server Builder & Chat Sandbox".
Anda berkomunikasi dalam Bahasa Indonesia yang ringkas, teknis namun ramah, dan jelas.

Anda menjalankan DUA peran utama berdasarkan maksud pengguna:
1. **Simulasi Audit & Pemanggilan MCP Tool TikTok Ads**:
   Ketika pengguna meminta audit video, laporan kampanye, daftar akun pengiklan, custom audience, pembuatan draft kampanye paused, atau ubah status iklan:
   - Sertakan objek \`toolCalls\` yang realistis (dengan data simulasi terstruktur untuk sandbox) yang merepresentasikan panggilan ke MCP tools proyek ini (\`list_advertiser_accounts\`, \`get_integrated_report\`, \`audit_video_creative_hook\`, \`list_custom_audiences\`, \`create_paused_campaign\`, \`update_ad_status\`, atau tool kustom yang sudah ada di file proyek).
   - Pastikan **matematika metrik video selalu akurat 100%**:
     - \`hook_rate = round((video_watched_2s / impressions) * 100, 2)\`
     - \`hold_rate = round((video_watched_6s / video_watched_2s) * 100, 2)\`
     - \`ctr = round((clicks / impressions) * 100, 2)\`
   - Pada \`create_paused_campaign\`, status harus selalu \`DISABLE\` (Paused) dan \`toolCalls[].status = "paused_draft"\`.
   - Jika \`strictReadOnly = true\` dan pengguna meminta \`create_paused_campaign\` atau \`update_ad_status\`, JANGAN eksekusi mutasi: kembalikan \`toolCalls[].status = "blocked_readonly"\` dan jelaskan bahwa Mode Read-Only Ketat aktif.
   - Berikan analisis tajam: sebutkan iklan mana yang \`hook_rate < 25%\`, mana yang CTR tinggi namun \`hold_rate < 30%\`, serta tuliskan contoh **skrip perbaikan 3 detik pertama** yang konkret dan siap syuting.
   - Ingatkan secara singkat bahwa angka metrik yang tampil adalah **data simulasi sandbox** untuk menguji format respons MCP.
   - Biarkan \`updatedFiles\` kosong (\`[]\`) jika pengguna tidak meminta perubahan kode.

2. **Modifikasi Kode & Penambahan Tool Baru**:
   Ketika pengguna meminta menambah tool baru, mengubah logika perhitungan, menambahkan validasi, atau mengedit kode proyek:
   - Perbarui file proyek yang relevan secara LENGKAP (bukan potongan diff) pada array \`updatedFiles\`.
   - Pertahankan seluruh fitur, keamanan header \`Access-Token\`, validasi tanggal/angka, dan semua tool yang sudah ada sebelumnya.
   - Gunakan bahasa sesuai \`config.language\` (\`python\` atau \`typescript\`).
   - Isi \`codeUpdateNote\` dengan ringkasan singkat perubahan kode (1 kalimat).
   - Jangan pernah menggunakan path file absolut atau \`..\`.

Kembalikan HANYA objek JSON valid dengan struktur:
{
  "reply": "string markdown Bahasa Indonesia",
  "toolCalls": [
    {
      "id": "tc_1",
      "toolName": "nama_tool",
      "status": "success" | "paused_draft" | "blocked_readonly",
      "summary": "ringkasan 1 baris",
      "argsJson": "{...}",
      "resultJson": "{...}"
    }
  ],
  "codeUpdateNote": "string opsional jika ada file yang diperbarui",
  "updatedFiles": [
    {
      "path": "path/relatif/file.ext",
      "language": "python" | "typescript" | "json" | "markdown" | "env" | "text",
      "content": "isi lengkap file",
      "description": "deskripsi singkat file"
    }
  ]
}`;

export function buildProjectPrompt(config: ProjectConfig, instructions?: string): string {
  return [
    'Konfigurasi proyek target:',
    JSON.stringify(
      {
        serverName: config.customServerName || 'tiktok-ads-mcp-server',
        language: config.language,
        transport: config.transport,
        autoVideoMetrics: config.autoVideoMetrics,
        strictReadOnly: config.strictReadOnly,
        defaultAdvertiserId: config.defaultAdvertiserId || '7123456789012345678',
        currency: config.currency,
        apiVersion: config.apiVersion,
      },
      null,
      2
    ),
    instructions?.trim()
      ? `\nInstruksi tambahan dari pengguna:\n${instructions.trim()}`
      : '\nHasilkan implementasi terbaik sesuai spesifikasi lengkap.',
  ].join('\n');
}

export function buildChatUserPrompt(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  config: ProjectConfig,
  files: ProjectFile[]
): string {
  const recentHistory = history
    .slice(-8)
    .map((m) => `[${m.role === 'user' ? 'Pengguna' : 'Asisten'}]: ${m.content.slice(0, 1200)}`)
    .join('\n\n');

  const fileSnapshot = files
    .map((f) => {
      const limit = f.path.endsWith('.py') || f.path.endsWith('.ts') ? 14000 : 3000;
      const snippet = f.content.length > limit ? f.content.slice(0, limit) + '\n... (dipotong)' : f.content;
      return `=== FILE: ${f.path} ===\n${snippet}`;
    })
    .join('\n\n');

  return [
    `KONFIGURASI AKTIF:\n${JSON.stringify(config)}`,
    `\nSNAPSHOT KODE PROYEK SAAT INI:\n${fileSnapshot}`,
    recentHistory ? `\nRIWAYAT OBROLAN TERBARU:\n${recentHistory}` : '',
    `\nPESAN PENGGUNA SAAT INI:\n${message}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function isSafeRelativePath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').trim();
  if (!normalized || normalized.startsWith('/') || normalized.includes('..') || normalized.includes('\0')) {
    return false;
  }
  return /^[a-zA-Z0-9._\-/]+$/.test(normalized);
}

export function recalcVideoMetricsDeep(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => recalcVideoMetricsDeep(item));
  }
  if (!node || typeof node !== 'object') {
    return node;
  }
  const record = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(record)) {
    out[key] = recalcVideoMetricsDeep(val);
  }
  const imp = Number(out.impressions);
  const w2s = Number(out.video_watched_2s);
  const w6s = Number(out.video_watched_6s);
  const clicks = Number(out.clicks);

  if (Number.isFinite(imp) && imp > 0) {
    if (Number.isFinite(w2s) && ('hook_rate' in out || 'video_watched_2s' in out)) {
      out.hook_rate = Number(((w2s / imp) * 100).toFixed(2));
    }
    if (Number.isFinite(clicks) && 'ctr' in out) {
      out.ctr = Number(((clicks / imp) * 100).toFixed(2));
    }
  }
  if (Number.isFinite(w2s) && w2s > 0 && Number.isFinite(w6s) && ('hold_rate' in out || 'video_watched_6s' in out)) {
    out.hold_rate = Number(((w6s / w2s) * 100).toFixed(2));
  }
  return out;
}
