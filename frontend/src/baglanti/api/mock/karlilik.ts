import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Proje, Sema } from './tipler';
import {
  aylikOzetler,
  hakedisKayitlari,
  kadrolu,
  karlilik,
  musteriler,
  musteriOdemeleri,
  oduller,
  projeOrtaklari,
  projesi,
  projesiz,
} from './veri';
import { ayEkle } from './bicim';
import { API, BU_AY, personelBaglami, yanit } from './yardimci';

type OrtakKarliligi = Sema<'Karlilik'>['ortaklar'][number];
type AyKarliligi = Sema<'Karlilik'>['aylar'][number];

const PROJE_ADLARI: Record<Proje, string> = { istoc: 'iStoc', segika: 'Segika' };

/** Kuruşa yuvarlar. Örnek veri üreticisi de aynı yuvarlamayı kullanır. */
function kurus(sayi: number): number {
  return Math.round((sayi + Number.EPSILON) * 100) / 100;
}

function ekle(harita: Map<string, number>, anahtar: string, deger: number): void {
  harita.set(anahtar, (harita.get(anahtar) ?? 0) + deger);
}

// ---------------------------------------------------------------------------
// Dizinler bir kez kurulur. Hakediş dosyası büyüktür.
// ---------------------------------------------------------------------------

/** Müşterinin iade edilmeyen ödemelerinin toplamı. */
const musteriCirosu = new Map<string, number>();
for (const p of musteriOdemeleri) {
  if (!p.iade) ekle(musteriCirosu, p.musteri_kodu, p.tutar);
}

/**
 * Ortağın getirdiği müşteriler. Müşteri, onu getiren ortağa yazılır.
 * Getiren tanıştırandır. Tanıştıran yoksa kapatandır.
 */
const getirdikleri = new Map<string, string[]>();
for (const m of musteriler) {
  const kod = m.tanistiran_kodu ?? m.kapatan_kodu;
  if (!kod) continue;
  const liste = getirdikleri.get(kod);
  if (liste) liste.push(m.kod);
  else getirdikleri.set(kod, [m.kod]);
}

/** Ortağın maliyeti: nakit hakediş, kadrolu maaş ve prim, ücretsiz kullanım değeri. */
const ortakMaliyeti = new Map<string, number>();
/** `proje|ay` anahtarıyla ücretsiz kullanım ödüllerinin değeri. */
const ayOdulDegeri = new Map<string, number>();
for (const h of hakedisKayitlari) ekle(ortakMaliyeti, h.ortak_kodu, h.hakedis);
for (const k of kadrolu) ekle(ortakMaliyeti, k.ortak_kodu, k.maas + k.prim);
for (const x of oduller) {
  // Değeri bilinmeyen ödül maliyete eklenmez.
  const deger = x.deger ?? 0;
  ekle(ortakMaliyeti, x.ortak_kodu, deger);
  ekle(ayOdulDegeri, `${projesi(x.ortak_kodu)}|${x.tarih.slice(0, 7)}`, deger);
}

function ortakSatirlari(proje: Proje): OrtakKarliligi[] {
  return projeOrtaklari(proje)
    .map((o): OrtakKarliligi => {
      const musteriKodlari = getirdikleri.get(o.kod) ?? [];
      const ciro = kurus(musteriKodlari.reduce((t, kod) => t + (musteriCirosu.get(kod) ?? 0), 0));
      const maliyet = kurus(ortakMaliyeti.get(o.kod) ?? 0);
      return {
        ortak_kodu: o.kod,
        ad: o.ad,
        tur: o.tur,
        tur_adi: o.tur_adi,
        musteri_sayisi: musteriKodlari.length,
        ciro,
        ortak_maliyeti: maliyet,
        sirkete_kalan: kurus(ciro - maliyet),
      };
    })
    .sort((a, b) => b.sirkete_kalan - a.sirkete_kalan || a.ortak_kodu.localeCompare(b.ortak_kodu));
}

/** Projenin ilk ayından bu aya kadar her ay. Eski ay öncedir. Rapor ucu da okur. */
export function aySatirlari(proje: Proje, ilkAy: string): AyKarliligi[] {
  const kayitlar = new Map(
    aylikOzetler.projeler.filter((p) => p.proje === proje).map((p) => [p.ay, p]),
  );
  const satirlar: AyKarliligi[] = [];
  for (let ay = ilkAy; ay <= BU_AY; ay = ayEkle(ay, 1)) {
    const k = kayitlar.get(ay);
    const ciro = kurus(k?.tahsilat ?? 0);
    const maliyet = kurus(
      (k?.nakit_hakedis ?? 0) +
        (k?.kadrolu_maas ?? 0) +
        (k?.kadrolu_prim ?? 0) +
        (ayOdulDegeri.get(`${proje}|${ay}`) ?? 0),
    );
    satirlar.push({ ay, ciro, ortak_maliyeti: maliyet, sirkete_kalan: kurus(ciro - maliyet) });
  }
  return satirlar;
}

export const karlilikIsleyicileri: HttpHandler[] = [
  http.get(`${API}/karlilik`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const satirlar = karlilik.filter((k) => k.proje === b.proje).map(projesiz);
    const ilkAy = aylikOzetler.projeler.find((p) => p.proje === b.proje)?.ay ?? BU_AY;
    const toplam: Sema<'KarlilikSatiri'> = {
      tur: 'toplam',
      tur_adi: 'Toplam',
      musteri_sayisi: satirlar.reduce((t, s) => t + s.musteri_sayisi, 0),
      ciro: kurus(satirlar.reduce((t, s) => t + s.ciro, 0)),
      ortak_maliyeti: kurus(satirlar.reduce((t, s) => t + s.ortak_maliyeti, 0)),
      sirkete_kalan: kurus(satirlar.reduce((t, s) => t + s.sirkete_kalan, 0)),
    };
    return yanit({
      proje: b.proje,
      proje_adi: PROJE_ADLARI[b.proje],
      donem_baslangic: ilkAy,
      donem_bitis: BU_AY,
      satirlar,
      toplam,
      ortaklar: ortakSatirlari(b.proje),
      aylar: aySatirlari(b.proje, ilkAy),
    } satisfies Sema<'Karlilik'>);
  }),
];
