/**
 * Benzer kayıt uyarısından birleştirme. Kurallar backend'deki `benzer_birlestirme.py` ile aynıdır.
 *
 * - Yeni kayıt formunda yazılanlar var olan kayda geçer. İkinci kayıt açılmaz.
 * - Aday düzenleme formunda önce form adaya yazılır, sonra iki aday tek kayda iner.
 * - Dolu alan sessizce değişmez. Farklı değerler `cakisanlar` listesindedir ve seçim ister.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  bildirimEkle,
  birlestirenBaglami,
  crmDeposu,
  denetimYaz,
  etkinOzelAlanlar,
  formuDogrula,
  gorunenAd,
  govdeOku,
  kurumBul,
  metin,
  nesne,
  ozelDegerleriOku,
  ozelDegerMetni,
  sade,
  secenekler,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
  varsayilanSahip,
  yazanBilgisi,
  yeniNotSaati,
} from './crm';
import { adayDuzenle, adayDuzenlemesi, formuAdayaYaz } from './crmAdayDuzenle';
import { sadeMetin } from '../sadeMetin';
import { bolgeOku } from './crmBolge';
import {
  alanlar as kayitAlanlari,
  alanYaniti,
  birlesenFarklari,
  birlesenYazilir,
  degerleriYaz,
  donustu,
  donusumEngeli,
  ikisiniBirlestir,
  kayitlar,
  kayitYaniti,
  kodSirasi,
  silinendenGelenler,
  surumu,
  type Alan,
  type Kayit,
} from './crmBirlestirme';
import { formSemasi } from './crmSema';
import type { AdayKaydi } from './crmVeri';
import { numaraAnahtari } from './telefon';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, hata, HATALAR, yanit, type Baglam, type OrnekYanit } from './yardimci';

type Alanlar = Record<string, unknown>;
type Tur = Sema<'CrmMukerrerTuru'>;
type YeriOlmayan = Sema<'CrmBenzerKarsilastirma'>['yeri_olmayanlar'][number];

/** Henüz kaydedilmemiş formun kodu. */
const FORM_KODU = 'form';
/** Form ve formun işlenebildiği kayıt türleri. */
const HEDEFLER: Record<Tur, readonly Tur[]> = {
  aday: ['aday', 'kisi'],
  kisi: ['kisi', 'aday'],
  kurum: ['kurum'],
};
/** Yeni kayıt formunda karşılığı olan karşılaştırma alanları. Özel alanlar ayrıca eklenir. */
const FORM_ALANLARI: Record<Tur, readonly string[]> = {
  aday: 'ad telefon eposta kurum sorumlu kaynak ihtiyac sehir job-title'.split(' '),
  kisi: 'ad telefon eposta kurum sorumlu unvan'.split(' '),
  kurum: 'ad sektor sehir sorumlu'.split(' '),
};
/** Adı formda ve karşılaştırmada ayrı olan alanlar. */
const ALAN_KODLARI: Record<string, string> = {
  kurum_adi: 'kurum',
  unvan: 'job-title',
  // Şehir, ilçe ve iş merkezi tek seçimdir.
  ilce: 'sehir',
  is_merkezi: 'sehir',
};
/** Yazılış farkının önemsiz olduğu alanlar. */
const SADE_ALANLAR = new Set(['ad', 'eposta', 'kurum', 'sehir', 'sektor', 'unvan', 'job-title']);
const TUR_BELIRTME: Record<Tur, string> = { aday: 'adaya', kisi: 'kişiye', kurum: 'kuruma' };
const AYRI_TUR = 'Aday ile kişi ayrı türde kayıttır. Bu ikisi tek kayda inmez.';
const GECERSIZ = () =>
  hata(400, 'birlestirme-gecersiz', 'Birleştirilecek formu ve kaydı gönderin.');

const turMu = (deger: unknown): deger is Tur =>
  typeof deger === 'string' && Object.hasOwn(HEDEFLER, deger);

/** İki değer aynı bilgi mi? Serbest metinde yalnız fazla boşluk önemsizdir. */
function ayni(kod: string, bir: string, iki: string): boolean {
  const bosluksuz = (deger: string) => deger.trim().replace(/\s+/g, ' ');
  const anahtar = kod === 'telefon' ? numaraAnahtari : SADE_ALANLAR.has(kod) ? sade : bosluksuz;
  return bir === iki || (anahtar(bir) !== '' && anahtar(bir) === anahtar(iki));
}

