import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import {
  CHAT_SANDBOX_SYSTEM_PROMPT,
  PROJECT_GENERATION_SYSTEM_PROMPT,
  buildChatUserPrompt,
  buildProjectPrompt,
  isSafeRelativePath,
  recalcVideoMetricsDeep,
} from './src/lib/prompts.ts';
import type { ProjectConfig, ProjectFile, ToolCallRecord } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? '3000');
const GEMINI_MODEL = 'gemini-helium';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum tersedia di server. Periksa panel Settings > Secrets di AI Studio.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403/.test(raw)) {
    return {
      status: 403,
      message: 'Akses Gemini API ditolak. Periksa API key Anda di panel Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Kuota Gemini API sementara tercapai. Tunggu beberapa saat atau tingkatkan kuota pada Settings > Secrets.',
    };
  }
  if (/NOT_FOUND|404/.test(raw)) {
    return {
      status: 404,
      message: 'Model Gemini tidak ditemukan. Pastikan konfigurasi model aktif.',
    };
  }
  return { status: 500, message: raw || 'Terjadi kesalahan saat menghubungi Gemini API.' };
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return { raw };
    }
  }
  return {};
}

function normalizeConfig(input: unknown): ProjectConfig {
  const raw = (input ?? {}) as Partial<ProjectConfig>;
  return {
    language: raw.language === 'typescript' ? 'typescript' : 'python',
    transport: raw.transport === 'http' ? 'http' : 'stdio',
    autoVideoMetrics: raw.autoVideoMetrics !== false,
    strictReadOnly: raw.strictReadOnly === true,
    defaultAdvertiserId: String(raw.defaultAdvertiserId ?? '').replace(/[^\d]/g, '').slice(0, 32),
    currency: raw.currency === 'USD' ? 'USD' : 'IDR',
    apiVersion: 'v1.3',
    customServerName: String(raw.customServerName ?? 'tiktok-ads-mcp-server').slice(0, 64),
  };
}

function sanitizeFiles(rawFiles: unknown): ProjectFile[] {
  if (!Array.isArray(rawFiles)) return [];
  const validLangs = new Set(['python', 'typescript', 'json', 'markdown', 'env', 'text']);
  return rawFiles
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => {
      const filePath = String(item.path ?? '').replace(/\\/g, '/').trim();
      const langRaw = String(item.language ?? 'text');
      const language = (validLangs.has(langRaw) ? langRaw : 'text') as ProjectFile['language'];
      return {
        path: filePath,
        language,
        content: String(item.content ?? ''),
        description: String(item.description ?? ''),
      };
    })
    .filter((f) => isSafeRelativePath(f.path) && f.content.length > 0);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      model: GEMINI_MODEL,
    });
  });

  app.post('/api/generate-project', async (req: Request, res: Response) => {
    try {
      const config = normalizeConfig(req.body?.config);
      const instructions =
        typeof req.body?.instructions === 'string' ? req.body.instructions.slice(0, 2000) : undefined;

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: PROJECT_GENERATION_SYSTEM_PROMPT,
        input: buildProjectPrompt(config, instructions),
        generation_config: { thinking_level: 'medium' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {
                type: 'string',
                description: 'Ringkasan singkat Bahasa Indonesia mengenai proyek yang dihasilkan.',
              },
              files: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    language: {
                      type: 'string',
                      enum: ['python', 'typescript', 'json', 'markdown', 'env', 'text'],
                    },
                    content: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['path', 'language', 'content', 'description'],
                },
              },
            },
            required: ['summary', 'files'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini tidak mengembalikan output teks.' });
        return;
      }

      const parsed = JSON.parse(rawText) as { summary?: string; files?: unknown };
      const files = sanitizeFiles(parsed.files);
      if (files.length === 0) {
        res.status(502).json({ error: 'Daftar file yang dihasilkan kosong atau tidak valid.' });
        return;
      }

      res.json({
        summary: parsed.summary || 'Kode sumber tiktok-ads-mcp-server berhasil diperbarui.',
        files,
        modelUsed: 'Gemini',
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
      if (!message) {
        res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
        return;
      }

      const config = normalizeConfig(req.body?.config);
      const files = sanitizeFiles(req.body?.files);
      const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
      const history = rawHistory
        .filter(
          (item: unknown): item is { role: 'user' | 'assistant'; content: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as Record<string, unknown>).role === 'user' ||
              (item as Record<string, unknown>).role === 'assistant') &&
            typeof (item as Record<string, unknown>).content === 'string'
        )
        .slice(-10);

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: CHAT_SANDBOX_SYSTEM_PROMPT,
        input: buildChatUserPrompt(message.slice(0, 4000), history, config, files),
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Jawaban Bahasa Indonesia dalam markdown bersih.',
              },
              toolCalls: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    toolName: { type: 'string' },
                    status: {
                      type: 'string',
                      enum: ['success', 'paused_draft', 'blocked_readonly'],
                    },
                    summary: { type: 'string' },
                    argsJson: {
                      type: 'string',
                      description: 'JSON string berisi argumen pemanggilan tool.',
                    },
                    resultJson: {
                      type: 'string',
                      description: 'JSON string berisi respons simulasi tool.',
                    },
                  },
                  required: ['id', 'toolName', 'status', 'argsJson', 'resultJson'],
                },
              },
              codeUpdateNote: {
                type: 'string',
                description: 'Catatan singkat jika ada file proyek yang diubah atau ditambahkan.',
              },
              updatedFiles: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    path: { type: 'string' },
                    language: {
                      type: 'string',
                      enum: ['python', 'typescript', 'json', 'markdown', 'env', 'text'],
                    },
                    content: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['path', 'language', 'content', 'description'],
                },
              },
            },
            required: ['reply', 'toolCalls'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini tidak mengembalikan respons chat.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        reply?: string;
        toolCalls?: Array<Record<string, unknown>>;
        codeUpdateNote?: string;
        updatedFiles?: unknown;
      };

      const toolCalls: ToolCallRecord[] = (parsed.toolCalls ?? []).map((item, idx) => {
        const toolName = String(item.toolName ?? 'mcp_tool');
        const isMutating = toolName === 'create_paused_campaign' || toolName === 'update_ad_status';
        const status: ToolCallRecord['status'] =
          config.strictReadOnly && isMutating
            ? 'blocked_readonly'
            : item.status === 'paused_draft' || toolName === 'create_paused_campaign'
              ? 'paused_draft'
              : item.status === 'blocked_readonly'
                ? 'blocked_readonly'
                : 'success';

        return {
          id: typeof item.id === 'string' && item.id ? item.id : `tc_${Date.now()}_${idx}`,
          toolName,
          status,
          summary: typeof item.summary === 'string' ? item.summary : undefined,
          args: safeParseJsonObject(item.argsJson),
          result: recalcVideoMetricsDeep(safeParseJsonObject(item.resultJson)) as Record<
            string,
            unknown
          >,
        };
      });

      const updatedFiles = sanitizeFiles(parsed.updatedFiles);

      res.json({
        reply: parsed.reply || 'Permintaan telah diproses.',
        toolCalls,
        updatedFiles: updatedFiles.length > 0 ? updatedFiles : undefined,
        codeUpdateNote: parsed.codeUpdateNote || undefined,
        modelUsed: 'Gemini',
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TikTokAds MCP Studio server running on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
