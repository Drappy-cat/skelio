// Utilitas alamat server pose SKELIO: normalisasi input, klasifikasi keamanan, dan tes koneksi.

export const DEFAULT_WS_URL = 'ws://127.0.0.1:8000/ws/pose';
// Default lama yang pernah tertanam di versi sebelumnya (dimigrasi ke DEFAULT_WS_URL).
export const LEGACY_WS_URLS: string[] = ['ws://192.168.1.31:8000/ws/pose'];

const DEFAULT_PORT = '8000';
const DEFAULT_PATH = '/ws/pose';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

export type ServerUrlClass = 'secure' | 'local' | 'lan' | 'public-insecure' | 'invalid';

const WS_PATTERN = /^(wss?):\/\/([^/:?#\s]+)(?::(\d+))?(\/[^?#\s]*)?(\?[^#\s]*)?$/i;
const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/;

function isIpv4(host: string): boolean {
  return IPV4_PATTERN.test(host);
}

function isPrivateIpv4(host: string): boolean {
  if (!isIpv4(host)) {
    return false;
  }
  const [a, b] = host.split('.').map(Number);
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/**
 * Mengubah input bebas menjadi URL WebSocket lengkap.
 * Contoh: "192.168.18.10" -> "ws://192.168.18.10:8000/ws/pose",
 *         "abc.trycloudflare.com" -> "wss://abc.trycloudflare.com/ws/pose",
 *         "https://host" -> "wss://host/ws/pose".
 */
export function parseServerInput(raw: string): string {
  let text = raw.trim();
  if (!text) {
    return '';
  }
  if (/^https?:\/\//i.test(text)) {
    text = text.replace(/^http/i, 'ws');
  }
  if (!/^wss?:\/\//i.test(text)) {
    const hostPart = text.split(/[/:?#]/)[0];
    const local = LOCAL_HOSTS.has(hostPart.toLowerCase()) || isIpv4(hostPart);
    text = `${local ? 'ws' : 'wss'}://${text}`;
  }

  const match = WS_PATTERN.exec(text);
  if (!match) {
    return text;
  }
  const scheme = match[1].toLowerCase();
  const host = match[2];
  const hostLower = host.toLowerCase();
  const isLocalish = LOCAL_HOSTS.has(hostLower) || isIpv4(host);
  const port = match[3] ?? (scheme === 'ws' && isLocalish ? DEFAULT_PORT : '');
  const rawPath = match[4] ?? '';
  const path = rawPath === '' || rawPath === '/' ? DEFAULT_PATH : rawPath;
  const query = match[5] ?? '';
  return `${scheme}://${host}${port ? `:${port}` : ''}${path}${query}`;
}

export function classifyServerUrl(url: string): ServerUrlClass {
  const match = WS_PATTERN.exec(url.trim());
  if (!match) {
    return 'invalid';
  }
  if (match[1].toLowerCase() === 'wss') {
    return 'secure';
  }
  const host = match[2].toLowerCase();
  if (LOCAL_HOSTS.has(host)) {
    return 'local';
  }
  if (isPrivateIpv4(host)) {
    return 'lan';
  }
  return 'public-insecure';
}

export function wsToHttpBase(wsUrl: string): string {
  return wsUrl
    .trim()
    .replace(/^wss:/i, 'https:')
    .replace(/^ws:/i, 'http:')
    .replace(/\/ws\/pose.*$/i, '');
}

export function authHeaders(token: string | undefined): Record<string, string> {
  const clean = (token ?? '').trim();
  return clean ? { Authorization: `Bearer ${clean}` } : {};
}

export interface ServerTestResult {
  ok: boolean;
  message: string;
  model?: string;
  imgsz?: number;
  aiFps?: number;
  authRequired?: boolean;
}

const TEST_TIMEOUT_MS = 3000;

/** Memanggil GET /api/health dengan batas waktu untuk memastikan server dan token valid. */
export async function testServerConnection(
  wsUrl: string,
  token: string | undefined,
  language: 'id' | 'en',
): Promise<ServerTestResult> {
  const en = language === 'en';
  const base = wsToHttpBase(wsUrl);
  if (!base || classifyServerUrl(wsUrl) === 'invalid') {
    return { ok: false, message: en ? 'Invalid server address.' : 'Alamat server tidak valid.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/api/health`, {
      method: 'GET',
      headers: authHeaders(token),
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        message: en ? `Server replied HTTP ${res.status}.` : `Server membalas HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as {
      authorized?: boolean;
      auth_required?: boolean;
      model?: string;
      imgsz?: number;
      ai_fps?: number;
    };
    if (data.auth_required && data.authorized === false) {
      return {
        ok: false,
        authRequired: true,
        message: en
          ? 'Server requires a PIN/token, and the one entered is missing or wrong.'
          : 'Server meminta PIN/token, dan yang dimasukkan kosong atau salah.',
      };
    }
    return {
      ok: true,
      model: data.model,
      imgsz: data.imgsz,
      aiFps: data.ai_fps,
      authRequired: Boolean(data.auth_required),
      message: en ? 'Connected to server.' : 'Terhubung ke server.',
    };
  } catch {
    return {
      ok: false,
      message: en
        ? 'Cannot reach the server. Check that it is running, the IP is right, and this build allows plain ws:// to that address (secure builds only allow 127.0.0.1 via USB adb reverse).'
        : 'Server tidak terjangkau. Pastikan server menyala, IP benar, dan build ini mengizinkan ws:// ke alamat itu (build aman hanya mengizinkan 127.0.0.1 lewat USB adb reverse).',
    };
  } finally {
    clearTimeout(timer);
  }
}