interface Hazirlik {
  form: Tur;
  /** Uyarıda çıkan benzer kayıt. */
  hedef: Kayit;
  /** Form. Düzenlemede adayın formdaki hâlidir. */
  gelen: Kayit;
  /** Düzenlenen aday. Yeni kayıtta yoktur. */
  aday: AdayKaydi | null;
  engel: string | null;
  yeriOlmayanlar: YeriOlmayan[];
  /** İki kaydın alanları. `silinen` kaydın değeri önce gelir. */
  alanlar: (silinen: Kayit, kalan: Kayit) => Alan[];
}

/** Formdaki değerin ekranda yazan hâli. */
function formMetni(form: Tur, ad: string, deger: unknown, etiketler: unknown): string {
  const tanim = etkinOzelAlanlar(form).find((t) => t.anahtar === ad);
  if (tanim) return ozelDegerMetni(tanim, deger as string | number | boolean);
  return metin(nesne(etiketler)[String(deger)]) ?? String(deger);
}

/** Formun değerlerini hedef türün alanlarına çevirir. O türde yeri olmayan dolu alanlar ayrıca döner. */
function hedefinAlanlari(b: Baglam, form: Tur, tur: Tur, gelen: Alanlar): [Alanlar, YeriOlmayan[]] {
  if (form === tur) return [gelen, []];
  const sonuc: Alanlar = Object.fromEntries(
    ['ad', 'telefon', 'eposta', 'unvan', 'sahip_kodu'].map((ad) => [ad, gelen[ad]]),
  );
  if (tur === 'aday') {
    sonuc.kurum_adi = gorunenAd(b, kurumBul(metin(gelen.kurum_kodu)));
  } else {
    const kurum = sade(metin(gelen.kurum_adi));
    sonuc.kurum_kodu = secenekler(b).kurumlar.find((k) => kurum && sade(k.ad) === kurum)?.kod;
  }
  const yazilan = new Set(Object.keys(sonuc).filter((ad) => sonuc[ad]));
  if (sonuc.kurum_adi || sonuc.kurum_kodu) yazilan.add('kurum_adi').add('kurum_kodu');
  const kalanlar = Object.entries(formSemasi(form, secenekler(b))?.properties ?? {})
    .filter(([ad]) => !yazilan.has(ad) && gelen[ad] !== undefined)
    .sort(([, x], [, y]) => Number(x['x-sira']) - Number(y['x-sira']))
    .map(([ad, tanim]) => ({
      ad: String(tanim.title),
      deger: formMetni(form, ad, gelen[ad], tanim['x-etiketler']),
    }));
  return [sonuc, kalanlar];
}

/** Formu, kaydedilmemiş bir kayda çevirir. Depoya hiçbir şey yazmaz. */
function formdanKayit(b: Baglam, hedef: Kayit, form: Tur, gelen: Alanlar): Kayit {
  const ortak = {
    kod: FORM_KODU,
    ad: String(gelen.ad),
    sahip_kodu: b.ortakKodu ?? metin(gelen.sahip_kodu) ?? varsayilanSahip(b),
    ozel: form === hedef.tur ? ozelDegerleriOku(form, gelen) : {},
  };
  const iletisim = {
    telefon: metin(gelen.telefon),
    eposta: metin(gelen.eposta),
    unvan: metin(gelen.unvan),
  };
  switch (hedef.tur) {
    case 'aday':
      return {
        tur: 'aday',
        satir: {
          ...hedef.satir,
          ...ortak,
          ...iletisim,
          durum: 'yeni',
          gruplar: {},
          kurum_adi: metin(gelen.kurum_adi) ?? '',
          // Kişi formunda kaynak yoktur. Boş değer karşılaştırmaya girmez.
          kaynak: gelen.kaynak as AdayKaydi['kaynak'],
          ihtiyac: metin(gelen.ihtiyac),
          ...bolgeOku(gelen),
        },
      };
    case 'kisi':
      return {
        tur: 'kisi',
        satir: { ...ortak, ...iletisim, kurum_kodu: metin(gelen.kurum_kodu) },
      };
    case 'kurum':
      return {
        tur: 'kurum',
        satir: {
          ...ortak,
          ...bolgeOku(gelen),
          sektor: metin(gelen.sektor) ?? '',
          sehir: metin(gelen.sehir) ?? '',
        },
      };
  }
}

/** Kısa adın bütün kelimeleri uzun addaysa uzun ad önerilir. */
function uzunAd(silinen: Kayit, kalan: Kayit): string | null {
  const kelimeler = (k: Kayit) => new Set(k.satir.ad.split(/\s+/).map(sade).filter(Boolean));
  const [bir, iki] = [kelimeler(silinen), kelimeler(kalan)];
  const icinde = (kisa: Set<string>, uzun: Set<string>) =>
    kisa.size < uzun.size && [...kisa].every((kelime) => uzun.has(kelime));
  if (icinde(bir, iki)) return kalan.satir.kod;
  return icinde(iki, bir) ? silinen.satir.kod : null;
}

