import type { ProjectConfig, ProjectFile } from '../types';

function sanitizeServerName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || 'tiktok-ads-mcp-server';
}

function buildEnvExample(config: ProjectConfig): string {
  const advDefault = config.defaultAdvertiserId.trim() || '7123456789012345678';
  const httpVars =
    config.transport === 'http'
      ? `
# Konfigurasi transport Streamable HTTP / SSE (Remote)
MCP_HOST=0.0.0.0
MCP_PORT=8080
MCP_AUTH_TOKEN=ganti_dengan_token_rahasia_panjang_anda
`
      : '';

  return `# Token akses dari TikTok for Business Developer Portal (Marketing API ${config.apiVersion})
TIKTOK_ACCESS_TOKEN=YOUR_TIKTOK_MARKETING_API_ACCESS_TOKEN

# Advertiser ID default jika tool tidak menerima parameter advertiser_id eksplisit
TIKTOK_ADVERTISER_ID=${advDefault}

# Versi & base URL TikTok Business API (opsional, default v1.3)
TIKTOK_API_BASE_URL=https://business-api.tiktok.com/open_api/${config.apiVersion}

# App ID & Secret (opsional, hanya dibutuhkan untuk alur OAuth refresh token)
TIKTOK_APP_ID=YOUR_APP_ID
TIKTOK_APP_SECRET=YOUR_APP_SECRET

# Batas keamanan anggaran default (${config.currency}) untuk validasi create_paused_campaign
TIKTOK_DEFAULT_CURRENCY=${config.currency}
TIKTOK_MAX_DAILY_BUDGET=${config.currency === 'IDR' ? '10000000' : '1000'}
${httpVars}`;
}

function buildClaudeConfig(config: ProjectConfig, serverName: string): string {
  if (config.transport === 'http') {
    return JSON.stringify(
      {
        mcpServers: {
          [serverName]: {
            url: 'http://localhost:8080/mcp',
            headers: {
              Authorization: 'Bearer ${MCP_AUTH_TOKEN}',
            },
          },
        },
      },
      null,
      2
    );
  }

  if (config.language === 'python') {
    return JSON.stringify(
      {
        mcpServers: {
          [serverName]: {
            command: 'python',
            args: ['/absolute/path/to/tiktok-ads-mcp-server/tiktok_ads_mcp.py'],
            env: {
              TIKTOK_ACCESS_TOKEN: 'YOUR_TIKTOK_MARKETING_API_ACCESS_TOKEN',
              TIKTOK_ADVERTISER_ID: config.defaultAdvertiserId.trim() || '7123456789012345678',
              TIKTOK_DEFAULT_CURRENCY: config.currency,
            },
          },
        },
      },
      null,
      2
    );
  }

  return JSON.stringify(
    {
      mcpServers: {
        [serverName]: {
          command: 'node',
          args: ['/absolute/path/to/tiktok-ads-mcp-server/dist/index.js'],
          env: {
            TIKTOK_ACCESS_TOKEN: 'YOUR_TIKTOK_MARKETING_API_ACCESS_TOKEN',
            TIKTOK_ADVERTISER_ID: config.defaultAdvertiserId.trim() || '7123456789012345678',
            TIKTOK_DEFAULT_CURRENCY: config.currency,
          },
        },
      },
    },
    null,
    2
  );
}

