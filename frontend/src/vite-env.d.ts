/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `kapali` ise örnek veri (sahte API) kapanır. */
  readonly VITE_ORNEK_VERI?: string;
  /** `frappe` ise istekler nginx kuralı olmadan doğrudan Frappe yöntemine gider. */
  readonly VITE_API_BICIMI?: string;
  /** Uygulamanın adres kökü. Verilmezse Vite'ın `base` değeri kullanılır. */
  readonly VITE_ADRES_KOKU?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
