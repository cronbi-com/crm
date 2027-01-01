/**
 * Kural sürümünün değişiklik izi: kim, ne zaman, hangi değeri hangi değerden değiştirdi.
 * Gerçek sunucu aynı işi `hakedis/kural_gecmisi.py` dosyasında yapar.
 */
import type { Sema } from './tipler';
import { haftaGunluTarih } from './bicim';
import { meta } from './veri';

export type KuralIzi = Sema<'KuralIzi'>;
type Degisiklik = Sema<'KuralDegisikligi'>;
type Kayit = {
  durum: Sema<'KuralSetiOzeti'>['durum'];
  yururluk_tarihi: string | null;
  bloklar: readonly Sema<'KuralBlogu'>[];
};

const DURUM_ADLARI: Record<Kayit['durum'], string> = {
  taslak: 'Taslak',
  onayli: 'Onaylı',
  yururlukte: 'Yürürlükte',
  eski: 'Eski',
};

function anahtarli(bloklar: Kayit['bloklar']): Map<string, Sema<'KuralBlogu'>> {
  const sayac = new Map<string, number>();
  return new Map(
    bloklar.map((b) => {
      const n = (sayac.get(b.tur) ?? 0) + 1;
      sayac.set(b.tur, n);
      return [n === 1 ? b.tur : `${b.tur}#${n}`, b];
    }),
  );
}

function tarihMetni(tarih: string | null): string | null {
  return tarih === null ? null : haftaGunluTarih(tarih);
}

/** İki kaydın arasındaki değişiklikler. `esit` iki ayarı sırasız karşılaştırır. */
export function kuralFarklari(
  onceki: Kayit,
  yeni: Kayit,
  esit: (a: unknown, b: unknown) => boolean,
): Degisiklik[] {
  const liste: Degisiklik[] = [];
  if (onceki.yururluk_tarihi !== yeni.yururluk_tarihi) {
    liste.push({
      alan: 'yururluk_tarihi',
      ad: 'Yürürlük tarihi',
      eski: tarihMetni(onceki.yururluk_tarihi),
      yeni: tarihMetni(yeni.yururluk_tarihi),
      eski_deger: onceki.yururluk_tarihi,
      yeni_deger: yeni.yururluk_tarihi,
    });
  }
  if (onceki.durum !== yeni.durum) {
    liste.push({
      alan: 'durum',
      ad: 'Durum',
      eski: DURUM_ADLARI[onceki.durum],
      yeni: DURUM_ADLARI[yeni.durum],
      eski_deger: onceki.durum,
      yeni_deger: yeni.durum,
    });
  }
  const eskiler = anahtarli(onceki.bloklar);
  const yeniler = anahtarli(yeni.bloklar);
  for (const alan of new Set([...eskiler.keys(), ...yeniler.keys()])) {
    const e = eskiler.get(alan);
    const y = yeniler.get(alan);
    if (e && y && esit(e.ayarlar, y.ayarlar)) continue;
    liste.push({
      alan,
      ad: (y ?? e)?.ad ?? alan,
      eski: e?.aciklama ?? null,
      yeni: y?.aciklama ?? null,
      eski_deger: structuredClone(e?.ayarlar ?? null),
      yeni_deger: structuredClone(y?.ayarlar ?? null),
    });
  }
  const eskiSira = [...eskiler.keys()].filter((k) => yeniler.has(k));
  const yeniSira = [...yeniler.keys()].filter((k) => eskiler.has(k));
  if (eskiSira.join('|') !== yeniSira.join('|')) {
    liste.push({
      alan: 'blok_sirasi',
      ad: 'Blokların sırası',
      eski: eskiSira.map((k) => eskiler.get(k)?.ad ?? k).join(', '),
      yeni: yeniSira.map((k) => yeniler.get(k)?.ad ?? k).join(', '),
      eski_deger: eskiSira,
      yeni_deger: yeniSira,
    });
  }
  return liste;
}

/** Yeni iz satırı. Örnek API'nin saati sabittir. */
export function kuralIziYaz(
  kisi: string,
  islem: KuralIzi['islem'],
  degisiklikler: Degisiklik[] = [],
): KuralIzi {
  return { zaman: `${meta.bugun}T09:00:00`, kisi, islem, degisiklikler };
}
