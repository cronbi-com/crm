/** Frappe CRM sitesinin adresi ve OAuth istemcisi. İkisi de gizli bilgi değildir. */
export type FrappeAyari = { adres: string; istemciKimligi: string };

export function frappeAyari(): FrappeAyari {
  const adres: unknown = import.meta.env.VITE_FRAPPE_ADRESI;
  const istemci: unknown = import.meta.env.VITE_FRAPPE_ISTEMCI;
  return {
    adres: typeof adres === 'string' ? adres.replace(/\/+$/, '') : '',
    istemciKimligi: typeof istemci === 'string' ? istemci : '',
  };
}