function buildPythonMain(config: ProjectConfig, serverName: string): string {
  const mutatingTools = config.strictReadOnly
    ? `
# Mode Read-Only Ketat aktif:
# Tool create_paused_campaign dan update_ad_status sengaja tidak didaftarkan
# agar agen AI tidak dapat membuat atau mengubah status kampanye/iklan.`
    : `

@mcp.tool()
async def create_paused_campaign(
    campaign_name: str,
    objective_type: Literal["LEAD_GENERATION", "WEB_CONVERSIONS", "TRAFFIC", "REACH"],
    budget: float,
    advertiser_id: Optional[str] = None,
    budget_mode: Literal["BUDGET_MODE_DAY", "BUDGET_MODE_TOTAL"] = "BUDGET_MODE_DAY",
) -> dict[str, Any]:
    """
    Membuat kampanye TikTok Ads baru dalam status WAJIB PAUSED (OPERATION_STATUS_DISABLE)
    demi keamanan saldo iklan. Pengguna harus mengaktifkan manual setelah meninjau setup.
    """
    aid = _resolve_advertiser_id(advertiser_id)
    name = campaign_name.strip()
    if len(name) < 3 or len(name) > 512:
        raise ValueError("campaign_name harus terdiri dari 3 hingga 512 karakter.")
    if budget <= 0:
        raise ValueError("budget harus lebih besar dari 0.")
    if budget > MAX_DAILY_BUDGET:
        raise ValueError(
            f"budget ({budget}) melebihi batas keamanan TIKTOK_MAX_DAILY_BUDGET ({MAX_DAILY_BUDGET})."
        )

    payload = {
        "advertiser_id": aid,
        "campaign_name": name,
        "objective_type": objective_type,
        "budget_mode": budget_mode,
        "budget": round(float(budget), 2),
        # Hardcoded Paused demi proteksi saldo iklan
        "operation_status": "DISABLE",
    }

    data = await _tiktok_request("POST", "/campaign/create/", json_body=payload)
    return {
        "status": "CREATED_PAUSED",
        "advertiser_id": aid,
        "campaign_id": data.get("campaign_id"),
        "campaign_name": name,
        "objective_type": objective_type,
        "budget_mode": budget_mode,
        "budget": round(float(budget), 2),
        "currency": DEFAULT_CURRENCY,
        "operation_status": "DISABLE",
        "safety_note": "Kampanye dibuat dalam status PAUSED. Aktifkan secara sadar lewat Ads Manager atau update_ad_status.",
    }


@mcp.tool()
async def update_ad_status(
    entity_type: Literal["CAMPAIGN", "ADGROUP", "AD"],
    entity_ids: list[str],
    operation_status: Literal["ENABLE", "DISABLE"],
    advertiser_id: Optional[str] = None,
) -> dict[str, Any]:
    """
    Menjeda (DISABLE) atau mengaktifkan (ENABLE) kampanye, ad group, atau iklan berdasarkan daftar ID.
    """
    aid = _resolve_advertiser_id(advertiser_id)
    cleaned_ids = [str(item).strip() for item in entity_ids if str(item).strip()]
    if not cleaned_ids:
        raise ValueError("entity_ids tidak boleh kosong.")
    if len(cleaned_ids) > 20:
        raise ValueError("Maksimal 20 entity_ids per permintaan.")

    endpoint_map = {
        "CAMPAIGN": ("/campaign/status/update/", "campaign_ids"),
        "ADGROUP": ("/adgroup/status/update/", "adgroup_ids"),
        "AD": ("/ad/status/update/", "ad_ids"),
    }
    endpoint, id_field = endpoint_map[entity_type]

    payload = {
        "advertiser_id": aid,
        id_field: cleaned_ids,
        "operation_status": operation_status,
    }
    data = await _tiktok_request("POST", endpoint, json_body=payload)
    return {
        "advertiser_id": aid,
        "entity_type": entity_type,
        "requested_ids": cleaned_ids,
        "operation_status": operation_status,
        "updated_ids": data.get(id_field, cleaned_ids),
        "result": data,
    }`;

  const metricsHelper = config.autoVideoMetrics
    ? `
def _enrich_video_metrics(metrics: dict[str, Any]) -> dict[str, Any]:
    """Menghitung metrik retensi video otomatis di server agar LLM tidak salah hitung."""
    impressions = _to_float(metrics.get("impressions"))
    watched_2s = _to_float(metrics.get("video_watched_2s"))
    watched_6s = _to_float(metrics.get("video_watched_6s"))
    views_p100 = _to_float(metrics.get("video_views_p100"))
    ctr = _to_float(metrics.get("ctr"))

    hook_rate = round((watched_2s / impressions) * 100.0, 2) if impressions > 0 else 0.0
    hold_rate = round((watched_6s / watched_2s) * 100.0, 2) if watched_2s > 0 else 0.0
    completion_rate = round((views_p100 / impressions) * 100.0, 2) if impressions > 0 else 0.0

    return {
        **metrics,
        "hook_rate": hook_rate,
        "hold_rate": hold_rate,
        "completion_rate": completion_rate,
        "video_metric_formula": {
            "hook_rate": "video_watched_2s / impressions * 100",
            "hold_rate": "video_watched_6s / video_watched_2s * 100",
            "ctr_percent": round(ctr, 2),
        },
    }`
    : `
def _enrich_video_metrics(metrics: dict[str, Any]) -> dict[str, Any]:
    """Auto-kalkulasi hook/hold rate dinonaktifkan oleh konfigurasi proyek."""
    return dict(metrics)`;

  const httpRunner =
    config.transport === 'http'
      ? `

def run_http_server() -> None:
    """Menjalankan MCP server menggunakan Streamable HTTP / SSE dengan proteksi Bearer token."""
    import uvicorn
    from starlette.applications import Starlette
    from starlette.middleware.base import BaseHTTPMiddleware
    from starlette.requests import Request
    from starlette.responses import JSONResponse
    from starlette.routing import Mount, Route

    expected_token = os.getenv("MCP_AUTH_TOKEN", "").strip()
    host = os.getenv("MCP_HOST", "0.0.0.0")
    port = int(os.getenv("MCP_PORT", "8080"))

    class BearerAuthMiddleware(BaseHTTPMiddleware):
        async def dispatch(self, request: Request, call_next):
            if request.url.path == "/health":
                return await call_next(request)
            if expected_token:
                auth_header = request.headers.get("Authorization", "")
                if not hmac.compare_digest(auth_header, f"Bearer {expected_token}"):
                    return JSONResponse({"error": "Unauthorized"}, status_code=401)
            return await call_next(request)

    async def health(_request: Request) -> JSONResponse:
        return JSONResponse(
            {
                "status": "ok",
                "server": "${serverName}",
                "read_only": ${config.strictReadOnly ? 'True' : 'False'},
                "auto_video_metrics": ${config.autoVideoMetrics ? 'True' : 'False'},
            }
        )

    mcp_app = mcp.streamable_http_app()
    app = Starlette(
        routes=[
            Route("/health", health, methods=["GET"]),
            Mount("/", app=mcp_app),
        ]
    )
    app.add_middleware(BearerAuthMiddleware)
    uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    run_http_server()`
      : `

if __name__ == "__main__":
    mcp.run(transport="stdio")`;

  return `"""
${serverName} — Model Context Protocol (MCP) Server untuk TikTok for Business Marketing API (${config.apiVersion})
Transport: ${config.transport === 'http' ? 'Streamable HTTP / SSE' : 'stdio'}
Auto Video Hook/Hold Rate: ${config.autoVideoMetrics ? 'Aktif' : 'Nonaktif'}
Mode Read-Only Ketat: ${config.strictReadOnly ? 'Aktif' : 'Nonaktif'}
"""

from __future__ import annotations

import hmac
import json
import os
from datetime import datetime
from typing import Any, Literal, Optional

import httpx
from dotenv import load_dotenv
from mcp.server.fastmcp import FastMCP

load_dotenv()

API_BASE_URL = os.getenv(
    "TIKTOK_API_BASE_URL",
    "https://business-api.tiktok.com/open_api/${config.apiVersion}",
).rstrip("/")
DEFAULT_ADVERTISER_ID = os.getenv("TIKTOK_ADVERTISER_ID", "${config.defaultAdvertiserId.trim()}").strip()
DEFAULT_CURRENCY = os.getenv("TIKTOK_DEFAULT_CURRENCY", "${config.currency}").strip()
MAX_DAILY_BUDGET = float(os.getenv("TIKTOK_MAX_DAILY_BUDGET", "${config.currency === 'IDR' ? '10000000' : '1000'}"))

mcp = FastMCP("${serverName}")

REPORT_METRICS = [
    "spend",
    "impressions",
    "clicks",
    "ctr",
    "cpc",
    "cpm",
    "conversion",
    "cost_per_conversion",
    "video_watched_2s",
    "video_watched_6s",
    "video_views_p100",
]


def _get_access_token() -> str:
    token = os.getenv("TIKTOK_ACCESS_TOKEN", "").strip()
    if not token:
        raise RuntimeError(
            "TIKTOK_ACCESS_TOKEN belum diatur di environment variables atau file .env."
        )
    return token


def _resolve_advertiser_id(advertiser_id: Optional[str]) -> str:
    aid = (advertiser_id or DEFAULT_ADVERTISER_ID or "").strip()
    if not aid or not aid.isdigit():
        raise ValueError(
            "advertiser_id tidak valid. Berikan ID numerik atau atur TIKTOK_ADVERTISER_ID di .env."
        )
    return aid


def _validate_date(date_str: str, label: str) -> str:
    value = date_str.strip()
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"{label} harus menggunakan format YYYY-MM-DD (diterima: {value}).") from exc
    return value


def _to_float(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0
${metricsHelper}


def _classify_video_creative(row: dict[str, Any]) -> dict[str, Any]:
    """Menentukan diagnosis hook/hold rate beserta rekomendasi skrip 3 detik pertama."""
    impressions = _to_float(row.get("impressions"))
    watched_2s = _to_float(row.get("video_watched_2s"))
    watched_6s = _to_float(row.get("video_watched_6s"))
    ctr = _to_float(row.get("ctr"))
    spend = _to_float(row.get("spend"))
    conversions = _to_float(row.get("conversion"))

    hook_rate = round((watched_2s / impressions) * 100.0, 2) if impressions > 0 else 0.0
    hold_rate = round((watched_6s / watched_2s) * 100.0, 2) if watched_2s > 0 else 0.0

    issues: list[str] = []
    recommendations: list[str] = []

    if hook_rate < 25.0:
        issues.append("HOOK_LEMAH_BAWAH_25")
        recommendations.extend(
            [
                "Mulai detik 0-1 dengan visual movement kontras tinggi atau close-up masalah utama audiens.",
                "Ganti intro logo/sapaan menjadi pertanyaan spesifik atau klaim hasil yang dapat dibuktikan dalam 1 kalimat.",
                "Pasang teks hook besar di safe-zone tengah atas layar selama 2.5 detik pertama.",
            ]
        )

    if ctr >= 1.0 and hold_rate < 30.0:
        issues.append("CTR_TINGGI_HOLD_RENDAH")
        recommendations.extend(
            [
                "Selaraskan janji di hook 3 detik dengan bukti visual di detik ke-3 hingga ke-6 agar penonton tidak merasa tertipu.",
                "Percepat jump-cut setiap 1.5-2 detik pada bagian tengah video dan tambahkan subtitle dinamis.",
                "Tunjukkan demo produk/testimoni nyata lebih awal sebelum CTA.",
            ]
        )

    if hook_rate >= 30.0 and hold_rate >= 35.0:
        diagnosis = "WINNER_SCALE_CANDIDATE"
        recommendations.append(
            "Duplikasi ad creative ke variasi 3 hook pembuka berbeda untuk memperpanjang masa pakai sebelum creative fatigue."
        )
    elif issues:
        diagnosis = "NEEDS_CREATIVE_FIX"
    else:
        diagnosis = "MONITOR_BASELINE"
        recommendations.append("Uji variasi angle pembuka (problem-agitate vs before-after) untuk mendorong Hook Rate >= 30%.")

    return {
        "diagnosis": diagnosis,
        "issues": issues,
        "hook_rate": hook_rate,
        "hold_rate": hold_rate,
        "ctr": round(ctr, 2),
        "spend": round(spend, 2),
        "conversion": int(conversions),
        "first_3s_script_recommendations": recommendations,
    }


async def _tiktok_request(
    method: Literal["GET", "POST"],
    path: str,
    params: Optional[dict[str, Any]] = None,
    json_body: Optional[dict[str, Any]] = None,
) -> dict[str, Any]:
    headers = {
        "Access-Token": _get_access_token(),
        "Content-Type": "application/json",
    }
    url = f"{API_BASE_URL}{path}"
    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.request(
            method=method,
            url=url,
            headers=headers,
            params=params,
            json=json_body,
        )
        response.raise_for_status()
        payload = response.json()

    code = payload.get("code")
    if code != 0:
        message = payload.get("message", "Unknown TikTok API error")
        request_id = payload.get("request_id", "")
        raise RuntimeError(f"TikTok API error (code={code}, request_id={request_id}): {message}")

    return payload.get("data", {})


@mcp.tool()
async def list_advertiser_accounts() -> dict[str, Any]:
    """
    Mengambil daftar advertiser_id beserta nama bisnis, mata uang, status akun,
    dan informasi saldo yang terhubung dengan TIKTOK_ACCESS_TOKEN.
    """
    app_id = os.getenv("TIKTOK_APP_ID", "").strip()
    secret = os.getenv("TIKTOK_APP_SECRET", "").strip()

    advertiser_ids: list[str] = []
    if app_id and secret:
        oauth_data = await _tiktok_request(
            "GET",
            "/oauth2/advertiser/get/",
            params={"app_id": app_id, "secret": secret},
        )
        advertiser_ids = [
            str(item.get("advertiser_id"))
            for item in oauth_data.get("list", [])
            if item.get("advertiser_id")
        ]

    if not advertiser_ids and DEFAULT_ADVERTISER_ID:
        advertiser_ids = [DEFAULT_ADVERTISER_ID]

    if not advertiser_ids:
        raise ValueError(
            "Tidak ada advertiser_id ditemukan. Atur TIKTOK_ADVERTISER_ID atau TIKTOK_APP_ID & TIKTOK_APP_SECRET."
        )

    info_data = await _tiktok_request(
        "GET",
        "/advertiser/info/",
        params={
            "advertiser_ids": json.dumps(advertiser_ids),
            "fields": json.dumps(
                ["advertiser_id", "name", "currency", "status", "balance", "timezone", "company"]
            ),
        },
    )

    accounts = [
        {
            "advertiser_id": str(row.get("advertiser_id", "")),
            "business_name": row.get("name", ""),
            "company": row.get("company", ""),
            "currency": row.get("currency", DEFAULT_CURRENCY),
            "status": row.get("status", "UNKNOWN"),
            "balance": _to_float(row.get("balance")),
            "timezone": row.get("timezone", ""),
        }
        for row in info_data.get("list", [])
    ]

    return {
        "total_accounts": len(accounts),
        "accounts": accounts,
    }


@mcp.tool()
async def get_integrated_report(
    start_date: str,
    end_date: str,
    data_level: Literal["AUCTION_CAMPAIGN", "AUCTION_ADGROUP", "AUCTION_AD"] = "AUCTION_CAMPAIGN",
    advertiser_id: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> dict[str, Any]:
    """
    Menarik laporan performa TikTok Ads pada level AUCTION_CAMPAIGN, AUCTION_ADGROUP, atau AUCTION_AD.
    ${config.autoVideoMetrics ? 'Otomatis menambahkan kalkulasi hook_rate dan hold_rate di setiap baris.' : ''}
    """
    aid = _resolve_advertiser_id(advertiser_id)
    start = _validate_date(start_date, "start_date")
    end = _validate_date(end_date, "end_date")
    if start > end:
        raise ValueError("start_date tidak boleh lebih besar dari end_date.")

    dimension_map = {
        "AUCTION_CAMPAIGN": "campaign_id",
        "AUCTION_ADGROUP": "adgroup_id",
        "AUCTION_AD": "ad_id",
    }

    params = {
        "advertiser_id": aid,
        "service_type": "AUCTION",
        "report_type": "BASIC",
        "data_level": data_level,
        "dimensions": json.dumps([dimension_map[data_level]]),
        "metrics": json.dumps(REPORT_METRICS),
        "start_date": start,
        "end_date": end,
        "page": max(1, page),
        "page_size": min(100, max(1, page_size)),
    }

    data = await _tiktok_request("GET", "/report/integrated/get/", params=params)
    rows = []
    for item in data.get("list", []):
        dims = item.get("dimensions", {})
        raw_metrics = item.get("metrics", {})
        rows.append(
            {
                "dimensions": dims,
                "metrics": _enrich_video_metrics(raw_metrics),
            }
        )

    return {
        "advertiser_id": aid,
        "data_level": data_level,
        "date_range": {"start_date": start, "end_date": end},
        "page_info": data.get("page_info", {}),
        "total_rows": len(rows),
        "rows": rows,
    }


@mcp.tool()
async def audit_video_creative_hook(
    start_date: str,
    end_date: str,
    advertiser_id: Optional[str] = None,
    min_impressions: int = 500,
) -> dict[str, Any]:
    """
    Mengaudit performa video iklan (level AUCTION_AD) untuk mendeteksi:
    - Creative dengan hook_rate < 25%
    - Creative dengan CTR tinggi namun hold_rate rendah (< 30%)
    - Winner creative kandidat scaling
    Menyertakan rekomendasi perbaikan skrip 3 detik pertama.
    """
    report = await get_integrated_report(
        advertiser_id=advertiser_id,
        data_level="AUCTION_AD",
        start_date=start_date,
        end_date=end_date,
        page=1,
        page_size=100,
    )

    flagged_weak_hook: list[dict[str, Any]] = []
    flagged_high_ctr_low_hold: list[dict[str, Any]] = []
    winners: list[dict[str, Any]] = []
    audited_ads: list[dict[str, Any]] = []

    for row in report["rows"]:
        metrics = row["metrics"]
        impressions = _to_float(metrics.get("impressions"))
        if impressions < min_impressions:
            continue

        analysis = _classify_video_creative(metrics)
        entry = {
            "ad_id": row["dimensions"].get("ad_id", ""),
            "impressions": int(impressions),
            "clicks": int(_to_float(metrics.get("clicks"))),
            "video_watched_2s": int(_to_float(metrics.get("video_watched_2s"))),
            "video_watched_6s": int(_to_float(metrics.get("video_watched_6s"))),
            "video_views_p100": int(_to_float(metrics.get("video_views_p100"))),
            "cost_per_conversion": round(_to_float(metrics.get("cost_per_conversion")), 2),
            **analysis,
        }
        audited_ads.append(entry)

        if "HOOK_LEMAH_BAWAH_25" in analysis["issues"]:
            flagged_weak_hook.append(entry)
        if "CTR_TINGGI_HOLD_RENDAH" in analysis["issues"]:
            flagged_high_ctr_low_hold.append(entry)
        if analysis["diagnosis"] == "WINNER_SCALE_CANDIDATE":
            winners.append(entry)

    return {
        "advertiser_id": report["advertiser_id"],
        "date_range": report["date_range"],
        "min_impressions_filter": min_impressions,
        "summary": {
            "total_audited": len(audited_ads),
            "weak_hook_count": len(flagged_weak_hook),
            "high_ctr_low_hold_count": len(flagged_high_ctr_low_hold),
            "winner_count": len(winners),
        },
        "flagged_weak_hook": flagged_weak_hook,
        "flagged_high_ctr_low_hold": flagged_high_ctr_low_hold,
        "winners": winners,
        "audited_ads": audited_ads,
    }


@mcp.tool()
async def list_custom_audiences(
    advertiser_id: Optional[str] = None,
    page: int = 1,
    page_size: int = 50,
) -> dict[str, Any]:
    """
    Mengambil daftar DMP Custom Audiences dan Lookalike Audiences yang tersedia pada akun pengiklan.
    """
    aid = _resolve_advertiser_id(advertiser_id)
    data = await _tiktok_request(
        "GET",
        "/dmp/custom_audience/list/",
        params={
            "advertiser_id": aid,
            "page": max(1, page),
            "page_size": min(100, max(1, page_size)),
        },
    )

    audiences = [
        {
            "audience_id": str(item.get("custom_audience_id", "")),
            "name": item.get("name", ""),
            "audience_type": item.get("audience_type", ""),
            "cover_num": int(_to_float(item.get("cover_num"))),
            "is_valid": bool(item.get("is_valid", False)),
            "calculate_type": item.get("calculate_type", ""),
        }
        for item in data.get("list", [])
    ]

    return {
        "advertiser_id": aid,
        "total_audiences": len(audiences),
        "audiences": audiences,
    }
${mutatingTools}
${httpRunner}
`;
}

