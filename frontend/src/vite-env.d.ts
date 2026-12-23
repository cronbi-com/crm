/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `kapali` ise örnek veri (sahte API) kapanır. */
  readonly VITE_ORNEK_VERI?: string;
  /** `frappe-crm` ise ekran hazır bir Frappe CRM sitesine doğrudan bağlanır. */
  readonly VITE_ARKA_UC?: string;
  /** Frappe CRM sitesinin adresi. */
  readonly VITE_FRAPPE_ADRESI?: string;
  /** Frappe'deki "Segika" e-posta hesabının adresi. Boşsa e-posta gönderimi kapalıdır. */
  readonly VITE_FRAPPE_GONDEREN?: string;
  /** Frappe'deki açık OAuth istemcisinin kimliği. */
  readonly VITE_FRAPPE_ISTEMCI?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
