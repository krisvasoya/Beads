import { invoke } from '@tauri-apps/api/core';

export interface AppRuntimeInfo {
  appName: string;
  version: string;
  platform: string;
  arch: string;
  isTauri: boolean;
}

const BROWSER_FALLBACK: AppRuntimeInfo = {
  appName: 'Shayona Desktop',
  version: '0.1.0',
  platform: 'web-preview',
  arch: 'unknown',
  isTauri: false,
};

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function fetchAppRuntimeInfo(): Promise<AppRuntimeInfo> {
  if (!isTauriRuntime()) {
    return BROWSER_FALLBACK;
  }

  try {
    return await invoke<AppRuntimeInfo>('get_app_runtime_info');
  } catch {
    return {
      ...BROWSER_FALLBACK,
      isTauri: true,
    };
  }
}
