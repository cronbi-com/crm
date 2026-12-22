/**
 * Asistan taslaklarının örnek API işleyicileri.
 *
 * Örnek asistan taslağı model olmadan, sunucu kurallarıyla hazırlar. Sonuç her zaman aynıdır.
 * - Karar taslağı: isteğiniz "onaylayın" ya da "reddedin" diyorsa o cevap seçilir.
 *   Demiyorsa kararın türüne ve sunucunun hesapladığı etkiye bakan kural seçer.
 * - Kural taslağı: isteğinizdeki sayı ve alan adı okunur. Örneğin "Prim oranını yüzde 10 yapın."
 *   Asistan sayı seçmez. Sayıyı kullanıcı yazar.
 *
 * Taslak hiçbir kaydı değiştirmez. Onay normal karar ya da kural ucundan gelir.
 * Aynı hedefin açık taslağı varsa yeni istek aynı taslağın sürümünü bir artırır.
 * Değişiklikler bellekte tutulur. Sayfa yenilenince her şey baştan başlar.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Proje, Rol, Sema } from './tipler';
import { kuralBloklari, meta } from './veri';
import { haftaGunluTarih, kurussuzTutarMetni } from './bicim';
import { API, hata, HATALAR, yanit, type OrnekYanit } from './yardimci';
import {
  blokOzetiYaz,
  govdeOku,
  kuralBul,
  kuralDurumu,
  nesneMi,
  sahipBaglami,
  turAdlari,
  yururluktekiKural,
} from './kurallar';
import { kararBul } from './yonetim';
import {
  acikTaslakBul,
  kararIzi,
  kuralIzi,
  taslakKaydet,
  taslakKaydiBul,
  yeniTaslakKimligi,
} from './taslakDeposu';

type Taslak = Sema<'Taslak'>;
type Karar = Sema<'Karar'>;
type Hedef = Sema<'TaslakHedefi'>;
type Gerekce = Sema<'TaslakGerekcesi'>;
type BlokTuru = Sema<'KuralBloguTuru'>;

/** Hazırlanan taslağın değişen kısmı. Kimlik, sürüm ve zaman depoda eklenir. */
type TaslakIcerigi = Omit<
  Taslak,
  'kimlik' | 'surum' | 'durum' | 'olusturan' | 'uretim' | 'olusturma_zamani'
> & { iz: string };

/** Örnek zaman her zaman aynıdır. Böylece taslak tekrarlanabilir. */
const ORNEK_ZAMAN = `${meta.bugun}T09:00:00+03:00`;

// ---------------------------------------------------------------------------
// Karar taslağı
// ---------------------------------------------------------------------------

const KARAR_DURUM_ADI: Record<Karar['durum'], string> = {
  bekliyor: 'Bekliyor',
  onaylandi: 'Onaylandı',
  reddedildi: 'Reddedildi',
};

const SECIM_ADI = { onayla: 'Onaylanır', reddet: 'Reddedilir' } as const;

type Secim = Sema<'KararSecenegi'>;

/** İsteğin açıkça söylediği cevap. Söylemiyorsa `null` döner. */
function istekteSecim(istek: string): Secim | null {
  const kucuk = istek.toLocaleLowerCase('tr');
  if (/\bred(?:d|de)|\bret\b/.test(kucuk)) return 'reddet';
  if (/\bonay/.test(kucuk)) return 'onayla';
  return null;
}

/** Kural, kararın türüne ve sunucunun etkisine bakarak cevap seçer. */
function kuralaGoreSecim(k: Karar): { secim: Secim; gerekce: Gerekce } | null {
  if (k.tur === 'odeme_talebi') {
    return {
      secim: 'onayla',
      gerekce: {
        kural: 'karar.odeme-talepleri-acik',
        cumle: 'Bu ayın kapanışı bitti ve ödeme talepleri açıldı. Tutarı sunucu hesapladı.',
      },
    };
  }
  if (k.tur === 'kural_seti' && k.etki_tutari !== null && k.etki_tutari !== 0) {
    return k.etki_tutari < 0
      ? {
          secim: 'onayla',
          gerekce: {
            kural: 'karar.kural-daha-az-odeme',
            cumle: 'Senaryoya göre bu taslakla şirket daha az ödeme yapar.',
          },
        }
      : {
          secim: 'reddet',
          gerekce: {
            kural: 'karar.kural-daha-fazla-odeme',
            cumle: 'Senaryoya göre bu taslakla şirket daha fazla ödeme yapar.',
          },
        };
  }
  return null;
}

