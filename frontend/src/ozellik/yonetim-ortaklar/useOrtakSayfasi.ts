/**
 * Bir ortağın sayfasının ViewModel kancası.
 *
 * Tutarlar ve performans cümleleri sunucudan gelir. Burada hesap yapılmaz.
 * Türün alanları sunucunun şemasıyla adlandırılır. Yeni tür için kod yazılmaz.
 */
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { asilTur, jsonSemaMi, siraliAlanlar } from '@/katalog/semaForm';
import { useOrtak, useOrtakTuruSemasi, useVergiProfiliAdi } from './sorgular';

/** Varsayılan olarak görünen ay sayısı. */
export const SON_AY_SAYISI = 12;

const KOD_BICIMI = /^[a-z0-9-]+$/;

export type AlanDegeri =
  | { tur: 'metin'; metin: string }
  | { tur: 'evetHayir'; deger: boolean }
  | { tur: 'tarih'; deger: string }
  | { tur: 'sayi'; deger: number };

export interface AlanSatiri {
  anahtar: string;
  etiket: string;
  deger: AlanDegeri;
}

export type OrtakSayfaDurumu = 'yukleniyor' | 'yasak' | 'bulunamadi' | 'hata' | 'hazir';

const TARIH_BICIMI = /^\d{4}-\d{2}-\d{2}$/;

function alanDegeri(sema: Parameters<typeof asilTur>[0], deger: unknown): AlanDegeri | null {
  if (deger === null || deger === undefined || deger === '') return null;
  const tur = asilTur(sema);
  if (typeof deger === 'boolean') return { tur: 'evetHayir', deger };
  if (typeof deger === 'number') {
    const etiket = sema['x-etiketler']?.[String(deger)];
    return etiket ? { tur: 'metin', metin: etiket } : { tur: 'sayi', deger };
  }
  if (typeof deger === 'string') {
    const etiket = sema['x-etiketler']?.[deger];
    if (etiket) return { tur: 'metin', metin: etiket };
    if (tur === 'string' && sema.format === 'date' && TARIH_BICIMI.test(deger)) {
      return { tur: 'tarih', deger };
    }
    return { tur: 'metin', metin: deger };
  }
  if (Array.isArray(deger)) {
    const ogeSemasi = sema.items ?? {};
    const metinler = deger
      .map((oge) => alanDegeri(ogeSemasi, oge))
      .filter((d): d is AlanDegeri => d?.tur === 'metin')
      .map((d) => (d.tur === 'metin' ? d.metin : ''));
    return metinler.length > 0 ? { tur: 'metin', metin: metinler.join(', ') } : null;
  }
  return null;
}

/**
 * Ortağın alan değerlerini şemadaki sırayla ve adlarla verir.
 * Şemada olmayan, gizli ya da boş alanlar gösterilmez.
 */
export function alanSatirlari(sema: unknown, alanlar: Record<string, unknown>): AlanSatiri[] {
  if (!jsonSemaMi(sema)) return [];
  const satirlar: AlanSatiri[] = [];
  for (const [anahtar, alanSemasi] of siraliAlanlar(sema)) {
    if (alanSemasi['x-gizli'] === true) continue;
    const deger = alanDegeri(alanSemasi, alanlar[anahtar]);
    if (!deger) continue;
    satirlar.push({ anahtar, etiket: alanSemasi.title ?? anahtar, deger });
  }
  return satirlar;
}

export function useOrtakSayfasi(
  kod: string,
  butunAylar: boolean,
  aylarDegisti: (butun: boolean) => void,
) {
  const { t } = useTranslation();
  const gecerli = KOD_BICIMI.test(kod);
  const sorgu = useOrtak(gecerli ? kod : '');
  const ayrinti = sorgu.data;
  const sema = useOrtakTuruSemasi(ayrinti?.ortak.tur);
  const vergi = useVergiProfiliAdi(ayrinti?.ortak.vergi_profili_kodu);

  const hata = sorgu.error;
  const hataDurumu = hata instanceof ApiHatasi ? hata.durum : undefined;
  const durum: OrtakSayfaDurumu = !gecerli
    ? 'bulunamadi'
    : sorgu.isPending
      ? 'yukleniyor'
      : hataDurumu === 403
        ? 'yasak'
        : hataDurumu === 404
          ? 'bulunamadi'
          : sorgu.isError
            ? 'hata'
            : 'hazir';

  const aylar = ayrinti?.aylar ?? [];
  const gorunenAylar = butunAylar ? aylar : aylar.slice(0, SON_AY_SAYISI);

  return {
    durum,
    hataMesaji: hata instanceof ApiHatasi ? hata.mesaj : undefined,
    tekrarDene: () => void sorgu.refetch(),
    ayrinti,
    alanlar: ayrinti ? alanSatirlari(sema.data?.sema, ayrinti.ortak.alanlar) : [],
    /** Vergi profilinin adı. Ad yoksa nedenini söyleyen cümle. Ekran iç kodu hiç göstermez. */
    vergiProfili:
      vergi.ad ??
      t(
        vergi.okunamadi
          ? 'yonetim-ortaklar:ayrinti.vergiOkunamadi'
          : 'yonetim-ortaklar:ayrinti.vergiYukleniyor',
      ),
    gorunenAylar,
    toplamAySayisi: aylar.length,
    dahaFazlaAyVar: aylar.length > SON_AY_SAYISI,
    butunAylar,
    aylariDegistir: () => aylarDegisti(!butunAylar),
  };
}

export type OrtakSayfasiModeli = ReturnType<typeof useOrtakSayfasi>;
