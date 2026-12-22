import { ApiHatasi } from '@/baglanti/api';

/** Ekranın veri durumu. Görünüm bu duruma göre tek bir parça çizer. */
export type EkranDurumu =
  | { tur: 'yukleniyor' }
  | { tur: 'yasak'; mesaj: string }
  | { tur: 'bulunamadi' }
  | { tur: 'hata'; tekrarDene: () => void }
  | { tur: 'hazir' };

interface SorguDurumu {
  isPending: boolean;
  error: Error | null;
  refetch: () => unknown;
}

/** Sorguların durumunu tek ekran durumuna çevirir. İlk hata önce gelir. */
export function ekranDurumu(sorgular: readonly SorguDurumu[]): EkranDurumu {
  const hatali = sorgular.find((s) => s.error);
  if (hatali?.error) {
    const hata = hatali.error;
    if (hata instanceof ApiHatasi && hata.durum === 403) {
      return { tur: 'yasak', mesaj: hata.mesaj };
    }
    if (hata instanceof ApiHatasi && hata.durum === 404) {
      return { tur: 'bulunamadi' };
    }
    return {
      tur: 'hata',
      tekrarDene: () => {
        for (const sorgu of sorgular) {
          if (sorgu.error) void sorgu.refetch();
        }
      },
    };
  }
  if (sorgular.some((s) => s.isPending)) {
    return { tur: 'yukleniyor' };
  }
  return { tur: 'hazir' };
}

/** Hatanın kullanıcıya gösterilecek cümlesini verir. */
export function hataMesaji(hata: unknown): string | null {
  if (!hata) return null;
  if (hata instanceof ApiHatasi) return hata.mesaj;
  return hata instanceof Error ? hata.message : String(hata);
}

/** Kural sürümünün adresi. */
export function surumAdresi(tur: string, surum: number): string {
  return `/yonetim/turler/${tur}/kurallar/${surum}`;
}
