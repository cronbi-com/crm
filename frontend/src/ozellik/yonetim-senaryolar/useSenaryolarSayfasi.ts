import { hataMesaji, hataTuru } from './hata';
import { useSenaryolar, useTurAdlari, type SenaryoOzeti } from './sorgular';

export interface SenaryoListeSatiri {
  no: string;
  baslik: string;
  /** Türün adı. Ad gelmezse türün kodu yazılır. */
  turAdi: string;
  durum: SenaryoOzeti['durum'];
  ozetCumlesi: string;
}

/**
 * Senaryo listesinin adres süzgeci. Süzgeç adres sorgusunda durur.
 * Süzgeç yalnız sunucunun döndürdüğü listeyi daraltır. Bu bir gösterim işidir, iş kuralı değildir.
 */
export interface SenaryolarSuzgeci {
  tur?: string;
  durum?: SenaryoOzeti['durum'];
}

export const SENARYO_DURUMLARI: readonly SenaryoOzeti['durum'][] = [
  'sirada',
  'calisiyor',
  'tamamlandi',
  'hata',
];

/** Adres sorgusunu okur. Tanınmayan değerler yok sayılır. */
export function suzgeciOku(arama: Record<string, unknown>): SenaryolarSuzgeci {
  const tur = typeof arama.tur === 'string' ? arama.tur.trim() : '';
  const durum = SENARYO_DURUMLARI.find((d) => d === arama.durum);
  return {
    ...(tur && /^[a-z0-9-]+$/.test(tur) ? { tur } : {}),
    ...(durum ? { durum } : {}),
  };
}

export type SenaryolarGorunumu =
  | { durum: 'yukleniyor' }
  | { durum: 'yasak'; mesaj: string | undefined }
  | { durum: 'hata'; tekrarDene: () => void }
  | { durum: 'bos' }
  | {
      durum: 'hazir';
      /** Süzgece uyan senaryo sayısı. */
      sayi: number;
      /** Sunucunun döndürdüğü bütün senaryoların sayısı. */
      toplam: number;
      suzgecVar: boolean;
      /** Listede geçen ortak türleri. Tür süzgecinin seçenekleridir. */
      turler: { kod: string; ad: string }[];
      satirlar: SenaryoListeSatiri[];
    };

/** Senaryo listesi ekranının ViewModel kancası. Süzgeç verilmezse bütün liste görünür. */
export function useSenaryolarSayfasi(suzgec: SenaryolarSuzgeci = {}): SenaryolarGorunumu {
  const sorgu = useSenaryolar();
  const turAdlari = useTurAdlari();

  if (sorgu.isPending) return { durum: 'yukleniyor' };
  if (sorgu.isError) {
    const tur = hataTuru(sorgu.error);
    if (tur === 'yasak') return { durum: 'yasak', mesaj: hataMesaji(sorgu.error) };
    return { durum: 'hata', tekrarDene: () => void sorgu.refetch() };
  }

  const senaryolar = sorgu.data.senaryolar;
  if (senaryolar.length === 0) return { durum: 'bos' };

  const adlar = turAdlari.data ?? {};
  const uyanlar = senaryolar.filter(
    (s) =>
      (suzgec.tur === undefined || s.tur === suzgec.tur) &&
      (suzgec.durum === undefined || s.durum === suzgec.durum),
  );
  return {
    durum: 'hazir',
    sayi: uyanlar.length,
    toplam: senaryolar.length,
    suzgecVar: suzgec.tur !== undefined || suzgec.durum !== undefined,
    turler: [...new Set(senaryolar.map((s) => s.tur))].map((kod) => ({
      kod,
      ad: adlar[kod] ?? kod,
    })),
    satirlar: uyanlar.map((s) => ({
      no: s.no,
      baslik: s.baslik,
      turAdi: adlar[s.tur] ?? s.tur,
      durum: s.durum,
      ozetCumlesi: s.ozet_cumlesi,
    })),
  };
}
