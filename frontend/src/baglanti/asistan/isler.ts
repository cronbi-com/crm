/**
 * Süren işler istemcisi.
 *
 * Uç: `GET /asistan/isler`. Sözleşme `api/paths/asistan.yaml#/isler` içindedir.
 * İstek tipli API istemcisiyle yapılır. Tipler sözleşmeden üretilir.
 * Gelen her kayıt yine de koruyucuyla denetlenir. Biçimi bozuk kayıt atılır.
 */
import type { Sema } from '../api';
import { api, istemciOlustur } from '../api/istemci';

export type CalismaIsi = Sema<'CalismaIsi'>;
export type CalismaIsiTuru = CalismaIsi['tur'];
export type CalismaIsiDurumu = CalismaIsi['durum'];

const TURLER: readonly string[] = ['ay_kapanisi', 'senaryo', 'aktarim'];
const DURUMLAR: readonly string[] = ['sirada', 'calisiyor', 'tamamlandi', 'hata'];

function metinYaDaBos(deger: unknown): boolean {
  return deger === null || typeof deger === 'string';
}

export function calismaIsiMi(deger: unknown): deger is CalismaIsi {
  if (typeof deger !== 'object' || deger === null) return false;
  const k = deger as Record<string, unknown>;
  return (
    typeof k.kod === 'string' &&
    typeof k.tur === 'string' &&
    TURLER.includes(k.tur) &&
    typeof k.baslik === 'string' &&
    typeof k.durum === 'string' &&
    DURUMLAR.includes(k.durum) &&
    typeof k.durum_cumlesi === 'string' &&
    metinYaDaBos(k.baslangic) &&
    metinYaDaBos(k.bitis) &&
    typeof k.adres === 'string'
  );
}

/** Süren işleri getirir. 2xx dışındaki yanıtı istemci `ApiHatasi` yapar. */
export async function calismaIsleriniGetir(kok?: string): Promise<CalismaIsi[]> {
  const istemci = kok === undefined ? api : istemciOlustur(kok);
  const { data } = await istemci.GET('/asistan/isler');
  const isler: unknown = data?.isler;
  return Array.isArray(isler) ? isler.filter(calismaIsiMi) : [];
}
