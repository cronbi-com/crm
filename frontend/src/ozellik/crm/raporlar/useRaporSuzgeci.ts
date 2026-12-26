/**
 * Satış raporunun süzgeci: tarih aralığı ve satış temsilcisi.
 * Seçim adres çubuğunda durur. Sayfa yenilenince ve bağlantı paylaşılınca seçim korunur.
 */
import { useNavigate, useSearch } from '@tanstack/react-router';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import { useRaporTemsilcileriSorgusu, type RaporDonemi, type RaporSuzgeci } from '../sorgular';

const ADRES = '/crm/raporlar';
export const HAZIR_DONEMLER = [
  'bugun',
  'bu-hafta',
  'gecen-hafta',
  'bu-ay',
  'gecen-ay',
] as const satisfies readonly RaporDonemi[];
/** Seçim kutusundaki değerler. "hepsi" süzgeç koymaz, "aralik" iki gün kutusunu açar. */
export const DONEM_SECIMLERI = ['hepsi', ...HAZIR_DONEMLER, 'aralik'] as const;
export type DonemSecimi = (typeof DONEM_SECIMLERI)[number];

const gunOku = (deger: unknown): string | null =>
  typeof deger === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(deger) &&
  dayjs(deger).format('YYYY-MM-DD') === deger
    ? deger
    : null;

export function useRaporSuzgeci() {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();

  const donem: DonemSecimi = DONEM_SECIMLERI.find((d) => d === arama.donem) ?? 'hepsi';
  const baslangic = donem === 'aralik' ? gunOku(arama.baslangic) : null;
  const bitis = donem === 'aralik' ? gunOku(arama.bitis) : null;
  const sorumlu = typeof arama.sorumlu === 'string' && arama.sorumlu ? arama.sorumlu : null;
  const siraYanlis = baslangic !== null && bitis !== null && bitis < baslangic;

  const suzgec = useMemo<RaporSuzgeci>(() => {
    const kisi = sorumlu ? { sorumlu } : {};
    if (donem === 'hepsi') return kisi;
    if (donem !== 'aralik') return { ...kisi, donem };
    return baslangic && bitis && !siraYanlis ? { ...kisi, baslangic, bitis } : kisi;
  }, [donem, baslangic, bitis, siraYanlis, sorumlu]);

  /** Boş değer adresten silinir. Açık kayıt penceresi süzgeç değişince kapanır. */
  function yaz(yeni: Record<string, string | null>) {
    const birlesik: Record<string, unknown> = { ...arama, olcut: null, kisi: null, ...yeni };
    void gezin({
      to: ADRES,
      search: Object.fromEntries(
        Object.entries(birlesik).filter(([, deger]) => deger !== null && deger !== ''),
      ),
    });
  }

  const temsilciler = useRaporTemsilcileriSorgusu(suzgec);
  const secenekler = temsilciler.data?.secenekler ?? [];

  return {
    suzgec,
    donem,
    baslangic,
    bitis,
    /** İki gün de seçilmeden rapor değişmez. */
    gunEksik: donem === 'aralik' && (baslangic === null || bitis === null),
    siraYanlis,
    sorumlu,
    /** Tek temsilci gören kişiye temsilci seçimi çizilmez. Adreste temsilci varsa kaldırabilsin. */
    temsilciSecilir: secenekler.length > 1 || sorumlu !== null,
    secenekler,
    temsilciler,
    donemSec: (yeni: DonemSecimi) =>
      yaz({ donem: yeni === 'hepsi' ? null : yeni, baslangic: null, bitis: null }),
    baslangicSec: (gun: string | null) => yaz({ baslangic: gun }),
    bitisSec: (gun: string | null) => yaz({ bitis: gun }),
    sorumluSec: (kod: string) => yaz({ sorumlu: kod || null }),
    /** Bir sayının kayıtlarını açar. Pencere de adreste durur, geri düğmesi onu kapatır. */
    kayitlariAc: (olcut: string, kisi: string) => yaz({ olcut, kisi }),
    kayitlariKapat: () => yaz({}),
    acikOlcut: typeof arama.olcut === 'string' ? arama.olcut : null,
    acikKisi: typeof arama.kisi === 'string' ? arama.kisi : null,
  };
}

export type RaporSuzgeciModeli = ReturnType<typeof useRaporSuzgeci>;
