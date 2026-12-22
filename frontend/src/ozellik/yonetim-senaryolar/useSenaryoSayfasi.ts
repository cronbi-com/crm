import { ay } from '@/uygulama/bicim';
import { hataMesaji, hataTuru } from './hata';
import { useSenaryo, type Senaryo, type SenaryoAyi } from './sorgular';

/** Farkın yönü. Sunucunun farkının işaretinden seçilir. Burada hesap yapılmaz. */
export type FarkYonu = 'az' | 'fazla' | 'ayni';

export function farkYonu(fark: number): FarkYonu {
  if (fark < 0) return 'az';
  if (fark > 0) return 'fazla';
  return 'ayni';
}

/** Varsayılan olarak gösterilen son ay sayısı. */
export const VARSAYILAN_AY_SAYISI = 12;

export interface TurSatiri {
  anahtar: string;
  etiket: string;
  eski: number;
  yeni: number;
  /** Sunucunun yazdığı fark. İşaretlidir. Grafik bu değeri çizer. */
  fark: number;
  yon: FarkYonu;
}

export interface Degisiklik {
  anahtar: string;
  etiket: string;
  /** Sunucunun farkının işaretsiz yazımı. Cümle yönü ayrıca söyler. */
  miktar: number;
  yon: FarkYonu;
}

export type SenaryoGorunumu =
  | { durum: 'yukleniyor' }
  | { durum: 'yasak'; mesaj: string | undefined }
  | { durum: 'bulunamadi' }
  | { durum: 'hata'; tekrarDene: () => void }
  | {
      durum: 'hazir';
      senaryo: Senaryo;
      /** Senaryo bittiyse sonuç gösterilir. */
      sonucHazir: boolean;
      donem: { baslangic: string; bitis: string };
      toplamYonu: FarkYonu;
      turSatirlari: TurSatiri[];
      sirketYonu: FarkYonu;
      degisiklikler: Degisiklik[];
      aylar: SenaryoAyi[];
      ayDugmesiGorunur: boolean;
      tumAylarGorunur: boolean;
      /** Taslak kural sürümünün adres parçaları. Sürüm yoksa boştur. */
      taslakAdresi: { tur: string; surum: string } | null;
    };

/** Senaryo sonucu ekranının ViewModel kancası. */
export function useSenaryoSayfasi({
  no,
  tumAylar,
}: {
  no: string;
  tumAylar: boolean;
}): SenaryoGorunumu {
  const sorgu = useSenaryo(no);

  if (no.length === 0) return { durum: 'bulunamadi' };
  if (sorgu.isPending) return { durum: 'yukleniyor' };
  if (sorgu.isError) {
    const tur = hataTuru(sorgu.error);
    if (tur === 'yasak') return { durum: 'yasak', mesaj: hataMesaji(sorgu.error) };
    if (tur === 'bulunamadi') return { durum: 'bulunamadi' };
    return { durum: 'hata', tekrarDene: () => void sorgu.refetch() };
  }

  const s = sorgu.data;
  const fazlaAy = s.aylar.length > VARSAYILAN_AY_SAYISI;
  return {
    durum: 'hazir',
    senaryo: s,
    sonucHazir: s.durum === 'tamamlandi',
    donem: { baslangic: ay(s.donem_baslangic), bitis: ay(s.donem_bitis) },
    toplamYonu: farkYonu(s.toplam.fark),
    turSatirlari: s.turler.map((t) => ({
      anahtar: t.kod ?? t.etiket,
      etiket: t.etiket,
      eski: t.eski_tutar,
      yeni: t.yeni_tutar,
      fark: t.fark,
      yon: farkYonu(t.fark),
    })),
    sirketYonu: farkYonu(s.sirket_toplami.fark),
    degisiklikler: s.en_buyuk_degisiklikler.map((d) => ({
      anahtar: d.kod ?? d.etiket,
      etiket: d.etiket,
      miktar: Math.abs(d.fark),
      yon: farkYonu(d.fark),
    })),
    aylar: tumAylar || !fazlaAy ? s.aylar : s.aylar.slice(-VARSAYILAN_AY_SAYISI),
    ayDugmesiGorunur: fazlaAy && !tumAylar,
    tumAylarGorunur: tumAylar || !fazlaAy,
    taslakAdresi: s.kural_surumu === null ? null : { tur: s.tur, surum: String(s.kural_surumu) },
  };
}
