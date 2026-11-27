/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_QORE_REST_URL?: string;
  readonly VITE_QORE_EVM_RPC_URL?: string;
  /** Q-Day Live server (Render). Empty in dev: Vite proxies /api to API_PROXY_TARGET. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