function buildPythonRequirements(config: ProjectConfig): string {
  const base = [
    'mcp>=1.6.0',
    'httpx>=0.28.0',
    'python-dotenv>=1.0.1',
  ];
  if (config.transport === 'http') {
    base.push('starlette>=0.46.0', 'uvicorn>=0.34.0');
  }
  return base.join('\n') + '\n';
}

function buildTypeScriptMain(config: ProjectConfig, serverName: string): string {
  const mutatingRegistrations = config.strictReadOnly
    ? `
// Mode Read-Only Ketat aktif:
// Tool create_paused_campaign dan update_ad_status sengaja tidak didaftarkan.`
    : `

server.registerTool(
  'create_paused_campaign',
  {
    title: 'Buat Kampanye Paused (Aman Saldo)',
    description:
      'Membuat kampanye TikTok Ads baru dengan status wajib OPERATION_STATUS_DISABLE (Paused).',
    inputSchema: {
      campaign_name: z.string().min(3).max(512).describe('Nama kampanye baru'),
      objective_type: z
        .enum(['LEAD_GENERATION', 'WEB_CONVERSIONS', 'TRAFFIC', 'REACH'])
        .describe('Objektif kampanye'),
      budget: z.number().positive().describe('Nominal anggaran kampanye'),
      advertiser_id: z.string().regex(/^\\d+$/).optional().describe('ID akun pengiklan'),
      budget_mode: z
        .enum(['BUDGET_MODE_DAY', 'BUDGET_MODE_TOTAL'])
        .default('BUDGET_MODE_DAY')
        .describe('Mode anggaran harian atau total'),
    },
  },
  async ({ campaign_name, objective_type, budget, advertiser_id, budget_mode }) => {
    const aid = resolveAdvertiserId(advertiser_id);
    if (budget > MAX_DAILY_BUDGET) {
      throw new Error(
        \`budget (\${budget}) melebihi batas keamanan TIKTOK_MAX_DAILY_BUDGET (\${MAX_DAILY_BUDGET}).\`
      );
    }

    const data = await tiktokRequest<Record<string, unknown>>('POST', '/campaign/create/', {
      body: {
        advertiser_id: aid,
        campaign_name: campaign_name.trim(),
        objective_type,
        budget_mode,
        budget: Number(budget.toFixed(2)),
        // Wajib DISABLE (Paused) demi keamanan saldo iklan
        operation_status: 'DISABLE',
      },
    });

    return formatToolResult({
      status: 'CREATED_PAUSED',
      advertiser_id: aid,
      campaign_id: data.campaign_id ?? null,
      campaign_name: campaign_name.trim(),
      objective_type,
      budget_mode,
      budget: Number(budget.toFixed(2)),
      currency: DEFAULT_CURRENCY,
      operation_status: 'DISABLE',
      safety_note:
        'Kampanye dibuat dalam status PAUSED. Aktifkan secara sadar lewat Ads Manager atau update_ad_status.',
    });
  }
);

server.registerTool(
  'update_ad_status',
  {
    title: 'Ubah Status Kampanye / AdGroup / Iklan',
    description: 'Menjeda (DISABLE) atau mengaktifkan (ENABLE) entitas TikTok Ads berdasarkan ID.',
    inputSchema: {
      entity_type: z.enum(['CAMPAIGN', 'ADGROUP', 'AD']),
      entity_ids: z.array(z.string().min(1)).min(1).max(20),
      operation_status: z.enum(['ENABLE', 'DISABLE']),
      advertiser_id: z.string().regex(/^\\d+$/).optional(),
    },
  },
  async ({ entity_type, entity_ids, operation_status, advertiser_id }) => {
    const aid = resolveAdvertiserId(advertiser_id);
    const cleanedIds = entity_ids.map((id) => id.trim()).filter(Boolean);

    const routeMap = {
      CAMPAIGN: { path: '/campaign/status/update/', key: 'campaign_ids' },
      ADGROUP: { path: '/adgroup/status/update/', key: 'adgroup_ids' },
      AD: { path: '/ad/status/update/', key: 'ad_ids' },
    } as const;

    const target = routeMap[entity_type];
    const data = await tiktokRequest<Record<string, unknown>>('POST', target.path, {
      body: {
        advertiser_id: aid,
        [target.key]: cleanedIds,
        operation_status,
      },
    });

    return formatToolResult({
      advertiser_id: aid,
      entity_type,
      requested_ids: cleanedIds,
      operation_status,
      updated_ids: data[target.key] ?? cleanedIds,
      result: data,
    });
  }
);`;

  const enrichFn = config.autoVideoMetrics
    ? `function enrichVideoMetrics(raw: Record<string, unknown>): Record<string, unknown> {
  const impressions = toNum(raw.impressions);
  const watched2s = toNum(raw.video_watched_2s);
  const watched6s = toNum(raw.video_watched_6s);
  const viewsP100 = toNum(raw.video_views_p100);
  const ctr = toNum(raw.ctr);

  const hookRate = impressions > 0 ? Number(((watched2s / impressions) * 100).toFixed(2)) : 0;
  const holdRate = watched2s > 0 ? Number(((watched6s / watched2s) * 100).toFixed(2)) : 0;
  const completionRate = impressions > 0 ? Number(((viewsP100 / impressions) * 100).toFixed(2)) : 0;

  return {
    ...raw,
    hook_rate: hookRate,
    hold_rate: holdRate,
    completion_rate: completionRate,
    video_metric_formula: {
      hook_rate: 'video_watched_2s / impressions * 100',
      hold_rate: 'video_watched_6s / video_watched_2s * 100',
      ctr_percent: Number(ctr.toFixed(2)),
    },
  };
}`
    : `function enrichVideoMetrics(raw: Record<string, unknown>): Record<string, unknown> {
  return { ...raw };
}`;

  const transportImports =
    config.transport === 'http'
      ? `import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';`
      : `import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';`;

  const transportBoot =
    config.transport === 'http'
      ? `async function startHttpServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  const host = process.env.MCP_HOST ?? '0.0.0.0';
  const port = Number(process.env.MCP_PORT ?? '8080');
  const expectedToken = (process.env.MCP_AUTH_TOKEN ?? '').trim();

  const authGuard = (req: Request, res: Response, next: NextFunction): void => {
    if (!expectedToken) {
      next();
      return;
    }
    const incoming = req.headers.authorization ?? '';
    const expected = \`Bearer \${expectedToken}\`;
    const incomingBuf = Buffer.from(incoming);
    const expectedBuf = Buffer.from(expected);
    if (
      incomingBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(incomingBuf, expectedBuf)
    ) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  };

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      server: '${serverName}',
      read_only: ${config.strictReadOnly ? 'true' : 'false'},
      auto_video_metrics: ${config.autoVideoMetrics ? 'true' : 'false'},
    });
  });

  app.post('/mcp', authGuard, async (req, res) => {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    res.on('close', () => {
      void transport.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  app.listen(port, host, () => {
    console.error(\`[${serverName}] Streamable HTTP aktif di http://\${host}:\${port}/mcp\`);
  });
}

startHttpServer().catch((err) => {
  console.error('[${serverName}] Fatal error:', err);
  process.exit(1);
});`
      : `async function startStdioServer(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[${serverName}] MCP stdio server siap.');
}

startStdioServer().catch((err) => {
  console.error('[${serverName}] Fatal error:', err);
  process.exit(1);
});`;

  return `/**
 * ${serverName} — MCP Server untuk TikTok for Business Marketing API (${config.apiVersion})
 * Transport: ${config.transport === 'http' ? 'Streamable HTTP / SSE' : 'stdio'}
 * Auto Video Hook/Hold Rate: ${config.autoVideoMetrics ? 'Aktif' : 'Nonaktif'}
 * Mode Read-Only Ketat: ${config.strictReadOnly ? 'Aktif' : 'Nonaktif'}
 */

import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
${transportImports}
import { z } from 'zod';

const API_BASE_URL = (
  process.env.TIKTOK_API_BASE_URL ?? 'https://business-api.tiktok.com/open_api/${config.apiVersion}'
).replace(/\\/+$/, '');
const DEFAULT_ADVERTISER_ID = (process.env.TIKTOK_ADVERTISER_ID ?? '${config.defaultAdvertiserId.trim()}').trim();
const DEFAULT_CURRENCY = (process.env.TIKTOK_DEFAULT_CURRENCY ?? '${config.currency}').trim();
const MAX_DAILY_BUDGET = Number(
  process.env.TIKTOK_MAX_DAILY_BUDGET ?? '${config.currency === 'IDR' ? '10000000' : '1000'}'
);

const REPORT_METRICS = [
  'spend',
  'impressions',
  'clicks',
  'ctr',
  'cpc',
  'cpm',
  'conversion',
  'cost_per_conversion',
  'video_watched_2s',
  'video_watched_6s',
  'video_views_p100',
] as const;

interface TikTokEnvelope<T> {
  code: number;
  message: string;
  request_id?: string;
  data: T;
}

function getAccessToken(): string {
  const token = (process.env.TIKTOK_ACCESS_TOKEN ?? '').trim();
  if (!token) {
    throw new Error('TIKTOK_ACCESS_TOKEN belum diatur di environment variables atau file .env.');
  }
  return token;
}

function resolveAdvertiserId(advertiserId?: string): string {
  const aid = (advertiserId ?? DEFAULT_ADVERTISER_ID).trim();
  if (!/^\\d+$/.test(aid)) {
    throw new Error(
      'advertiser_id tidak valid. Berikan ID numerik atau atur TIKTOK_ADVERTISER_ID di .env.'
    );
  }
  return aid;
}

function assertIsoDate(value: string, label: string): string {
  const trimmed = value.trim();
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(trimmed)) {
    throw new Error(\`\${label} harus berformat YYYY-MM-DD (diterima: \${trimmed}).\`);
  }
  return trimmed;
}

function toNum(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

${enrichFn}

function classifyVideoCreative(metrics: Record<string, unknown>) {
  const impressions = toNum(metrics.impressions);
  const watched2s = toNum(metrics.video_watched_2s);
  const watched6s = toNum(metrics.video_watched_6s);
  const ctr = toNum(metrics.ctr);
  const spend = toNum(metrics.spend);
  const conversion = Math.round(toNum(metrics.conversion));

  const hookRate = impressions > 0 ? Number(((watched2s / impressions) * 100).toFixed(2)) : 0;
  const holdRate = watched2s > 0 ? Number(((watched6s / watched2s) * 100).toFixed(2)) : 0;

  const issues: string[] = [];
  const recommendations: string[] = [];

  if (hookRate < 25) {
    issues.push('HOOK_LEMAH_BAWAH_25');
    recommendations.push(
      'Mulai detik 0-1 dengan gerakan visual kontras tinggi atau close-up masalah utama audiens.',
      'Ganti intro logo/sapaan menjadi pertanyaan tajam atau klaim hasil dalam 1 kalimat pendek.',
      'Pasang teks hook besar di safe-zone tengah atas layar selama 2.5 detik pertama.'
    );
  }

  if (ctr >= 1.0 && holdRate < 30) {
    issues.push('CTR_TINGGI_HOLD_RENDAH');
    recommendations.push(
      'Selaraskan janji di hook 3 detik dengan bukti visual pada detik ke-3 hingga ke-6.',
      'Percepat jump-cut setiap 1.5-2 detik pada isi video dan tambahkan subtitle dinamis.',
      'Tampilkan demo produk atau testimoni nyata lebih awal sebelum CTA.'
    );
  }

  let diagnosis: 'WINNER_SCALE_CANDIDATE' | 'NEEDS_CREATIVE_FIX' | 'MONITOR_BASELINE' =
    'MONITOR_BASELINE';

  if (hookRate >= 30 && holdRate >= 35) {
    diagnosis = 'WINNER_SCALE_CANDIDATE';
    recommendations.push(
      'Duplikasi materi kreatif ke 3 variasi hook pembuka untuk mencegah creative fatigue saat scaling.'
    );
  } else if (issues.length > 0) {
    diagnosis = 'NEEDS_CREATIVE_FIX';
  } else {
    recommendations.push(
      'Uji variasi angle pembuka (problem-agitate vs before-after) agar Hook Rate menembus >= 30%.'
    );
  }

  return {
    diagnosis,
    issues,
    hook_rate: hookRate,
    hold_rate: holdRate,
    ctr: Number(ctr.toFixed(2)),
    spend: Number(spend.toFixed(2)),
    conversion,
    first_3s_script_recommendations: recommendations,
  };
}

async function tiktokRequest<T>(
  method: 'GET' | 'POST',
  path: string,
  options?: { params?: Record<string, string | number>; body?: Record<string, unknown> }
): Promise<T> {
  const url = new URL(\`\${API_BASE_URL}\${path}\`);
  if (options?.params) {
    for (const [k, v] of Object.entries(options.params)) {
      url.searchParams.set(k, String(v));
    }
  }

  const response = await fetch(url.toString(), {
    method,
    headers: {
      'Access-Token': getAccessToken(),
      'Content-Type': 'application/json',
    },
    body: options?.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(\`HTTP \${response.status} dari TikTok Marketing API pada \${path}\`);
  }

  const payload = (await response.json()) as TikTokEnvelope<T>;
  if (payload.code !== 0) {
    throw new Error(
      \`TikTok API error (code=\${payload.code}, request_id=\${payload.request_id ?? ''}): \${payload.message}\`
    );
  }
  return payload.data;
}

function formatToolResult(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

const server = new McpServer({
  name: '${serverName}',
  version: '1.0.0',
});

server.registerTool(
  'list_advertiser_accounts',
  {
    title: 'Daftar Akun Pengiklan TikTok',
    description:
      'Mengambil daftar advertiser_id beserta nama bisnis, mata uang, status akun, dan saldo yang terhubung dengan token.',
    inputSchema: {},
  },
  async () => {
    const appId = (process.env.TIKTOK_APP_ID ?? '').trim();
    const secret = (process.env.TIKTOK_APP_SECRET ?? '').trim();
    let advertiserIds: string[] = [];

    if (appId && secret) {
      const oauth = await tiktokRequest<{ list?: Array<{ advertiser_id?: string }> }>(
        'GET',
        '/oauth2/advertiser/get/',
        { params: { app_id: appId, secret } }
      );
      advertiserIds = (oauth.list ?? [])
        .map((item) => String(item.advertiser_id ?? '').trim())
        .filter(Boolean);
    }

    if (advertiserIds.length === 0 && DEFAULT_ADVERTISER_ID) {
      advertiserIds = [DEFAULT_ADVERTISER_ID];
    }
    if (advertiserIds.length === 0) {
      throw new Error(
        'Tidak ada advertiser_id ditemukan. Atur TIKTOK_ADVERTISER_ID atau TIKTOK_APP_ID & TIKTOK_APP_SECRET.'
      );
    }

    const info = await tiktokRequest<{ list?: Array<Record<string, unknown>> }>(
      'GET',
      '/advertiser/info/',
      {
        params: {
          advertiser_ids: JSON.stringify(advertiserIds),
          fields: JSON.stringify([
            'advertiser_id',
            'name',
            'currency',
            'status',
            'balance',
            'timezone',
            'company',
          ]),
        },
      }
    );

    const accounts = (info.list ?? []).map((row) => ({
      advertiser_id: String(row.advertiser_id ?? ''),
      business_name: String(row.name ?? ''),
      company: String(row.company ?? ''),
      currency: String(row.currency ?? DEFAULT_CURRENCY),
      status: String(row.status ?? 'UNKNOWN'),
      balance: toNum(row.balance),
      timezone: String(row.timezone ?? ''),
    }));

    return formatToolResult({ total_accounts: accounts.length, accounts });
  }
);

server.registerTool(
  'get_integrated_report',
  {
    title: 'Laporan Performa Terintegrasi TikTok Ads',
    description:
      'Menarik metrik performa (spend, impressions, clicks, ctr, cpc, cpm, conversion, cost_per_conversion, video_watched_2s, video_watched_6s, video_views_p100).',
    inputSchema: {
      start_date: z.string().describe('Tanggal mulai YYYY-MM-DD'),
      end_date: z.string().describe('Tanggal akhir YYYY-MM-DD'),
      data_level: z
        .enum(['AUCTION_CAMPAIGN', 'AUCTION_ADGROUP', 'AUCTION_AD'])
        .default('AUCTION_CAMPAIGN'),
      advertiser_id: z.string().regex(/^\\d+$/).optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(100).default(50),
    },
  },
  async ({ start_date, end_date, data_level, advertiser_id, page, page_size }) => {
    const aid = resolveAdvertiserId(advertiser_id);
    const start = assertIsoDate(start_date, 'start_date');
    const end = assertIsoDate(end_date, 'end_date');
    if (start > end) {
      throw new Error('start_date tidak boleh lebih besar dari end_date.');
    }

    const dimensionMap = {
      AUCTION_CAMPAIGN: 'campaign_id',
      AUCTION_ADGROUP: 'adgroup_id',
      AUCTION_AD: 'ad_id',
    } as const;

    const data = await tiktokRequest<{
      list?: Array<{ dimensions?: Record<string, unknown>; metrics?: Record<string, unknown> }>;
      page_info?: Record<string, unknown>;
    }>('GET', '/report/integrated/get/', {
      params: {
        advertiser_id: aid,
        service_type: 'AUCTION',
        report_type: 'BASIC',
        data_level,
        dimensions: JSON.stringify([dimensionMap[data_level]]),
        metrics: JSON.stringify(REPORT_METRICS),
        start_date: start,
        end_date: end,
        page,
        page_size,
      },
    });

    const rows = (data.list ?? []).map((item) => ({
      dimensions: item.dimensions ?? {},
      metrics: enrichVideoMetrics(item.metrics ?? {}),
    }));

    return formatToolResult({
      advertiser_id: aid,
      data_level,
      date_range: { start_date: start, end_date: end },
      page_info: data.page_info ?? {},
      total_rows: rows.length,
      rows,
    });
  }
);

server.registerTool(
  'audit_video_creative_hook',
  {
    title: 'Audit Video Hook & Hold Rate',
    description:
      'Mengidentifikasi materi iklan video dengan hook_rate < 25% atau CTR tinggi namun hold_rate rendah beserta rekomendasi perbaikan skrip 3 detik pertama.',
    inputSchema: {
      start_date: z.string().describe('Tanggal mulai YYYY-MM-DD'),
      end_date: z.string().describe('Tanggal akhir YYYY-MM-DD'),
      advertiser_id: z.string().regex(/^\\d+$/).optional(),
      min_impressions: z.number().int().min(0).default(500),
    },
  },
  async ({ start_date, end_date, advertiser_id, min_impressions }) => {
    const aid = resolveAdvertiserId(advertiser_id);
    const start = assertIsoDate(start_date, 'start_date');
    const end = assertIsoDate(end_date, 'end_date');

    const data = await tiktokRequest<{
      list?: Array<{ dimensions?: Record<string, unknown>; metrics?: Record<string, unknown> }>;
    }>('GET', '/report/integrated/get/', {
      params: {
        advertiser_id: aid,
        service_type: 'AUCTION',
        report_type: 'BASIC',
        data_level: 'AUCTION_AD',
        dimensions: JSON.stringify(['ad_id']),
        metrics: JSON.stringify(REPORT_METRICS),
        start_date: start,
        end_date: end,
        page: 1,
        page_size: 100,
      },
    });

    const audited: Array<Record<string, unknown>> = [];
    const weakHook: Array<Record<string, unknown>> = [];
    const highCtrLowHold: Array<Record<string, unknown>> = [];
    const winners: Array<Record<string, unknown>> = [];

    for (const item of data.list ?? []) {
      const enriched = enrichVideoMetrics(item.metrics ?? {});
      const impressions = toNum(enriched.impressions);
      if (impressions < min_impressions) continue;

      const diagnosis = classifyVideoCreative(enriched);
      const entry = {
        ad_id: String(item.dimensions?.ad_id ?? ''),
        impressions: Math.round(impressions),
        clicks: Math.round(toNum(enriched.clicks)),
        video_watched_2s: Math.round(toNum(enriched.video_watched_2s)),
        video_watched_6s: Math.round(toNum(enriched.video_watched_6s)),
        video_views_p100: Math.round(toNum(enriched.video_views_p100)),
        cost_per_conversion: Number(toNum(enriched.cost_per_conversion).toFixed(2)),
        ...diagnosis,
      };
      audited.push(entry);
      if (diagnosis.issues.includes('HOOK_LEMAH_BAWAH_25')) weakHook.push(entry);
      if (diagnosis.issues.includes('CTR_TINGGI_HOLD_RENDAH')) highCtrLowHold.push(entry);
      if (diagnosis.diagnosis === 'WINNER_SCALE_CANDIDATE') winners.push(entry);
    }

    return formatToolResult({
      advertiser_id: aid,
      date_range: { start_date: start, end_date: end },
      min_impressions_filter: min_impressions,
      summary: {
        total_audited: audited.length,
        weak_hook_count: weakHook.length,
        high_ctr_low_hold_count: highCtrLowHold.length,
        winner_count: winners.length,
      },
      flagged_weak_hook: weakHook,
      flagged_high_ctr_low_hold: highCtrLowHold,
      winners,
      audited_ads: audited,
    });
  }
);

server.registerTool(
  'list_custom_audiences',
  {
    title: 'Daftar DMP Custom Audiences & Lookalike',
    description: 'Mengambil daftar DMP Custom Audiences & Lookalike pada akun pengiklan.',
    inputSchema: {
      advertiser_id: z.string().regex(/^\\d+$/).optional(),
      page: z.number().int().min(1).default(1),
      page_size: z.number().int().min(1).max(100).default(50),
    },
  },
  async ({ advertiser_id, page, page_size }) => {
    const aid = resolveAdvertiserId(advertiser_id);
    const data = await tiktokRequest<{ list?: Array<Record<string, unknown>> }>(
      'GET',
      '/dmp/custom_audience/list/',
      {
        params: {
          advertiser_id: aid,
          page,
          page_size,
        },
      }
    );

    const audiences = (data.list ?? []).map((item) => ({
      audience_id: String(item.custom_audience_id ?? ''),
      name: String(item.name ?? ''),
      audience_type: String(item.audience_type ?? ''),
      cover_num: Math.round(toNum(item.cover_num)),
      is_valid: Boolean(item.is_valid),
      calculate_type: String(item.calculate_type ?? ''),
    }));

    return formatToolResult({
      advertiser_id: aid,
      total_audiences: audiences.length,
      audiences,
    });
  }
);
${mutatingRegistrations}

${transportBoot}
`;
}

