/** Frappe CRM sitesinin adresi ve OAuth istemcisi. İkisi de gizli bilgi değildir. */
export type FrappeAyari = {
  adres: string;
  istemciKimligi: string;
  /** Frappe'deki "Segika" e-posta hesabının adresi. Boşsa ekrandan e-posta gönderilmez. */
  gonderenAdresi: string;
};

export function frappeAyari(): FrappeAyari {
  const adres: unknown = import.meta.env.VITE_FRAPPE_ADRESI;
  const istemci: unknown = import.meta.env.VITE_FRAPPE_ISTEMCI;
  const gonderen: unknown = import.meta.env.VITE_FRAPPE_GONDEREN;
  return {
    adres: typeof adres === 'string' ? adres.replace(/\/+$/, '') : '',
    istemciKimligi: typeof istemci === 'string' ? istemci : '',
    gonderenAdresi: typeof gonderen === 'string' ? gonderen : '',
  };
}