function kararTaslagi(k: Karar, istek: string): TaslakIcerigi | OrnekYanit {
  if (k.tur === 'ay_kapanisi') {
    return hata(409, 'kapanis-ekraninda', 'Bu kararı ay kapanışı ekranında verin.');
  }
  if (k.durum !== 'bekliyor') {
    return hata(409, 'karar-verildi', 'Bu karar daha önce verildi.');
  }
  const gerekce: Gerekce[] = [];
  let secim = istekteSecim(istek);
  if (secim) {
    gerekce.push({
      kural: 'karar.istekteki-cevap',
      cumle:
        secim === 'onayla'
          ? 'İsteğinizde kararı onaylamak istediniz.'
          : 'İsteğinizde kararı reddetmek istediniz.',
    });
  } else {
    const kural = kuralaGoreSecim(k);
    if (!kural) {
      return hata(
        409,
        'kural-yok',
        'Bu karar için hazır kural yok. İsteğinize "onaylayın" ya da "reddedin" yazın.',
      );
    }
    secim = kural.secim;
    gerekce.push(kural.gerekce);
  }
  if (k.son_tarih) {
    gerekce.push({
      kural: k.gecikti ? 'karar.son-gun-gecti' : 'karar.son-gun',
      cumle: k.gecikti
        ? `Kararın son günü ${haftaGunluTarih(k.son_tarih)} idi. Son gün geçti.`
        : `Kararın son günü ${haftaGunluTarih(k.son_tarih)}.`,
    });
  }
  const sonrakiDurum = secim === 'onayla' ? 'onaylandi' : 'reddedildi';
  const paraIsi = k.tur === 'odeme_talebi';
  return {
    tur: 'karar',
    hedef: { kod: k.no },
    istek,
    baslik: k.baslik,
    once: {
      ozet: k.aciklama,
      alanlar: [
        { alan: 'durum', etiket: 'Kararın durumu', deger: KARAR_DURUM_ADI[k.durum] },
        { alan: 'cevap', etiket: 'Cevap', deger: 'Henüz verilmedi' },
      ],
    },
    sonra: {
      ozet: secim === 'onayla' ? 'Onaylarsanız karar onaylanır.' : 'Onaylarsanız karar reddedilir.',
      alanlar: [
        { alan: 'durum', etiket: 'Kararın durumu', deger: KARAR_DURUM_ADI[sonrakiDurum] },
        { alan: 'cevap', etiket: 'Cevap', deger: SECIM_ADI[secim] },
      ],
    },
    farklar: [
      {
        alan: 'durum',
        etiket: 'Kararın durumu',
        once: KARAR_DURUM_ADI[k.durum],
        sonra: KARAR_DURUM_ADI[sonrakiDurum],
      },
      { alan: 'cevap', etiket: 'Cevap', once: 'Henüz verilmedi', sonra: SECIM_ADI[secim] },
    ],
    gerekce,
    kaynaklar: [
      { tur: 'karar', baslik: k.baslik, adres: `/yonetim/kararlar?karar=${k.no}` },
      { tur: 'inceleme', baslik: 'Kararın inceleme ekranı', adres: k.adres },
    ],
    // Etki yalnız onayda gerçekleşir. Tutarı sunucu hesapladı.
    etki: secim === 'onayla' ? k.etki : null,
    onay_turu: paraIsi ? 'para' : 'kural',
    geri_alinabilir: false,
    uygulama: { tur: 'karar', no: k.no, secim },
    iz: kararIzi(k),
  };
}

// ---------------------------------------------------------------------------
// Kural taslağı
// ---------------------------------------------------------------------------

type AlanTuru = 'oran' | 'ay' | 'tutar' | 'sayi';

interface DegisebilirAlan {
  blok: BlokTuru;
  ayar: string;
  /** İstekte bu alanı tanıtan sözler. */
  anahtar: RegExp;
  tur: AlanTuru;
  etiket: string;
}