function buildTypeScriptPackageJson(config: ProjectConfig, serverName: string): string {
  const deps: Record<string, string> = {
    '@modelcontextprotocol/sdk': '^1.12.0',
    dotenv: '^16.4.7',
    zod: '^3.24.2',
  };
  const devDeps: Record<string, string> = {
    '@types/node': '^22.14.0',
    tsx: '^4.19.3',
    typescript: '^5.8.2',
  };

  if (config.transport === 'http') {
    deps.express = '^4.21.2';
    devDeps['@types/express'] = '^4.17.21';
  }

  return JSON.stringify(
    {
      name: serverName,
      version: '1.0.0',
      description: `Model Context Protocol (MCP) server for TikTok Marketing API ${config.apiVersion}`,
      type: 'module',
      main: 'dist/index.js',
      scripts: {
        build: 'tsc',
        start: 'node dist/index.js',
        dev: 'tsx src/index.ts',
        typecheck: 'tsc --noEmit',
      },
      dependencies: deps,
      devDependencies: devDeps,
    },
    null,
    2
  );
}

function buildTsConfig(): string {
  return JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        outDir: 'dist',
        rootDir: 'src',
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        resolveJsonModule: true,
      },
      include: ['src/**/*'],
    },
    null,
    2
  );
}

function buildReadme(config: ProjectConfig, serverName: string): string {
  const isPython = config.language === 'python';
  const mutatingSection = config.strictReadOnly
    ? '- Mode **Read-Only Ketat** aktif: tool `create_paused_campaign` dan `update_ad_status` dinonaktifkan agar akun aman dari perubahan tidak disengaja.'
    : `- \`create_paused_campaign(campaign_name, objective_type, budget, advertiser_id?)\` — Membuat kampanye baru dengan status wajib \`DISABLE\` (Paused) demi keamanan saldo iklan.
- \`update_ad_status(entity_type, entity_ids, operation_status, advertiser_id?)\` — Menjeda (\`DISABLE\`) atau mengaktifkan (\`ENABLE\`) kampanye, ad group, atau iklan.`;

  const installBlock = isPython
    ? `\`\`\`bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
cp .env.example .env
\`\`\``
    : `\`\`\`bash
npm install
npm run build
cp .env.example .env
\`\`\``;

  const runBlock = isPython
    ? config.transport === 'http'
      ? `\`\`\`bash
python tiktok_ads_mcp.py
# Endpoint Streamable HTTP: http://localhost:8080/mcp
# Health check: http://localhost:8080/health
\`\`\``
      : `\`\`\`bash
python tiktok_ads_mcp.py
\`\`\``
    : config.transport === 'http'
      ? `\`\`\`bash
npm start
# Endpoint Streamable HTTP: http://localhost:8080/mcp
# Health check: http://localhost:8080/health
\`\`\``
      : `\`\`\`bash
npm start
\`\`\``;

  return `# ${serverName}

Model Context Protocol (MCP) Server untuk **TikTok for Business Marketing API ${config.apiVersion}** menggunakan **${isPython ? 'Python FastMCP + httpx' : 'TypeScript MCP SDK + Zod'}** dengan transport **${config.transport === 'http' ? 'Streamable HTTP / SSE (Remote)' : 'stdio (Lokal Desktop/CLI)'}**.

## Fitur Utama

- Autentikasi aman melalui environment variable \`TIKTOK_ACCESS_TOKEN\` (header \`Access-Token\`).
- ${config.autoVideoMetrics ? 'Kalkulasi otomatis `hook_rate` (`video_watched_2s / impressions * 100`) dan `hold_rate` (`video_watched_6s / video_watched_2s * 100`) di dalam server.' : 'Output metrik mentah TikTok Marketing API (auto-kalkulasi video dapat diaktifkan ulang).'}
- Validasi ketat tanggal \`YYYY-MM-DD\`, \`advertiser_id\` numerik, dan batas maksimal anggaran (\`TIKTOK_MAX_DAILY_BUDGET\`).
- ${config.strictReadOnly ? 'Mode Read-Only Ketat aktif (tanpa izin tulis kampanye).' : 'Pembuatan kampanye baru terkunci pada status `DISABLE` (Paused) demi keamanan saldo.'}

## Daftar MCP Tools

- \`list_advertiser_accounts\` — Mengambil daftar \`advertiser_id\`, nama bisnis, mata uang, status, dan saldo.
- \`get_integrated_report(start_date, end_date, data_level, advertiser_id?)\` — Menarik laporan performa level \`AUCTION_CAMPAIGN\`, \`AUCTION_ADGROUP\`, atau \`AUCTION_AD\`.
- \`audit_video_creative_hook(start_date, end_date, advertiser_id?, min_impressions?)\` — Mendeteksi iklan dengan \`hook_rate < 25%\` atau CTR tinggi dengan \`hold_rate\` rendah beserta rekomendasi skrip 3 detik pertama.
- \`list_custom_audiences(advertiser_id?)\` — Mengambil daftar DMP Custom Audiences & Lookalike.
${mutatingSection}

## Instalasi

${installBlock}

Isi nilai \`TIKTOK_ACCESS_TOKEN\` dan \`TIKTOK_ADVERTISER_ID\` pada file \`.env\`.

## Menjalankan Server

${runBlock}

## Integrasi Claude Desktop

Salin isi \`claude_desktop_config.json\` ke konfigurasi Claude Desktop Anda, lalu sesuaikan path absolut proyek dan kredensial environment variables.
`;
}

