/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `kapali` ise örnek veri (sahte API) kapanır. */
  readonly VITE_ORNEK_VERI?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
