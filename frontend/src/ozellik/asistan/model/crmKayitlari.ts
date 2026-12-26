import { api } from '@/baglanti/api';
import type { components } from '@/baglanti/api/tipler';
import type { AsistanKayitSonucu } from '@/baglanti/asistan';
import { adresEtkinMi } from '@/baglanti/kip';

type Tur = components['schemas']['CrmAramaTuru'];

const ADRES: Record<Tur, string> = {
  aday: '/crm/adaylar',
  firsat: '/crm/firsatlar',
  kisi: '/crm/kisiler',
  kurum: '/crm/kurumlar',
  teklif: '/crm/teklifler',
};

/** Yazarken gösterilen CRM kaydı sayısı. Kalanı arama sayfasında durur. */
const EN_COK = 6;

/**
 * Müşteri kayıtlarında arar: aday, fırsat, kişi, kurum ve teklif.
 * Asistanın kendi araması yalnız ortak, hakediş müşterisi, ödeme ve karar bulur.
 * Müşteri kayıtlarını göremeyen rol boş liste alır. Bağlantı kesilirse öteki sonuçlar yine görünür.
 */
export async function crmKayitlariBul(
  sorgu: string,
  sinyal: AbortSignal,
): Promise<AsistanKayitSonucu[]> {
  if (!adresEtkinMi('crm-ara')) return [];
  try {
    const { data } = await api.GET('/crm/ara', {
      params: { query: { q: sorgu.slice(0, 80) } },
      signal: sinyal,
    });
    return (data?.sonuclar ?? []).slice(0, EN_COK).map((k) => ({
      tur: k.tur,
      kimlik: k.kod,
      baslik: k.ad,
      aciklama: k.aciklama,
      adres: `${ADRES[k.tur]}/${k.kod}`,
    }));
  } catch (hata) {
    // İptal edilen istek hata değildir ama sonucu da saklanmaz.
    if (sinyal.aborted) throw hata;
    return [];
  }
}

/**
 * Soru alanına yazılan metin bir kaydın adı olabilir mi? Kısa ve soru işaretsiz metin olabilir.
 * Böylece kullanıcı kip değiştirmeden müşteri adını yazar ve kaydı bulur.
 */
export function kayitAdiOlabilir(metin: string): boolean {
  const sade = metin.trim();
  return !sade.includes('?') && sade.split(/\s+/).length <= 4;
}