/** Örnek asistanın değiştirebildiği alanlar. Sıra önemlidir. İlk eşleşen alan seçilir. */
const ALANLAR: readonly DegisebilirAlan[] = [
  {
    blok: 'maas-prim',
    ayar: 'kota_carpani',
    anahtar: /çarpan/,
    tur: 'sayi',
    etiket: 'Kota çarpanı',
  },
  { blok: 'maas-prim', ayar: 'prim_orani', anahtar: /prim/, tur: 'oran', etiket: 'Prim oranı' },
  {
    blok: 'takip-suresi',
    ayar: 'gecerlilik_ay',
    anahtar: /takip/,
    tur: 'ay',
    etiket: 'Takip süresi',
  },
  {
    blok: 'taban-oran',
    ayar: 'kapatir',
    anahtar: /taban/,
    tur: 'oran',
    etiket: 'Satışı kapatanın taban oranı',
  },
  {
    blok: 'hak-kazanma',
    ayar: 'olcum_suresi_ay',
    anahtar: /ölçüm/,
    tur: 'ay',
    etiket: 'Ölçüm süresi',
  },
  {
    blok: 'hak-kazanma',
    ayar: 'esik',
    anahtar: /eşik|hak kazanma/,
    tur: 'tutar',
    etiket: 'Hak kazanma eşiği',
  },
];

const ANLASILMADI =
  'İsteği anlayamadık. Alanın adını ve yeni değeri yazın. Örneğin: "Prim oranını yüzde 10 yapın."';

/** İstekteki sayıyı okur. "30.000" binlik ayraçlıdır. "12,5" ondalıklıdır. Önce yüzde aranır. */
function sayiOku(istek: string): { deger: number; yuzde: boolean } | null {
  const SAYI = String.raw`(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)`;
  const yuzdeli =
    new RegExp(String.raw`(?:%|yüzde)\s*` + SAYI).exec(istek) ??
    new RegExp(SAYI + String.raw`\s*%`).exec(istek);
  const eslesme = yuzdeli ?? new RegExp(SAYI).exec(istek);
  if (!eslesme?.[1]) return null;
  const deger = Number(eslesme[1].replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(deger)) return null;
  return { deger, yuzde: yuzdeli !== null };
}

function degerMetni(tur: AlanTuru, deger: unknown): string {
  if (typeof deger !== 'number') return 'Yok';
  switch (tur) {
    case 'oran':
      return `%${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(deger * 100)}`;
    case 'ay':
      return `${deger} ay`;
    case 'tutar':
      return kurussuzTutarMetni(deger);
    case 'sayi':
      return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(deger);
  }
}

/** Yeni değeri alanın birimine çevirir. Geçersizse hata cümlesi döner. */
function yeniDeger(alan: DegisebilirAlan, okunan: { deger: number }): number | string {
  const d = okunan.deger;
  switch (alan.tur) {
    case 'oran':
      if (d < 0 || d > 100) return 'Oran yüzde 0 ile yüzde 100 arasında olmalı.';
      return Math.round(d * 100) / 10000;
    case 'ay':
      if (!Number.isInteger(d) || d < 1 || d > 36) return 'Süre 1 ile 36 ay arasında olmalı.';
      return d;
    case 'tutar':
      if (d < 0) return 'Tutar sıfırdan küçük olamaz.';
      return d;
    case 'sayi':
      if (d <= 0) return 'Değer sıfırdan büyük olmalı.';
      return d;
  }
}

function blokAdi(tur: string): string {
  return kuralBloklari.find((k) => k.tur === tur)?.ad ?? tur;
}

