/**
 * Rapor ucunun ortak yardımcıları. `rapor.ts`, `raporKurallar.ts` ve `raporKayitlari.ts`
 * bu dosyayı kullanır. Burada tutar uydurulmaz. Yardımcılar yalnız biçim kurar.
 */
import { ayEkle, ayMetni, kurus, tutarMetni } from './bicim';
import type { Sema } from './tipler';
import { meta, turler } from './veri';
import type { Baglam } from './yardimci';

export type Rapor = Sema<'Rapor'>;
export type Kaynak = Sema<'AciklamaKaynagi'>;
export type Sutun = Sema<'RaporSutunu'>;
export type Grafik = Sema<'RaporGrafigi'>;
export type Cift = Sema<'NedenSonuc'>;
export type Satir = Record<string, string | number | null>;
export type Govde = Omit<Rapor, 'nesne' | 'kimlik' | 'uretim' | 'veri_zamani'>;

/** Raporu kural üretir. Veri zamanı örnek verinin bugünüdür. */
export function rapor(nesne: string, kimlik: string, govde: Govde): Rapor {
  return { nesne, kimlik, ...govde, uretim: 'kural', veri_zamani: meta.bugun };
}

export function sutun(anahtar: string, baslik: string, tur: Sutun['tur']): Sutun {
  return { anahtar, baslik, tur };
}

const yuzdeBicimi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });

/** Oranı yüzdeyle yazar: 0,15 → "%15". */
export function yuzdeMetni(oran: number): string {
  return `%${yuzdeBicimi.format(oran * 100)}`;
}

/** Payın paydaya oranı, dört basamak. Payda sıfırsa `null` döner. */
export function oranHesapla(pay: number, payda: number): number | null {
  return payda > 0 ? Math.round((pay / payda) * 10000) / 10000 : null;
}

/** `son` ayıyla biten `adet` ay. Eski ay öncedir. */
export function aralik(son: string, adet: number): string[] {
  return Array.from({ length: adet }, (_, i) => ayEkle(son, i - adet + 1));
}

/** Türün kural seti kaynağı. Sürüm verilmezse örnek verinin hesap sürümü kullanılır. */
export function kuralKaynagi(
  b: Baglam,
  turKodu: string | undefined,
  surum: number = meta.kural_surumu,
): Kaynak {
  const tur = turler.find((t) => t.kod === turKodu);
  return {
    tur: 'kural-seti',
    kimlik: `${turKodu ?? 'genel'}-${surum}`,
    surum,
    baslik: tur ? `${tur.ad} kural seti, ${surum}. sürüm` : `Kural seti, ${surum}. sürüm`,
    adres: b.personel && turKodu ? `/yonetim/turler/${turKodu}/kurallar/${surum}` : null,
  };
}

/** İki ay arasındaki değişimi tek çift olarak anlatır. Yönler aynı değilse çift yazılmaz. */
export function degisimCifti(
  onceki: { ay: string; neden: number; sonuc: number },
  simdiki: { neden: number; sonuc: number },
  sozler: { neden: string; sonuc: string },
): Cift | null {
  const nedenFarki = kurus(simdiki.neden - onceki.neden);
  const sonucFarki = kurus(simdiki.sonuc - onceki.sonuc);
  if (nedenFarki === 0 || sonucFarki === 0) return null;
  if (Math.sign(nedenFarki) !== Math.sign(sonucFarki)) return null;
  const yon = (fark: number) => (fark > 0 ? 'arttı' : 'azaldı');
  const ayAdi = ayMetni(onceki.ay);
  return {
    neden: `${sozler.neden} ${ayAdi} ayına göre ${tutarMetni(Math.abs(nedenFarki))} ${yon(nedenFarki)}.`,
    sonuc: `${sozler.sonuc} ${ayAdi} ayına göre ${tutarMetni(Math.abs(sonucFarki))} ${yon(sonucFarki)}.`,
  };
}

/** Hakediş ayının kaynağı. Yönetim ekibi için ortak süzgeci adrese eklenir. */
export function ayKaynagi(b: Baglam, ay: string, ortak: string | null): Kaynak {
  const ek = b.personel && ortak ? `?ortak=${encodeURIComponent(ortak)}` : '';
  return {
    tur: 'hakedis-ayi',
    kimlik: ortak ? `${ortak}-${ay}` : ay,
    surum: null,
    baslik: `${ayMetni(ay)} hakedişi`,
    adres: `/hakedis/${ay}${ek}`,
  };
}

/** Ay kapanışının kaynağı. Ortak bu kaydı açamaz. */
export function kapanisKaynagi(b: Baglam, ay: string): Kaynak {
  return {
    tur: 'ay-kapanisi',
    kimlik: `${b.proje}-${ay}`,
    surum: null,
    baslik: `${ayMetni(ay)} ay kapanışı`,
    adres: b.personel ? `/yonetim/ay-kapanisi/${ay}` : null,
  };
}