/** Kullanıcının az önce yazdığı değeri ve daha uzun adı önerir. Var olan öneri değişmez. */
function oner(
  liste: readonly Alan[],
  silinen: Kayit,
  kalan: Kayit,
  yazilan: { kod: string; alanlar: ReadonlySet<string> } | null,
): Alan[] {
  return liste.map((a) => {
    // Kullanıcı bölgeyi formda değiştirdiyse sildiği ilçe geri önerilmez.
    const bolgeDegisti = a.kod === 'sehir' && yazilan?.alanlar.has(a.kod);
    if (a.zorunlu_kod || (a.onerilen_kod && !bolgeDegisti) || a.yalniz_kalan) return a;
    if (yazilan?.alanlar.has(a.kod)) {
      const deger = a.degerler[silinen.satir.kod === yazilan.kod ? 0 : 1];
      return { ...a, onerilen_kod: deger || a.sorulur ? yazilan.kod : null };
    }
    if (a.kod !== 'ad' || kalan.tur === 'kurum') return a;
    return { ...a, onerilen_kod: uzunAd(silinen, kalan) };
  });
}

/** Düzenlenen aday ile benzer kaydı hazırlar. Aday değişmez. */
function duzenlemeyiHazirla(b: Baglam, hedef: Kayit, aday: AdayKaydi, alanlar: Alanlar): Hazirlik {
  const kopya = structuredClone(aday);
  const gelen: Kayit = { tur: 'aday', satir: kopya };
  const ortak = { form: 'aday' as const, hedef, gelen, aday, yeriOlmayanlar: [] };
  if (hedef.tur !== 'aday') return { ...ortak, engel: AYRI_TUR, alanlar: () => [] };
  const { degisenler, degisenOzel } = formuAdayaYaz(kopya, alanlar);
  // Kullanıcının formda sildiği ilçe ya da iş merkezi benzer kayıttan geri gelmez. Ekran sorar.
  const [eski, yeni, benzer] = [aday, kopya, hedef.satir].map(bolgeOku);
  const silinenDoner = (['sehir', 'ilce', 'is_merkezi'] as const).some(
    (ad) => eski?.[ad] && !yeni?.[ad] && sadeMetin(benzer?.[ad] ?? '') === sadeMetin(eski[ad]),
  );
  const yazilan = {
    kod: aday.kod,
    alanlar: new Set([
      ...degisenler.map((ad) => ALAN_KODLARI[ad] ?? ad),
      ...degisenOzel.map((ad) => `ozel-${ad}`),
    ]),
  };
  return {
    ...ortak,
    engel: adayDuzenlemesi(b, aday).cumle ?? donusumEngeli([hedef, gelen]),
    alanlar: (silinen, kalan) => {
      const liste = kayitAlanlari(b, silinen, kalan).map((a) =>
        a.kod === 'sehir' && silinenDoner ? { ...a, birlesen: null, sorulur: true } : a,
      );
      return oner(liste, silinen, kalan, yazilan);
    },
  };
}

/** Formu ve kaydı okur, yetkiyi ve engelleri denetler. Hata varsa yanıtı döner. */
function hazirla(b: Baglam, govde: Alanlar | null): Hazirlik | OrnekYanit {
  const { form, kayit_turu: tur, kayit_kodu: kod, aday_kodu: adayKodu } = govde ?? {};
  if (!turMu(form) || !turMu(tur) || !HEDEFLER[form].includes(tur) || typeof kod !== 'string') {
    return GECERSIZ();
  }
  const duzenleme = adayKodu !== undefined;
  if (duzenleme && (form !== 'aday' || adayKodu === kod)) return GECERSIZ();
  // Görülemeyen kayıt yok sayılır. Form bundan sonra okunur.
  const hedef = kayitlar(b, tur).find((k) => k.satir.kod === kod);
  const duzenlenen = kayitlar(b, 'aday').find((k) => k.satir.kod === adayKodu);
  if (!hedef || (duzenleme && !duzenlenen)) return HATALAR.kayitYok();
  const okunan = formuDogrula(b, duzenleme ? 'aday-duzenle' : form, govde?.alanlar);
  if (!okunan.gecerli) return hata(400, 'alan-gecersiz', okunan.mesaj);
  if (duzenlenen?.tur === 'aday') {
    if (govde?.aday_surumu !== duzenlenen.satir.surum) return SURUM_ESKI();
    return duzenlemeyiHazirla(b, hedef, duzenlenen.satir, okunan.alanlar);
  }
  const [alanlar, yeriOlmayanlar] = hedefinAlanlari(b, form, tur, okunan.alanlar);
  const formda = (a: Alan) => FORM_ALANLARI[tur].includes(a.kod) || a.kod.startsWith('ozel-');
  return {
    form,
    hedef,
    gelen: formdanKayit(b, hedef, form, alanlar),
    aday: null,
    engel: hedef.tur === 'aday' ? adayDuzenlemesi(b, hedef.satir).cumle : null,
    yeriOlmayanlar,
    alanlar: (silinen, kalan) =>
      oner(kayitAlanlari(b, silinen, kalan).filter(formda), silinen, kalan, null),
  };
}