function kuralTaslagi(proje: Proje, hedef: Hedef, istek: string): TaslakIcerigi | OrnekYanit {
  if (hedef.surum === undefined) {
    return hata(400, 'surum-yok', 'Kural taslağının sürüm numarasını gönderin.');
  }
  const kural = kuralBul(proje, hedef.kod, hedef.surum);
  if (!kural) return HATALAR.kayitYok();
  if (kural.durum !== 'taslak') {
    return hata(409, 'onayli-surum', 'Onaylı sürüm değişmez. Önce yeni bir taslak açın.');
  }
  const kucuk = istek.toLocaleLowerCase('tr');
  const alan = ALANLAR.find(
    (a) => a.anahtar.test(kucuk) && kural.bloklar.some((b) => b.tur === a.blok),
  );
  const okunan = sayiOku(kucuk);
  if (!alan || !okunan) return hata(409, 'istek-anlasilmadi', ANLASILMADI);
  const yeni = yeniDeger(alan, okunan);
  if (typeof yeni === 'string') return hata(409, 'deger-gecersiz', yeni);

  const yer = kural.bloklar.findIndex((b) => b.tur === alan.blok);
  const eskiBlok = kural.bloklar[yer];
  if (!eskiBlok) return hata(409, 'istek-anlasilmadi', ANLASILMADI);
  const eski = eskiBlok.ayarlar[alan.ayar];
  if (eski === yeni) {
    return hata(409, 'ayni-deger', 'Bu değer taslakta zaten var. Başka bir değer yazın.');
  }
  const yeniAyarlar = { ...eskiBlok.ayarlar, [alan.ayar]: yeni };
  const bloklar = kural.bloklar.map((b, i) => ({
    tur: b.tur,
    ayarlar: i === yer ? yeniAyarlar : b.ayarlar,
  }));

  const secenek = {
    katkilar: kuralDurumu().turler.find((t) => t.kod === kural.tur)?.katkilar,
    turAdlari: turAdlari(),
  };
  const turAdi = turAdlari()[kural.tur] ?? kural.tur;
  const ad = blokAdi(alan.blok);
  const eskiMetin = degerMetni(alan.tur, eski);
  const yeniMetin = degerMetni(alan.tur, yeni);
  const eskiOzet = blokOzetiYaz(alan.blok, eskiBlok.ayarlar, secenek);
  const yeniOzet = blokOzetiYaz(alan.blok, yeniAyarlar, secenek);
  const degerAlani = `${alan.blok}.${alan.ayar}`;
  const ozetAlani = `${alan.blok}.anlatim`;
  const ozetEtiketi = `${ad} bloğunun anlatımı`;

  const yururlukte = yururluktekiKural(proje, kural.tur);
  const kaynaklar: Sema<'TaslakKaynagi'>[] = [
    {
      tur: 'kural-surumu',
      baslik: `${turAdi}, sürüm ${kural.surum} taslağı`,
      adres: `/yonetim/turler/${kural.tur}/kurallar/${kural.surum}`,
    },
  ];
  if (yururlukte) {
    kaynaklar.push({
      tur: 'kural-surumu',
      baslik: `${turAdi}, yürürlükteki sürüm ${yururlukte.surum}`,
      adres: `/yonetim/turler/${kural.tur}/kurallar/${yururlukte.surum}`,
    });
  }

  return {
    tur: 'kural',
    hedef: { kod: kural.tur, surum: kural.surum },
    istek,
    baslik: `${turAdi} için ${alan.etiket.toLocaleLowerCase('tr')} değişikliği`,
    once: {
      ozet: `Taslakta ${alan.etiket.toLocaleLowerCase('tr')} ${eskiMetin}.`,
      alanlar: [
        { alan: degerAlani, etiket: alan.etiket, deger: eskiMetin },
        { alan: ozetAlani, etiket: ozetEtiketi, deger: eskiOzet },
      ],
    },
    sonra: {
      ozet: `Onaylarsanız ${alan.etiket.toLocaleLowerCase('tr')} ${yeniMetin} olur.`,
      alanlar: [
        { alan: degerAlani, etiket: alan.etiket, deger: yeniMetin },
        { alan: ozetAlani, etiket: ozetEtiketi, deger: yeniOzet },
      ],
    },
    farklar: [
      { alan: degerAlani, etiket: alan.etiket, once: eskiMetin, sonra: yeniMetin },
      ...(eskiOzet === yeniOzet
        ? []
        : [{ alan: ozetAlani, etiket: ozetEtiketi, once: eskiOzet, sonra: yeniOzet }]),
    ],
    gerekce: [
      {
        kural: 'kural.istekteki-deger',
        cumle: `Yeni değeri siz yazdınız: ${yeniMetin}. Asistan değer seçmedi.`,
      },
      {
        kural: 'kural.tek-alan',
        cumle: `Taslak yalnız ${ad} bloğundaki bu alanı değiştirir. Diğer bloklar aynı kalır.`,
      },
      {
        kural: 'kural.senaryo-gerekir',
        cumle: 'Taslak değişince son senaryo silinir. Yayından önce senaryoyu yeniden çalıştırın.',
      },
    ],
    kaynaklar,
    // Para etkisini senaryo hesaplar. Taslak tutar tahmin etmez.
    etki: null,
    onay_turu: 'kural',
    geri_alinabilir: true,
    uygulama: {
      tur: 'kural',
      kural_turu: kural.tur,
      surum: kural.surum,
      yururluk_tarihi: kural.yururluk_tarihi ?? null,
      bloklar: bloklar as Sema<'KuralUygulamasi'>['bloklar'],
    },
    iz: kuralIzi(kural),
  };
}

// ---------------------------------------------------------------------------
// İstek ve görünüm
// ---------------------------------------------------------------------------

