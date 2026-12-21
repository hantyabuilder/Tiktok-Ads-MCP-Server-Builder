import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Lock, PauseCircle, Terminal } from 'lucide-react';
import type { ToolCallRecord } from '../types';
import { CodeViewer } from './CodeViewer';

interface VideoMetricRow {
  label: string;
  hookRate?: number;
  holdRate?: number;
  ctr?: number;
  spend?: number;
  diagnosis?: string;
}

function extractVideoMetrics(result: Record<string, unknown>): VideoMetricRow[] {
  const candidates = [
    ...(Array.isArray(result.audited_ads) ? result.audited_ads : []),
    ...(Array.isArray(result.rows) ? result.rows : []),
    ...(Array.isArray(result.ads) ? result.ads : []),
    ...(Array.isArray(result.flagged_weak_hook) ? result.flagged_weak_hook : []),
  ];

  const rows: VideoMetricRow[] = [];
  const seen = new Set<string>();

  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const metrics = (obj.metrics && typeof obj.metrics === 'object'
      ? (obj.metrics as Record<string, unknown>)
      : obj) as Record<string, unknown>;

    const hook = Number(metrics.hook_rate);
    const hold = Number(metrics.hold_rate);
    if (!Number.isFinite(hook) && !Number.isFinite(hold)) continue;

    const dims = (obj.dimensions && typeof obj.dimensions === 'object'
      ? (obj.dimensions as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    const label = String(
      obj.ad_name ??
        obj.name ??
        obj.ad_id ??
        dims.ad_id ??
        dims.campaign_id ??
        dims.adgroup_id ??
        `Item ${rows.length + 1}`
    );
    if (seen.has(label)) continue;
    seen.add(label);

    rows.push({
      label,
      hookRate: Number.isFinite(hook) ? hook : undefined,
      holdRate: Number.isFinite(hold) ? hold : undefined,
      ctr: Number.isFinite(Number(metrics.ctr)) ? Number(metrics.ctr) : undefined,
      spend: Number.isFinite(Number(metrics.spend)) ? Number(metrics.spend) : undefined,
      diagnosis: typeof obj.diagnosis === 'string' ? obj.diagnosis : undefined,
    });
    if (rows.length >= 6) break;
  }

  return rows;
}

export function ToolCallCard({ toolCall }: { toolCall: ToolCallRecord }) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const metricRows = extractVideoMetrics(toolCall.result);
  const argsText = JSON.stringify(toolCall.args, null, 2);
  const resultText = JSON.stringify(toolCall.result, null, 2);

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(
        JSON.stringify({ tool: toolCall.toolName, args: toolCall.args, result: toolCall.result }, null, 2)
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable in restricted browser contexts
    }
  };

  const statusMeta =
    toolCall.status === 'blocked_readonly'
      ? {
          icon: <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />,
          label: 'Diblokir Read-Only',
          textClass: 'text-amber-300',
        }
      : toolCall.status === 'paused_draft'
        ? {
            icon: <PauseCircle className="h-3.5 w-3.5 text-[#25F4EE] shrink-0" />,
            label: 'Draft Paused',
            textClass: 'text-[#25F4EE]',
          }
        : {
            icon: <Terminal className="h-3.5 w-3.5 text-emerald-400 shrink-0" />,
            label: 'Simulasi Sukses',
            textClass: 'text-emerald-300',
          };

  return (
    <div className="my-2.5 rounded-lg border border-slate-800/90 bg-[#0D1320] overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-slate-800/35 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-500 shrink-0" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />
          )}
          {statusMeta.icon}
          <span className="font-mono text-[12px] font-medium text-white truncate">
            {toolCall.toolName}
          </span>
        </div>
        <span className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${statusMeta.textClass}`}>
          {statusMeta.label}
        </span>
      </button>

      {toolCall.summary && !expanded && (
        <div className="px-3.5 pb-2.5 -mt-0.5 text-[11.5px] text-slate-400 truncate">
          {toolCall.summary}
        </div>
      )}

      {/* Ringkasan Metrik Hook & Hold Rate bila tersedia */}
      {metricRows.length > 0 && (
        <div className="px-3.5 pb-3 pt-1 border-t border-slate-800/60 overflow-x-auto">
          <table className="w-full text-[11.5px] tabular-nums">
            <thead>
              <tr className="text-slate-500 border-b border-slate-800/60">
                <th className="py-1.5 pr-3 text-left font-medium">Kreatif / ID</th>
                <th className="py-1.5 px-2 text-right font-medium">Hook Rate</th>
                <th className="py-1.5 px-2 text-right font-medium">Hold Rate</th>
                <th className="py-1.5 px-2 text-right font-medium">CTR</th>
                <th className="py-1.5 pl-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/40">
              {metricRows.map((row) => {
                const hookWeak = row.hookRate !== undefined && row.hookRate < 25;
                const holdWeak = row.holdRate !== undefined && row.holdRate < 30;
                const isWinner =
                  row.hookRate !== undefined &&
                  row.hookRate >= 30 &&
                  row.holdRate !== undefined &&
                  row.holdRate >= 35;

                return (
                  <tr key={row.label} className="text-slate-200">
                    <td className="py-1.5 pr-3 font-mono text-[11px] max-w-[160px] truncate">
                      {row.label}
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono ${
                        hookWeak ? 'text-[#FE2C55]' : 'text-emerald-300'
                      }`}
                    >
                      {row.hookRate !== undefined ? `${row.hookRate.toFixed(2)}%` : '—'}
                    </td>
                    <td
                      className={`py-1.5 px-2 text-right font-mono ${
                        holdWeak ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {row.holdRate !== undefined ? `${row.holdRate.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono text-slate-300">
                      {row.ctr !== undefined ? `${row.ctr.toFixed(2)}%` : '—'}
                    </td>
                    <td className="py-1.5 pl-2 text-right whitespace-nowrap text-[11px]">
                      {isWinner ? (
                        <span className="text-emerald-400">Winner</span>
                      ) : hookWeak ? (
                        <span className="text-[#FE2C55]">Hook Lemah</span>
                      ) : holdWeak ? (
                        <span className="text-amber-300">Hold Rendah</span>
                      ) : (
                        <span className="text-slate-400">Normal</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {expanded && (
        <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800/70 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-400">Argumen Tool Call</span>
            <button
              type="button"
              onClick={handleCopyJson}
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-400">Disalin</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Salin JSON</span>
                </>
              )}
            </button>
          </div>
          <CodeViewer code={argsText} language="json" compact />

          <div className="text-[11px] font-medium text-slate-400">Respons Simulasi MCP</div>
          <CodeViewer code={resultText} language="json" compact />
        </div>
      )}
    </div>
  );
}