export function generateBaselineProject(config: ProjectConfig): ProjectFile[] {
  const serverName = sanitizeServerName(config.customServerName);

  if (config.language === 'python') {
    return [
      {
        path: 'tiktok_ads_mcp.py',
        language: 'python',
        content: buildPythonMain(config, serverName),
        description: 'Server utama Python FastMCP dengan integrasi TikTok Marketing API v1.3',
      },
      {
        path: 'requirements.txt',
        language: 'text',
        content: buildPythonRequirements(config),
        description: 'Daftar dependensi Python yang diperlukan',
      },
      {
        path: '.env.example',
        language: 'env',
        content: buildEnvExample(config),
        description: 'Template environment variables tanpa rahasia asli',
      },
      {
        path: 'claude_desktop_config.json',
        language: 'json',
        content: buildClaudeConfig(config, serverName),
        description: 'Konfigurasi integrasi siap pakai untuk Claude Desktop',
      },
      {
        path: 'README.md',
        language: 'markdown',
        content: buildReadme(config, serverName),
        description: 'Panduan instalasi, daftar tools, dan keamanan operasional',
      },
    ];
  }

  return [
    {
      path: 'src/index.ts',
      language: 'typescript',
      content: buildTypeScriptMain(config, serverName),
      description: 'Server utama TypeScript MCP SDK dengan validasi Zod & TikTok API v1.3',
    },
    {
      path: 'package.json',
      language: 'json',
      content: buildTypeScriptPackageJson(config, serverName),
      description: 'Manifest proyek Node.js, scripts build, dan dependensi MCP SDK',
    },
    {
      path: 'tsconfig.json',
      language: 'json',
      content: buildTsConfig(),
      description: 'Konfigurasi TypeScript strict untuk build ESM',
    },
    {
      path: '.env.example',
      language: 'env',
      content: buildEnvExample(config),
      description: 'Template environment variables tanpa rahasia asli',
    },
    {
      path: 'claude_desktop_config.json',
      language: 'json',
      content: buildClaudeConfig(config, serverName),
      description: 'Konfigurasi integrasi siap pakai untuk Claude Desktop',
    },
    {
      path: 'README.md',
      language: 'markdown',
      content: buildReadme(config, serverName),
      description: 'Panduan instalasi, daftar tools, dan keamanan operasional',
    },
  ];
}