/** İki tarafta da dolu ve farklı olan alanlar. Kullanıcının seçemediği alan bu listede yoktur. */
const cakisanlar = (liste: readonly Alan[]) =>
  liste.flatMap(({ kod, degerler: [bir, iki], yalniz_kalan, zorunlu_kod, birlesen, sorulur }) =>
    sorulur || (bir && iki && !birlesen && !yalniz_kalan && !zorunlu_kod && !ayni(kod, bir, iki))
      ? [kod]
      : [],
  );

function karsilastirma(h: Hazirlik): Sema<'CrmBenzerKarsilastirma'> {
  const iki = [h.hedef, h.gelen] as const;
  const { kod } = h.hedef.satir;
  const donusen = iki.filter(donustu);
  const tekDonusen = donusen.length === 1 ? (donusen[0]?.satir.kod ?? null) : null;
  const kalmasiGereken = h.aday ? tekDonusen : kod;
  const enEski = iki.map((k) => k.satir.kod).sort(kodSirasi)[0] ?? kod;
  const liste = h.alanlar(h.hedef, h.gelen);
  return {
    kayit_turu: h.hedef.tur,
    engel: h.engel,
    kalmasi_gereken: kalmasiGereken,
    onerilen_kalan: h.engel === AYRI_TUR ? kod : (kalmasiGereken ?? enEski),
    kayitlar: [
      kayitYaniti(h.hedef),
      h.aday
        ? kayitYaniti(h.gelen)
        : {
            kayit_kodu: FORM_KODU,
            ad: h.gelen.satir.ad,
            kayit_tarihi: null,
            surum: '',
            baglilar: [],
            durum_isleri: [],
          },
    ],
    alanlar: liste.map(alanYaniti),
    cakisanlar: cakisanlar(liste),
    yeri_olmayanlar: h.yeriOlmayanlar,
  };
}

/** Değeri silinen taraftan gelecek alanlar. Çakışan alanın seçimi eksikse hiçbir şey yazılmaz. */
function secimiCoz(liste: readonly Alan[], secimler: unknown, silinen: string, kalan: string) {
  const gelenler = silinendenGelenler(liste, secimler, silinen, kalan);
  if (gelenler instanceof HttpResponse) return gelenler;
  return cakisanlar(liste).every((kod) => nesne(secimler)[kod] !== undefined)
    ? gelenler
    : hata(409, 'secim-eksik', 'İki kayıtta farklı bilgiler var. Hangisinin kalacağını seçin.');
}

/** Hedef kayıtta yeri olmayan bilgi kaybolmaz, nota yazılır. */
function notaYaz(b: Baglam, h: Hazirlik) {
  if (h.yeriOlmayanlar.length === 0) return;
  const { notlar } = crmDeposu();
  notlar.push({
    kod: sonrakiKod(
      'NOT',
      notlar.map((n) => n.kod),
    ),
    kayit_turu: h.hedef.tur,
    kayit_kodu: h.hedef.satir.kod,
    metin: [
      `Yeni ${h.form === 'aday' ? 'aday' : 'kişi'} formuna yazılan bilgiler:`,
      ...h.yeriOlmayanlar.map((y) => `${y.ad}: ${y.deger}`),
    ].join('\n'),
    yazan_kodu: b.ortakKodu ?? h.hedef.satir.sahip_kodu,
    ...yazanBilgisi(b),
    tarih: meta.bugun,
    saat: yeniNotSaati(),
  });
}

