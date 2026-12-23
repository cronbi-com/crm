import { API_KOKU, ApiHatasi } from '../../api/istemci';
import { salesPartnerGetirici } from '../../frappe/salesPartner';
import type { Oturum } from '../port';
import { hataOlustur, oturumaCevir } from './ortak';

/**
 * Oturumu Sales Partner Core'un `/oturum` ucundan okur.
 * Rolü, projeyi ve ortak kodunu sunucu verir. Hesabın CRM rolü ya da profili yoksa `null` döner.
 */
export async function salesPartnerOturumu(): Promise<Oturum | null> {
  const yanit = await salesPartnerGetirici(
    new Request(`${window.location.origin}${API_KOKU}/oturum`, {
      headers: { Accept: 'application/json' },
    }),
  );
  if (yanit.ok) return oturumaCevir(await yanit.json().catch(() => null)).oturum;
  if (yanit.status === 403) return null;
  const hata = await hataOlustur(yanit);
  throw new ApiHatasi(hata.kod, hata.message, yanit.status);
}
