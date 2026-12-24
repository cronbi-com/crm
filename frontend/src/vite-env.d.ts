/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `kapali` ise örnek veri (sahte API) kapanır. */
  readonly VITE_ORNEK_VERI?: string;
  /** `sales-partner`: uzaktaki Sales Partner Core. `frappe-crm`: hazır Frappe CRM sitesi. */
  readonly VITE_ARKA_UC?: string;
  /** Frappe CRM sitesinin adresi. */
  readonly VITE_FRAPPE_ADRESI?: string;
  /** Frappe'deki "Segika" e-posta hesabının adresi. Boşsa e-posta gönderimi kapalıdır. */
  readonly VITE_FRAPPE_GONDEREN?: string;
  /** `acik` ise Sales Partner kipinde destek bölümü görünür. Sitede Helpdesk gerekir. */
  readonly VITE_DESTEK?: string;
  /** Frappe'deki açık OAuth istemcisinin kimliği. */
  readonly VITE_FRAPPE_ISTEMCI?: string;
  /** `frappe` ise istekler nginx kuralı olmadan doğrudan Frappe yöntemine gider. */
  readonly VITE_API_BICIMI?: string;
  /** Uygulamanın adres kökü. Verilmezse Vite'ın `base` değeri kullanılır. */
  readonly VITE_ADRES_KOKU?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
