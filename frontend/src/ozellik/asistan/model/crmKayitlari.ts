import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari } from '@/baglanti/api';
import type { components } from '@/baglanti/api/tipler';
import type { AsistanKayitSonucu } from '@/baglanti/asistan';
import { adresEtkinMi } from '@/baglanti/kip';

type Tur = components['schemas']['CrmAramaTuru'];
type Kayit = components['schemas']['CrmAramaSonucu'];
export type CrmKayitTuru = Tur;

/** Kayıt türü seçiminin sırası. Arama sayfasındaki sırayla aynıdır. */
export const CRM_KAYIT_TURLERI: readonly Tur[] = ['aday', 'firsat', 'kisi', 'kurum', 'teklif'];

const ADRES: Record<Tur, string> = {
  aday: '/crm/adaylar',
  firsat: '/crm/firsatlar',
  kisi: '/crm/kisiler',
  kurum: '/crm/kurumlar',
  teklif: '/crm/teklifler',
};

/** Yazarken gösterilen CRM kaydı sayısı. Kalanı arama sayfasında durur. */
const EN_COK = 6;

const kayitSonucu = (k: Kayit): AsistanKayitSonucu => ({
  tur: k.tur,
  kimlik: k.kod,
  baslik: k.ad,
  aciklama: k.aciklama,
  adres: `${ADRES[k.tur]}/${k.kod}`,
});

/**
 * Kullanıcının son açtığı müşteri kayıtları. Listeyi sunucu saklar.
 * Müşteri kayıtlarını göremeyen rolde sunucu izin vermez. O zaman veri gelmez ve liste çizilmez.
 */
export function useSonBakilanKayitlar(etkin: boolean) {
  return useQuery({
    queryKey: sorguAnahtari.crmSonBakilanlar(),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/son-bakilanlar', { signal });
      return data?.kayitlar ?? [];
    },
    select: (kayitlar) => kayitlar.map(kayitSonucu),
    enabled: etkin && adresEtkinMi('crm-ara'),
    // Kullanıcı kayıt açıp geri döner. Liste her açılışta yeniden okunur.
    staleTime: 0,
    retry: false,
  });
}

/**
 * Müşteri kayıtlarında arar: aday, fırsat, kişi, kurum ve teklif.
 * Asistanın kendi araması yalnız ortak, hakediş müşterisi, ödeme ve karar bulur.
 * Müşteri kayıtlarını göremeyen rol boş liste alır. Bağlantı kesilirse öteki sonuçlar yine görünür.
 */
export async function crmKayitlariBul(
  sorgu: string,
  sinyal: AbortSignal,
  tur: Tur | null = null,
): Promise<AsistanKayitSonucu[]> {
  if (!adresEtkinMi('crm-ara')) return [];
  try {
    const { data } = await api.GET('/crm/ara', {
      params: { query: { q: sorgu.slice(0, 80), ...(tur ? { tur } : {}) } },
      signal: sinyal,
    });
    return (data?.sonuclar ?? []).slice(0, EN_COK).map(kayitSonucu);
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
