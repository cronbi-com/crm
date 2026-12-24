/**
 * Yapay zekâ ayar ekranının saf yardımcıları. Burada ağ isteği ve durum yoktur.
 * Durum cümlelerini sunucu yazar. Bu dosya yalnız kısa etiketi, sırayı ve günün yazımını kurar.
 */
import type { TFunction } from 'i18next';
import type { YzAnahtar, YzAyarlar } from '@/baglanti/api/yapayZeka';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { sayi, tarihGunu } from '@/uygulama/bicim';

/** Anahtarın ekranda yazan beş durumu. Kapalı anahtar `etkin` alanından okunur. */
export type AnahtarDurumu = YzAnahtar['durum'] | 'kapali';

export function anahtarDurumu(anahtar: Pick<YzAnahtar, 'durum' | 'etkin'>): AnahtarDurumu {
  return anahtar.etkin ? anahtar.durum : 'kapali';
}

/** Durum yalnız renkle söylenmez. Her durumun kendi sözü ve ikonu vardır. */
export const ANAHTAR_ETIKETI: Record<AnahtarDurumu, EtiketDurumu> = {
  hazir: 'onayli',
  bekliyor: 'bekliyor',
  tukendi: 'uyari',
  gecersiz: 'iptal',
  kapali: 'kapandi',
};

export function anahtarDurumAdi(t: TFunction, durum: AnahtarDurumu): string {
  switch (durum) {
    case 'hazir':
      return t('yapay-zeka:anahtarDurumu.hazir');
    case 'bekliyor':
      return t('yapay-zeka:anahtarDurumu.bekliyor');
    case 'tukendi':
      return t('yapay-zeka:anahtarDurumu.tukendi');
    case 'gecersiz':
      return t('yapay-zeka:anahtarDurumu.gecersiz');
    case 'kapali':
      return t('yapay-zeka:anahtarDurumu.kapali');
  }
}

/** Genel durumun kısa etiketi. Cümleyi sunucu yazar. */
export function genelEtiket(
  t: TFunction,
  kod: YzAyarlar['durum_kodu'],
): { durum: EtiketDurumu; metin: string } {
  switch (kod) {
    case null:
      return { durum: 'onayli', metin: t('yapay-zeka:genel.etiket.hazir') };
    case 'kapali':
      return { durum: 'kapandi', metin: t('yapay-zeka:genel.etiket.kapali') };
    case 'ayar-yok':
      return { durum: 'taslak', metin: t('yapay-zeka:genel.etiket.bagliDegil') };
    case 'hepsi-kullanilamaz':
      return { durum: 'uyari', metin: t('yapay-zeka:genel.etiket.kullanilamiyor') };
    case 'gunluk-sinir-proje':
    case 'gunluk-sinir-kullanici':
      return { durum: 'uyari', metin: t('yapay-zeka:genel.etiket.sinirDoldu') };
  }
}

/** Anahtarın görünen izi: yalnız son dört harf. Anahtarın değeri ekranda hiç yazmaz. */
export function sonDortMetni(t: TFunction, sonDort: string): string {
  return sonDort
    ? t('yapay-zeka:anahtar.sonDort', { sonDort })
    : t('yapay-zeka:anahtar.sonDortYok');
}

/** Günlük sınırı kelimeyle söyler. Sıfır "sınır yok" demektir. */
export function sinirCumlesi(t: TFunction, tur: 'proje' | 'kullanici', sinir: number): string {
  if (tur === 'proje') {
    return sinir === 0
      ? t('yapay-zeka:sinirlar.projeYok')
      : t('yapay-zeka:sinirlar.projeVar', { sayi: sayi(sinir) });
  }
  return sinir === 0
    ? t('yapay-zeka:sinirlar.kullaniciYok')
    : t('yapay-zeka:sinirlar.kullaniciVar', { sayi: sayi(sinir) });
}

const ZAMAN_BICIMI = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/;

/**
 * Sunucunun yazdığı anı gün adıyla ve saatiyle yazar. Saat sitenin saatidir, çevrilmez.
 * Örnek: "2026-11-18 13:55:02" → "18 Kasım 2026 Çarşamba günü saat 13.55".
 * An okunamazsa `null` döner. Ekran o zaman zamanı yazmaz, uydurmaz.
 */
export function zamanMetni(t: TFunction, zaman: string | null | undefined): string | null {
  const eslesme = ZAMAN_BICIMI.exec(zaman ?? '');
  if (!eslesme) return null;
  const [, gun = '', saat = '', dakika = ''] = eslesme;
  return t('yapay-zeka:zaman', { gun: tarihGunu(gun), saat: `${saat}.${dakika}` });
}

/**
 * Sağlayıcıyı bir sıra yukarı ya da aşağı taşır ve yeni kod sırasını döner.
 * Taşınamıyorsa (en üstteki yukarı, en alttaki aşağı) `null` döner.
 */
export function siraTasi(kodlar: readonly string[], kod: string, yon: -1 | 1): string[] | null {
  const yer = kodlar.indexOf(kod);
  const hedef = yer + yon;
  if (yer < 0 || hedef < 0 || hedef >= kodlar.length) return null;
  const yeni = [...kodlar];
  [yeni[yer], yeni[hedef]] = [yeni[hedef] as string, yeni[yer] as string];
  return yeni;
}

/** Sağlayıcı kodunun biçimi. Sunucu aynı kuralı uygular. */
export const KOD_KALIBI = /^[a-z0-9][a-z0-9_-]{0,63}$/;