/** Taslağın şimdiki izi. Hedef bulunamazsa `null` döner. */
function hedefIzi(proje: Proje, rol: Rol, t: Taslak): string | null {
  if (t.tur === 'karar') {
    const k = kararBul(proje, t.hedef.kod, rol);
    return k ? kararIzi(k) : null;
  }
  const kural = t.hedef.surum ? kuralBul(proje, t.hedef.kod, t.hedef.surum) : undefined;
  return kural ? kuralIzi(kural) : null;
}

/** Hedef kayıt taslaktan sonra değiştiyse açık taslak eskir. */
function eskidiyseIsaretle(proje: Proje, rol: Rol, kimlik: string): Taslak | undefined {
  const kayit = taslakKaydiBul(proje, kimlik);
  if (!kayit) return undefined;
  if (kayit.taslak.durum === 'taslak' && hedefIzi(proje, rol, kayit.taslak) !== kayit.iz) {
    kayit.taslak.durum = 'eskidi';
  }
  return kayit.taslak;
}

function istegiOku(govde: unknown): { tur: Taslak['tur']; hedef: Hedef; istek: string } | null {
  if (!nesneMi(govde) || !nesneMi(govde.hedef)) return null;
  const { tur, hedef, istek } = govde;
  if (tur !== 'karar' && tur !== 'kural') return null;
  if (typeof hedef.kod !== 'string' || hedef.kod.length === 0) return null;
  if (hedef.surum !== undefined && !(Number.isInteger(hedef.surum) && Number(hedef.surum) > 0)) {
    return null;
  }
  if (typeof istek !== 'string' || istek.length > 500) return null;
  const temizHedef: Hedef =
    hedef.surum === undefined ? { kod: hedef.kod } : { kod: hedef.kod, surum: Number(hedef.surum) };
  return { tur, hedef: temizHedef, istek: istek.trim() };
}

export const taslaklarIsleyicileri: HttpHandler[] = [
  http.post(`${API}/taslaklar`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const istek = istegiOku(await govdeOku(request));
    if (!istek)
      return hata(400, 'gecersiz-govde', 'Taslağın türünü, hedefini ve isteğini gönderin.');

    let icerik: TaslakIcerigi | OrnekYanit;
    if (istek.tur === 'karar') {
      const karar = kararBul(b.proje, istek.hedef.kod, b.rol);
      if (!karar) return HATALAR.kayitYok();
      icerik = kararTaslagi(karar, istek.istek);
    } else {
      if (istek.istek.length === 0) return hata(409, 'istek-anlasilmadi', ANLASILMADI);
      icerik = kuralTaslagi(b.proje, istek.hedef, istek.istek);
    }
    if (icerik instanceof HttpResponse) return icerik;

    const { iz, ...govde } = icerik;
    const acik = acikTaslakBul(b.proje, govde.tur, govde.hedef);
    const taslak: Taslak = {
      ...govde,
      kimlik: acik?.taslak.kimlik ?? yeniTaslakKimligi(),
      surum: (acik?.taslak.surum ?? 0) + 1,
      durum: 'taslak',
      olusturan: 'asistan',
      uretim: 'kural',
      olusturma_zamani: ORNEK_ZAMAN,
    };
    taslakKaydet({ proje: b.proje, taslak, iz });
    return yanit(taslak satisfies Taslak, 201);
  }),

  http.get(`${API}/taslaklar/:kimlik`, ({ params }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const taslak = eskidiyseIsaretle(b.proje, b.rol, String(params.kimlik));
    if (!taslak) return HATALAR.kayitYok();
    return yanit(taslak satisfies Taslak);
  }),

  http.post(`${API}/taslaklar/:kimlik/reddet`, async ({ params, request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    if (!nesneMi(govde) || !Number.isInteger(govde.surum)) {
      return hata(400, 'gecersiz-govde', 'İncelediğiniz taslağın sürümünü gönderin.');
    }
    const taslak = eskidiyseIsaretle(b.proje, b.rol, String(params.kimlik));
    if (!taslak) return HATALAR.kayitYok();
    if (taslak.durum !== 'taslak' && taslak.durum !== 'eskidi') {
      return hata(409, 'taslak-kapali', 'Bu taslak kapandı. Yeni bir taslak hazırlayın.');
    }
    if (taslak.surum !== govde.surum) {
      return hata(409, 'taslak-degisti', 'Taslak değişti. Yeni hâlini inceleyin.');
    }
    taslak.durum = 'reddedildi';
    return yanit(taslak satisfies Taslak);
  }),
];
