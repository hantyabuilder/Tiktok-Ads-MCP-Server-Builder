import type {
  AiEndpointConfig,
  ChatApiResponse,
  GenerateProjectResponse,
  ProjectConfig,
  ProjectFile,
  ToolCallRecord,
} from '../types';
import {
  CHAT_SANDBOX_SYSTEM_PROMPT,
  PROJECT_GENERATION_SYSTEM_PROMPT,
  buildChatUserPrompt,
  buildProjectPrompt,
  isSafeRelativePath,
  recalcVideoMetricsDeep,
} from './prompts';

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Respons model lokal tidak mengandung JSON valid.');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
}

function normalizeLocalBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL endpoint lokal tidak valid. Contoh: http://localhost:11434/v1');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Endpoint lokal harus menggunakan protokol http:// atau https://.');
  }
  return trimmed;
}

function safeParseJsonRecord(raw: unknown): Record<string, unknown> {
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

async function callLocalOpenAi(
  endpoint: AiEndpointConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const baseUrl = normalizeLocalBaseUrl(endpoint.localBaseUrl);
  const model = endpoint.localModel.trim() || 'qwen2.5-coder:7b';

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Endpoint lokal mengembalikan HTTP ${response.status}. Pastikan Ollama/llama-server aktif dan CORS diizinkan. ${errText.slice(0, 180)}`
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Respons dari endpoint lokal kosong.');
  }
  return content;
}

export async function generateProjectViaLocal(
  endpoint: AiEndpointConfig,
  config: ProjectConfig,
  instructions?: string
): Promise<GenerateProjectResponse> {
  const schemaHint = `\nFormat JSON output wajib:
{ "summary": "ringkasan Bahasa Indonesia", "files": [{ "path": "...", "language": "python|typescript|json|markdown|env|text", "content": "...", "description": "..." }] }`;
  const raw = await callLocalOpenAi(
    endpoint,
    PROJECT_GENERATION_SYSTEM_PROMPT + schemaHint,
    buildProjectPrompt(config, instructions)
  );
  const parsed = extractJsonObject(raw);
  const files = Array.isArray(parsed.files)
    ? (parsed.files as ProjectFile[]).filter(
        (f) => f && typeof f.path === 'string' && typeof f.content === 'string' && isSafeRelativePath(f.path)
      )
    : [];
  if (files.length === 0) {
    throw new Error('Model lokal tidak menghasilkan daftar file proyek yang valid.');
  }
  return {
    files,
    summary: typeof parsed.summary === 'string' ? parsed.summary : 'Proyek MCP TikTok Ads berhasil dibuat.',
    modelUsed: `Lokal · ${endpoint.localModel.trim() || 'custom'}`,
  };
}

export async function sendChatViaLocal(
  endpoint: AiEndpointConfig,
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  config: ProjectConfig,
  files: ProjectFile[]
): Promise<ChatApiResponse> {
  const raw = await callLocalOpenAi(
    endpoint,
    CHAT_SANDBOX_SYSTEM_PROMPT,
    buildChatUserPrompt(message, history, config, files)
  );
  const parsed = extractJsonObject(raw);

  const rawToolCalls = Array.isArray(parsed.toolCalls) ? parsed.toolCalls : [];
  const toolCalls: ToolCallRecord[] = rawToolCalls.map((tc, idx) => {
    const item = tc as Record<string, unknown>;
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

    const args = safeParseJsonRecord(item.args ?? item.argsJson);
    const result = recalcVideoMetricsDeep(safeParseJsonRecord(item.result ?? item.resultJson)) as Record<
      string,
      unknown
    >;

    return {
      id: typeof item.id === 'string' ? item.id : `tc_${Date.now()}_${idx}`,
      toolName,
      status,
      summary: typeof item.summary === 'string' ? item.summary : undefined,
      args,
      result,
    };
  });

  const updatedFiles = Array.isArray(parsed.updatedFiles)
    ? (parsed.updatedFiles as ProjectFile[]).filter(
        (f) => f && typeof f.path === 'string' && typeof f.content === 'string' && isSafeRelativePath(f.path)
      )
    : [];

  return {
    reply: typeof parsed.reply === 'string' ? parsed.reply : 'Permintaan diproses oleh model lokal.',
    toolCalls,
    updatedFiles: updatedFiles.length > 0 ? updatedFiles : undefined,
    codeUpdateNote: typeof parsed.codeUpdateNote === 'string' ? parsed.codeUpdateNote : undefined,
    modelUsed: `Lokal · ${endpoint.localModel.trim() || 'custom'}`,
  };
}