/** Yeni kayıt formunu var olan kayda işler. */
function yeniKaydiIsle(b: Baglam, h: Hazirlik, secimler: unknown): OrnekYanit {
  const { hedef, gelen } = h;
  const { kod, sahip_kodu: eskiSahip } = hedef.satir;
  const liste = h.alanlar(gelen, hedef);
  const gelenler = secimiCoz(liste, secimler, FORM_KODU, kod);
  if (gelenler instanceof HttpResponse) return gelenler;
  // Aynı bilginin başka yazılışı kayıttaki değeri değiştirmez.
  const yazilan = liste.filter((a) => {
    const [yeni, eski] = a.degerler;
    if (birlesenYazilir(a, secimler)) return a.birlesen !== eski;
    return Boolean(gelenler.has(a.kod) && yeni && !(eski && ayni(a.kod, eski, yeni)));
  });
  degerleriYaz(yazilan, gelenler, secimler);
  hedef.satir.surum = sonrakiSurum(surumu(hedef));
  const { ad, sahip_kodu: sahip } = hedef.satir;
  const bilgiler = yazilan.map((a) => a.ad).join(', ');
  denetimYaz(
    b,
    'birlestirme',
    `yeni kayıt açmadan formu “${ad}” adlı ${TUR_BELIRTME[hedef.tur]} işledi. ${
      bilgiler ? `Yazılan bilgiler: ${bilgiler}.` : 'Kayıttaki bilgiler değişmedi.'
    }`,
    { kod, ad },
    birlesenFarklari(yazilan, gelenler, secimler),
  );
  if (sahip !== eskiSahip) {
    bildirimEkle(b, sahip, {
      tur: 'atama',
      cumle: `${b.oturum.kullanici.ad} “${ad}” adlı kaydı size atadı.`,
      kayit_turu: hedef.tur,
      kayit_kodu: kod,
    });
  }
  notaYaz(b, h);
  return yanit({ kayit_turu: hedef.tur, kayit_kodu: kod } satisfies Sema<'CrmBirlestirmeSonucu'>);
}

/** Önce formu adaya yazar, sonra iki adayı birleştirir. */
function duzenlemeyiBirlestir(b: Baglam, h: Hazirlik, aday: AdayKaydi, govde: Alanlar): OrnekYanit {
  const { hedef, gelen } = h;
  const kalan = govde.kalan_kodu ?? [hedef.satir.kod, aday.kod].sort(kodSirasi)[0];
  if (kalan !== hedef.satir.kod && kalan !== aday.kod) return GECERSIZ();
  const adayKalir = kalan === aday.kod;
  const silinen = adayKalir ? hedef.satir.kod : aday.kod;
  // Seçim yazmadan önce çözülür. Böylece formda yazılan değerin önerisi de geçerli olur.
  const liste = adayKalir ? h.alanlar(hedef, gelen) : h.alanlar(gelen, hedef);
  const gelenler = secimiCoz(liste, govde.secimler, silinen, kalan);
  if (gelenler instanceof HttpResponse) return gelenler;
  const duzenlemeHatasi = adayDuzenle(b, aday, {
    alanlar: govde.alanlar,
    surum: govde.aday_surumu,
    mukerrer_onayi: true,
  });
  if (duzenlemeHatasi) return duzenlemeHatasi;
  const guncel: Kayit = { tur: 'aday', satir: aday };
  const secim = Object.fromEntries(
    liste
      // Birleşen değerin kaydı yoktur. Birleştirme onu yeniden hesaplar.
      .filter((a) => !birlesenYazilir(a, govde.secimler))
      .map((a) => [a.kod, gelenler.has(a.kod) ? silinen : kalan]),
  );
  return adayKalir
    ? ikisiniBirlestir(b, hedef, guncel, secim)
    : ikisiniBirlestir(b, guncel, hedef, secim);
}

export const crmBenzerBirlestirmeIsleyicileri: HttpHandler[] = [
  http.post(`${API}/crm/benzer/karsilastir`, async ({ request }) => {
    const b = birlestirenBaglami();
    if (b instanceof HttpResponse) return b;
    const h = hazirla(b, await govdeOku(request));
    return h instanceof HttpResponse ? h : yanit(karsilastirma(h));
  }),

  http.post(`${API}/crm/benzer/birlestir`, async ({ request }) => {
    const b = birlestirenBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const h = hazirla(b, govde);
    if (h instanceof HttpResponse) return h;
    if (h.engel) return hata(409, 'birlesmez', h.engel);
    const surum = metin(govde?.kayit_surumu);
    if (!surum) return hata(400, 'surum-eksik', 'Kaydın sürümünü gönderin. Sayfayı yenileyin.');
    if (surum !== surumu(h.hedef)) return SURUM_ESKI();
    return h.aday
      ? duzenlemeyiBirlestir(b, h, h.aday, nesne(govde))
      : yeniKaydiIsle(b, h, govde?.secimler);
  }),
];
