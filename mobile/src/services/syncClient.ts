import type { PingResponse, SyncOperationInput, SyncResponse, SyncSnapshot } from '../types/sync';

export type SyncErrorCode =
  | 'UNREACHABLE'
  | 'SYNC_OFF'
  | 'TOKEN_REVOKED'
  | 'INVALID_RESPONSE'
  | 'SERVER_ERROR';

export class SyncClientError extends Error {
  readonly code: SyncErrorCode;
  readonly httpStatus?: number;

  constructor(code: SyncErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = 'SyncClientError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

const PING_TIMEOUT_MS = 8000;
const SYNC_TIMEOUT_MS = 20000;

export function buildSyncBaseUrl(ip: string, port: number): string {
  const cleanIp = ip.trim();
  const host = cleanIp.includes(':') && !cleanIp.startsWith('[') ? `[${cleanIp}]` : cleanIp;
  return `http://${host}:${port}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: FetchLike,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Request timed out'
        : 'Could not reach laptop on office Wi-Fi';
    throw new SyncClientError('UNREACHABLE', reason);
  } finally {
    clearTimeout(timer);
  }
}

async function parseErrorBody(res: Response): Promise<string | null> {
  try {
    const data = (await res.json()) as { error?: unknown };
    return typeof data?.error === 'string' && data.error.trim().length > 0
      ? data.error.trim()
      : null;
  } catch {
    return null;
  }
}

function classifyHttpError(status: number, serverMessage: string | null): SyncClientError {
  if (status === 503) {
    return new SyncClientError(
      'SYNC_OFF',
      serverMessage ?? 'Mobile sync is disabled on the desktop app.',
      status,
    );
  }
  if (status === 401) {
    return new SyncClientError(
      'TOKEN_REVOKED',
      serverMessage ?? 'Device token is invalid or has been revoked.',
      status,
    );
  }
  return new SyncClientError(
    'SERVER_ERROR',
    serverMessage ?? `Sync server returned HTTP ${status}.`,
    status,
  );
}

export async function pingDesktop(
  ip: string,
  port: number,
  token: string,
  fetchFn: FetchLike = fetch,
): Promise<PingResponse> {
  const url = `${buildSyncBaseUrl(ip, port)}/v1/ping`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    PING_TIMEOUT_MS,
    fetchFn,
  );

  if (!res.ok) {
    const msg = await parseErrorBody(res);
    throw classifyHttpError(res.status, msg);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new SyncClientError('INVALID_RESPONSE', 'Desktop returned invalid ping JSON.');
  }

  const parsed = data as Partial<PingResponse>;
  if (!parsed || parsed.ok !== true || !parsed.prefix) {
    throw new SyncClientError('INVALID_RESPONSE', 'Desktop ping response is incomplete.');
  }
  return parsed as PingResponse;
}

export async function syncWithDesktop(
  ip: string,
  port: number,
  token: string,
  operations: SyncOperationInput[],
  fetchFn: FetchLike = fetch,
): Promise<SyncResponse> {
  const url = `${buildSyncBaseUrl(ip, port)}/v1/sync`;
  const res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ operations }),
    },
    SYNC_TIMEOUT_MS,
    fetchFn,
  );

  if (!res.ok) {
    const msg = await parseErrorBody(res);
    throw classifyHttpError(res.status, msg);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new SyncClientError('INVALID_RESPONSE', 'Desktop returned invalid sync snapshot JSON.');
  }

  const parsed = data as Partial<SyncResponse>;
  if (
    !Array.isArray(parsed?.results) ||
    !parsed?.snapshot ||
    !parsed.snapshot.profile ||
    !Array.isArray(parsed.snapshot.customers) ||
    !Array.isArray(parsed.snapshot.buyers) ||
    !Array.isArray(parsed.snapshot.products) ||
    !Array.isArray(parsed.snapshot.invoices) ||
    !Array.isArray(parsed.snapshot.invoiceItems) ||
    !Array.isArray(parsed.snapshot.payments) ||
    !Array.isArray(parsed.snapshot.expenses)
  ) {
    throw new SyncClientError('INVALID_RESPONSE', 'Desktop sync snapshot is missing required data.');
  }

  return parsed as SyncResponse;
}

export async function fetchReadOnlySnapshot(
  ip: string,
  port: number,
  token: string,
  fetchFn: FetchLike = fetch,
): Promise<SyncSnapshot> {
  const resp = await syncWithDesktop(ip, port, token, [], fetchFn);
  return resp.snapshot;
}
