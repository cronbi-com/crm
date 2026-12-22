import { http, HttpResponse, type HttpHandler } from 'msw';
import { AY_DESENI, ayMetni, haftaGunluTarih, kurus, tutarMetni } from './bicim';
import { ekToplam, etkinOrtakKodu, ortakAyiOzeti, projeEkToplami } from './hakedis';
import { gorunenTalepler, vergiDokumu } from './odemeler';
import type { Sema } from './tipler';
import {
  aylikOzetler,
  hakedisHaritasi,
  hakedisSatiri,
  karlilik,
  meta,
  ortakAyi,
  ortakHaritasi,
  projesi,
  turler,
} from './veri';
import { ayKapanisiBul } from './yonetim';
import { kademeTablolari, yururluktekiKural } from './kurallar';
import { kayitAciklamasi, kayitNesnesiMi } from './aciklamaKayitlari';
import { yonetimAciklamasi, yonetimNesnesiMi } from './aciklamaYonetim';
import {
  API,
  baglamAl,
  gorebilir,
  HATALAR,
  personelBaglami,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

/**
 * "Bu neden böyle?" ucunun örnek işleyicisi.
 *
 * Örnek API sunucu gibi davranır. Cümleleri ve izi örnek veri dosyalarından kurar.
 * Burada yeni tutar uydurulmaz. Her tutar dosyadaki bir alandan ya da var olan
 * örnek sunucu işlevinden gelir. Açıklamayı kural üretir, yapay zekâ üretmez.
 */

type Aciklama = Sema<'Aciklama'>;
type Adim = Sema<'AciklamaAdimi'>;
type Kaynak = Sema<'AciklamaKaynagi'>;
type HamAdim = Omit<Adim, 'sira' | 'kural_surumu' | 'girdi' | 'sonuc'> &
  Partial<Pick<Adim, 'kural_surumu' | 'girdi' | 'sonuc'>>;

function iz(adimlar: HamAdim[]): Adim[] {
  return adimlar.map((a, i) => ({
    sira: i + 1,
    blok: a.blok,
    kural_surumu: a.kural_surumu ?? null,
    girdi: a.girdi ?? {},
    sonuc: a.sonuc ?? {},
    aciklama: a.aciklama,
  }));
}

function cevap(
  nesne: Sema<'AciklamaNesnesi'>,
  kimlik: string,
  adimlar: HamAdim[],
  kaynaklar: Kaynak[],
  ozet?: string,
): Aciklama {
  const izler = iz(adimlar);
  return {
    nesne,
    kimlik,
    ozet_cumlesi: ozet ?? izler.at(-1)?.aciklama ?? '',
    iz: izler,
    kaynaklar,
    veri_zamani: meta.bugun,
    uretim: 'kural',
  };
}

/** Eksi tutar sözle anlatılır. Ekranda eksi işareti olmaz. */
function geriAlmaCumlesi(ek: number): string {
  return ek < 0
    ? `Geri alınan ödemeler toplamdan ${tutarMetni(-ek)} düşürdü.`
    : `Düzeltmeler toplama ${tutarMetni(ek)} ekledi.`;
}

function yuzdeMetni(oran: number): string {
  return `%${Math.round(oran * 100)}`;
}

/** Ortağın türüne göre kural seti kaynağı. Adresi yalnız yönetim ekibi açabilir. */
function kuralKaynagi(b: Baglam, turKodu: string | undefined): Kaynak {
  const surum = meta.kural_surumu;
  const tur = turler.find((t) => t.kod === turKodu);
  return {
    tur: 'kural-seti',
    kimlik: `${turKodu ?? 'genel'}-${surum}`,
    surum,
    baslik: tur ? `${tur.ad} kural seti, ${surum}. sürüm` : `Kural seti, ${surum}. sürüm`,
    adres: b.personel && turKodu ? `/yonetim/turler/${turKodu}/kurallar/${surum}` : null,
  };
}

function ayKaynagi(ay: string, ortak: string | null, personel: boolean): Kaynak {
  const ek = personel && ortak ? `?ortak=${encodeURIComponent(ortak)}` : '';
  return {
    tur: 'hakedis-ayi',
    kimlik: ortak ? `${ortak}-${ay}` : ay,
    surum: null,
    baslik: `${ayMetni(ay)} hakedişi`,
    adres: `/hakedis/${ay}${ek}`,
  };
}

function kapanisKaynagi(b: Baglam, ay: string): Kaynak {
  return {
    tur: 'ay-kapanisi',
    kimlik: `${b.proje}-${ay}`,
    surum: null,
    baslik: `${ayMetni(ay)} ay kapanışı`,
    adres: b.personel ? `/yonetim/ay-kapanisi/${ay}` : null,
  };
}

const KAPANIS_DURUM_SOZU: Record<Sema<'AyKapanisiDurumu'>, string> = {
  acik: 'Açık',
  on_kapanis: 'Ön kapanış',
  onayli: 'Onaylı',
  odeme_talebi_acildi: 'Ödeme talebi açıldı',
};

// ---------------------------------------------------------------------------
// Hakediş satırı
// ---------------------------------------------------------------------------

function hakedisSatiriAciklamasi(b: Baglam, kimlik: string): Aciklama | null {
  const kayit = hakedisHaritasi.get(kimlik);
  const kod = etkinOrtakKodu(b);
  const izinli = kayit && (kod ? kayit.ortak_kodu === kod : gorebilir(b, kayit.ortak_kodu));
  if (!kayit || !izinli) return null;
  const satir = hakedisSatiri(kayit);
  const turKodu = ortakHaritasi.get(kayit.ortak_kodu)?.tur;
  return cevap(
    'hakedis-satiri',
    kimlik,
    satir.iz.map((a) => ({
      blok: a.blok,
      kural_surumu: a.kural_surumu,
      girdi: a.girdi,
      sonuc: a.sonuc,
      aciklama: a.aciklama,
    })),
    [
      {
        tur: 'musteri-odemesi',
        kimlik: satir.odeme_kimligi,
        surum: null,
        baslik: `${satir.musteri_adi} ödemesi, ${haftaGunluTarih(satir.tarih)}`,
        adres: null,
      },
      kuralKaynagi(b, turKodu),
      ayKaynagi(satir.ay, b.personel ? satir.ortak_kodu : null, b.personel),
    ],
  );
}

// ---------------------------------------------------------------------------
// Hakediş ayı
// ---------------------------------------------------------------------------

function ortakAyAdimlari(ortakKodu: string, ay: string, siz: boolean): HamAdim[] {
  const o = ortakAyiOzeti(ortakKodu, ay);
  const ad = ortakHaritasi.get(ortakKodu)?.ad ?? ortakKodu;
  const ayAdi = ayMetni(ay);
  const odeme = haftaGunluTarih(o.odeme_tarihi);
  if (o.odeme_bicimi === 'bordro') {
    return [
      {
        blok: 'maas-prim',
        kural_surumu: meta.kural_surumu,
        sonuc: { maas: o.maas, prim: o.toplam_hakedis },
        aciklama: siz
          ? `${ayAdi} ayında maaşınız ${tutarMetni(o.maas ?? 0)} oldu.`
          : `${ad} ${ayAdi} ayında ${tutarMetni(o.maas ?? 0)} maaş aldı.`,
      },
      {
        blok: 'sonuc',
        sonuc: { prim: o.toplam_hakedis },
        aciklama: siz
          ? `Kotanıza göre ${tutarMetni(o.toplam_hakedis)} prim kazandınız. Prim ${odeme} günü ödenir.`
          : `${ad} kotasına göre ${tutarMetni(o.toplam_hakedis)} prim kazandı. Prim ${odeme} günü ödenir.`,
      },
    ];
  }
  if (o.odeme_bicimi === 'ucretsiz_kullanim') {
    const adet = o.ucretsiz_ay ?? 0;
    return [
      {
        blok: 'ucretsiz-kullanim',
        kural_surumu: meta.kural_surumu,
        sonuc: { ucretsiz_ay: adet },
        aciklama: siz
          ? `${ayAdi} ayında ${adet} ay ücretsiz kullanım kazandınız. Ödül nakit değildir.`
          : `${ad} ${ayAdi} ayında ${adet} ay ücretsiz kullanım kazandı. Ödül nakit değildir.`,
      },
    ];
  }
  const adimlar: HamAdim[] = [];
  if (o.tahsilat !== null) {
    adimlar.push({
      blok: 'olay',
      sonuc: { tahsilat: o.tahsilat },
      aciklama: siz
        ? `${ayAdi} ayında toplam ${tutarMetni(o.tahsilat)} tahsilat yaptınız.`
        : `${ad} ${ayAdi} ayında toplam ${tutarMetni(o.tahsilat)} tahsilat yaptı.`,
    });
  }
  if (o.kota_seviyesi !== null && o.oran !== null) {
    // Sunucu ilk seviyeyi 0 olarak tutar. Okur ilk seviyeyi "1. seviye" diye bilir.
    adimlar.push({
      blok: 'kota',
      kural_surumu: meta.kural_surumu,
      girdi: { tahsilat: o.tahsilat },
      sonuc: { seviye: o.kota_seviyesi, oran: o.oran },
      aciklama: siz
        ? `Bu tahsilatla ${o.kota_seviyesi + 1}. seviyedesiniz. Oranınız ${yuzdeMetni(o.oran)} oldu.`
        : `Bu tahsilatla ${ad} ${o.kota_seviyesi + 1}. seviyede. Oranı ${yuzdeMetni(o.oran)} oldu.`,
    });
  }
  adimlar.push({
    blok: 'satirlar',
    sonuc: { satir_sayisi: o.satir_sayisi },
    aciklama: `Bu ayda ${o.satir_sayisi} hakediş satırı var. Her satırın kendi hesabı vardır.`,
  });
  const ek = ekToplam(ortakKodu, ay);
  if (ek !== 0) {
    adimlar.push({
      blok: 'geri-alma',
      sonuc: { tutar: ek },
      aciklama: geriAlmaCumlesi(ek),
    });
  }
  adimlar.push({
    blok: 'sonuc',
    sonuc: { toplam_hakedis: o.toplam_hakedis },
    aciklama: siz
      ? `Satırların toplamı ${tutarMetni(o.toplam_hakedis)} eder. Bu tutar ${odeme} günü ödenir.`
      : `${ad} için satırların toplamı ${tutarMetni(o.toplam_hakedis)} eder. Ödeme ${odeme} günü yapılır.`,
  });
  return adimlar;
}

/** Ortağın ayını tek cümleyle söyler. Tutar ortak ay özetinden gelir. */
function ortakAyCumlesi(ortakKodu: string, ay: string, siz: boolean): string {
  const o = ortakAyiOzeti(ortakKodu, ay);
  const ad = ortakHaritasi.get(ortakKodu)?.ad ?? ortakKodu;
  const ayAdi = ayMetni(ay);
  if (o.odeme_bicimi === 'ucretsiz_kullanim') {
    const adet = o.ucretsiz_ay ?? 0;
    return siz
      ? `${ayAdi} ayında ${adet} ay ücretsiz kullanım kazandınız.`
      : `${ad} ${ayAdi} ayında ${adet} ay ücretsiz kullanım kazandı.`;
  }
  const tur = o.odeme_bicimi === 'bordro' ? 'prim' : 'hakediş';
  return siz
    ? `${ayAdi} ayında ${tutarMetni(o.toplam_hakedis)} ${tur} kazandınız.`
    : `${ad} ${ayAdi} ayında ${tutarMetni(o.toplam_hakedis)} ${tur} kazandı.`;
}

function projeAyAdimlari(b: Baglam, ay: string): HamAdim[] | null {
  const k = aylikOzetler.projeler.find((p) => p.proje === b.proje && p.ay === ay);
  if (!k) return null;
  const ek = projeEkToplami(b.proje, ay);
  const toplam = kurus(k.ortaklara_odenecek + ek);
  const ayAdi = ayMetni(ay);
  const adimlar: HamAdim[] = [
    {
      blok: 'olay',
      sonuc: { tahsilat: k.tahsilat },
      aciklama: `${ayAdi} ayında müşteriler toplam ${tutarMetni(k.tahsilat)} ödedi.`,
    },
    {
      blok: 'nakit',
      kural_surumu: meta.kural_surumu,
      sonuc: { nakit_hakedis: k.nakit_hakedis },
      aciklama: `Ortaklar bu ödemelerden ${tutarMetni(k.nakit_hakedis)} nakit hakediş kazandı.`,
    },
    {
      blok: 'maas-prim',
      kural_surumu: meta.kural_surumu,
      sonuc: { kadrolu_prim: k.kadrolu_prim },
      aciklama: `Kadrolu uzmanlar ${tutarMetni(k.kadrolu_prim)} prim kazandı. Maaşlar bu toplama girmez.`,
    },
  ];
  if (ek !== 0) {
    adimlar.push({
      blok: 'geri-alma',
      sonuc: { tutar: ek },
      aciklama: geriAlmaCumlesi(ek),
    });
  }
  adimlar.push({
    blok: 'sonuc',
    sonuc: { toplam: toplam },
    aciklama: `Bu ay ortaklara toplam ${tutarMetni(toplam)} ödenecek.`,
  });
  return adimlar;
}

function hakedisAyiAciklamasi(b: Baglam, ay: string, ortakSuzgeci: string | null): Aciklama | null {
  if (!AY_DESENI.test(ay)) return null;
  const kendi = etkinOrtakKodu(b);
  if (kendi) {
    return cevap(
      'hakedis-ayi',
      ay,
      ortakAyAdimlari(kendi, ay, true),
      [kuralKaynagi(b, ortakHaritasi.get(kendi)?.tur), ayKaynagi(ay, null, false)],
      ortakAyCumlesi(kendi, ay, true),
    );
  }
  if (ortakSuzgeci && ortakHaritasi.has(ortakSuzgeci) && projesi(ortakSuzgeci) === b.proje) {
    return cevap(
      'hakedis-ayi',
      ay,
      ortakAyAdimlari(ortakSuzgeci, ay, false),
      [
        kuralKaynagi(b, ortakHaritasi.get(ortakSuzgeci)?.tur),
        ayKaynagi(ay, ortakSuzgeci, true),
        kapanisKaynagi(b, ay),
      ],
      ortakAyCumlesi(ortakSuzgeci, ay, false),
    );
  }
  const adimlar = projeAyAdimlari(b, ay);
  if (!adimlar) return null;
  return cevap('hakedis-ayi', ay, adimlar, [
    kuralKaynagi(b, undefined),
    ayKaynagi(ay, null, true),
    kapanisKaynagi(b, ay),
  ]);
}

// ---------------------------------------------------------------------------
// Ödeme talebi
// ---------------------------------------------------------------------------

function odemeAciklamasi(b: Baglam, nesne: 'odeme' | 'odeme-talebi', no: string): Aciklama | null {
  const talep = gorunenTalepler(b).find((t) => t.no === no);
  if (!talep) return null;
  const siz = !b.personel;
  const ad = talep.ortak_adi;
  const ayAdi = ayMetni(talep.ay);
  const tarih = haftaGunluTarih(talep.odeme_tarihi);
  const adimlar: HamAdim[] = [
    {
      blok: 'olay',
      sonuc: { tutar: talep.tutar },
      aciklama: siz
        ? `${ayAdi} ayında ${tutarMetni(talep.tutar)} hakediş kazandınız.`
        : `${ad} ${ayAdi} ayında ${tutarMetni(talep.tutar)} hakediş kazandı.`,
    },
  ];
  const kapanis = ayKapanisiBul(projesi(talep.ortak_kodu), talep.ay);
  if (kapanis) {
    adimlar.push({
      blok: 'ay-kapanisi',
      sonuc: { durum: kapanis.durum },
      aciklama: `${ayAdi} ay kapanışı “${KAPANIS_DURUM_SOZU[kapanis.durum]}” durumunda.`,
    });
  }
  if (talep.belge_durumu === 'bekleniyor') {
    adimlar.push({
      blok: 'belge',
      sonuc: { belge_durumu: talep.belge_durumu },
      aciklama: siz
        ? 'Faturanız henüz gelmedi. Fatura gelmeden ödeme onaylanmaz.'
        : `${ad} henüz faturasını yüklemedi. Fatura gelmeden ödeme onaylanmaz.`,
    });
  } else if (talep.belge_durumu === 'geldi') {
    adimlar.push({
      blok: 'belge',
      sonuc: { belge_durumu: talep.belge_durumu },
      aciklama: siz ? 'Faturanız geldi.' : `${ad} faturasını yükledi.`,
    });
  }
  const dokum = vergiDokumu(talep);
  if (dokum) {
    if (dokum.kdv !== null && dokum.kdv_orani !== null) {
      adimlar.push({
        blok: 'vergi',
        girdi: { kdv_haric: dokum.kdv_haric, kdv_orani: dokum.kdv_orani },
        sonuc: { kdv: dokum.kdv },
        aciklama: `Faturaya ${yuzdeMetni(dokum.kdv_orani)} KDV eklenir. KDV ${tutarMetni(dokum.kdv)} olur.`,
      });
    }
    if (dokum.stopaj !== null && dokum.stopaj_orani !== null && dokum.stopaj > 0) {
      adimlar.push({
        blok: 'vergi',
        girdi: { stopaj_orani: dokum.stopaj_orani },
        sonuc: { stopaj: dokum.stopaj },
        aciklama: `${yuzdeMetni(dokum.stopaj_orani)} stopaj kesilir. Stopaj ${tutarMetni(dokum.stopaj)} olur.`,
      });
    } else if (dokum.stopaj === null) {
      adimlar.push({
        blok: 'vergi',
        aciklama: 'Stopaj oranını muhasebe ekibi henüz belirlemedi.',
      });
    }
    if (dokum.odenecek !== null) {
      adimlar.push({
        blok: 'vergi',
        sonuc: { odenecek: dokum.odenecek },
        aciklama: siz
          ? `Hesabınıza ${tutarMetni(dokum.odenecek)} yatar.`
          : `${ad} hesabına ${tutarMetni(dokum.odenecek)} yatar.`,
      });
    }
  }
  const durumCumlesi =
    talep.durum === 'odendi'
      ? `Ödeme ${tarih} günü yapıldı.`
      : talep.durum === 'onaylandi'
        ? `Muhasebe ekibi ödemeyi onayladı. Ödeme ${tarih} günü yapılır.`
        : talep.belge_durumu === 'bekleniyor'
          ? `Ödeme fatura gelince onaya gider. Ödeme günü ${tarih} olarak planlandı.`
          : `Ödeme muhasebe ekibinin onayını bekliyor. Ödeme günü ${tarih} olarak planlandı.`;
  adimlar.push({ blok: 'sonuc', sonuc: { durum: talep.durum }, aciklama: durumCumlesi });
  const kaynaklar: Kaynak[] = [
    {
      tur: 'odeme-talebi',
      kimlik: talep.no,
      surum: null,
      baslik: `${talep.no} numaralı ödeme talebi`,
      adres: b.personel ? '/yonetim/odemeler' : '/odemeler',
    },
    ayKaynagi(talep.ay, b.personel ? talep.ortak_kodu : null, b.personel),
  ];
  if (dokum) {
    kaynaklar.push({
      tur: 'vergi-profili',
      kimlik: ortakHaritasi.get(talep.ortak_kodu)?.vergi_profili_kodu ?? 'fatura',
      surum: null,
      baslik: 'Vergi profili',
      adres: b.personel ? '/yonetim/vergi' : '/profil',
    });
  }
  if (kapanis) kaynaklar.push(kapanisKaynagi(b, talep.ay));
  return cevap(nesne, no, adimlar, kaynaklar);
}

// ---------------------------------------------------------------------------
// Kârlılık satırı
// ---------------------------------------------------------------------------

function karlilikAciklamasi(b: Baglam, tur: string): Aciklama | null {
  const satirlar = karlilik.filter((k) => k.proje === b.proje);
  const toplamMi = tur === 'toplam';
  const satir = toplamMi
    ? {
        tur_adi: 'Bütün türler',
        musteri_sayisi: satirlar.reduce((t, s) => t + s.musteri_sayisi, 0),
        ciro: kurus(satirlar.reduce((t, s) => t + s.ciro, 0)),
        ortak_maliyeti: kurus(satirlar.reduce((t, s) => t + s.ortak_maliyeti, 0)),
        sirkete_kalan: kurus(satirlar.reduce((t, s) => t + s.sirkete_kalan, 0)),
      }
    : satirlar.find((s) => s.tur === tur);
  if (!satir) return null;
  const kim = toplamMi ? 'Bütün ortaklar' : `“${satir.tur_adi}” türündeki ortaklar`;
  return cevap(
    'karlilik-satiri',
    tur,
    [
      {
        blok: 'musteri',
        sonuc: { musteri_sayisi: satir.musteri_sayisi },
        aciklama: `${kim} ${satir.musteri_sayisi} müşteri getirdi.`,
      },
      {
        blok: 'ciro',
        sonuc: { ciro: satir.ciro },
        aciklama: `Bu müşteriler toplam ${tutarMetni(satir.ciro)} ödedi.`,
      },
      {
        blok: 'maliyet',
        sonuc: { ortak_maliyeti: satir.ortak_maliyeti },
        aciklama: `Bu ortaklara toplam ${tutarMetni(satir.ortak_maliyeti)} ödendi. Hakediş, maaş, prim ve ücretsiz kullanım bu tutara girer.`,
      },
      {
        blok: 'sonuc',
        sonuc: { sirkete_kalan: satir.sirkete_kalan },
        aciklama: `Ödenen tutar ciroden çıkınca şirkete ${tutarMetni(satir.sirkete_kalan)} kaldı.`,
      },
    ],
    [
      {
        tur: 'karlilik',
        kimlik: `${b.proje}-${tur}`,
        surum: null,
        baslik: 'Kârlılık raporu',
        adres: '/yonetim/karlilik',
      },
      ...(toplamMi ? [] : [kuralKaynagi(b, tur)]),
    ],
  );
}

// ---------------------------------------------------------------------------
// Ay kapanışı
// ---------------------------------------------------------------------------

function kapanisAciklamasi(b: Baglam, ay: string): Aciklama | null {
  if (!AY_DESENI.test(ay)) return null;
  const kapanis = ayKapanisiBul(b.proje, ay);
  if (!kapanis) return null;
  const k = aylikOzetler.projeler.find((p) => p.proje === b.proje && p.ay === ay);
  const ayAdi = ayMetni(ay);
  const adimlar: HamAdim[] = [];
  if (k) {
    adimlar.push(
      {
        blok: 'nakit',
        kural_surumu: meta.kural_surumu,
        sonuc: { nakit_hakedis: k.nakit_hakedis },
        aciklama: `${ayAdi} ayında ortaklar ${tutarMetni(k.nakit_hakedis)} nakit hakediş kazandı.`,
      },
      {
        blok: 'maas-prim',
        kural_surumu: meta.kural_surumu,
        sonuc: { kadrolu_prim: k.kadrolu_prim },
        aciklama: `Kadrolu uzmanlar ${tutarMetni(k.kadrolu_prim)} prim kazandı. Maaşlar bu toplama girmez.`,
      },
    );
  }
  if (kapanis.duzeltme_toplami !== 0) {
    adimlar.push({
      blok: 'duzeltme',
      sonuc: { duzeltme_toplami: kapanis.duzeltme_toplami },
      aciklama:
        kapanis.duzeltme_toplami < 0
          ? `Ön kapanıştaki düzeltmeler toplamdan ${tutarMetni(-kapanis.duzeltme_toplami)} düşürdü.`
          : `Ön kapanıştaki düzeltmeler toplama ${tutarMetni(kapanis.duzeltme_toplami)} ekledi.`,
    });
  }
  const durum = `Kapanış şu an “${KAPANIS_DURUM_SOZU[kapanis.durum]}” durumunda.`;
  adimlar.push({ blok: 'durum', sonuc: { durum: kapanis.durum }, aciklama: durum });
  for (const engel of kapanis.engeller) {
    adimlar.push({ blok: 'engel', aciklama: engel });
  }
  // Sonuç her zaman son adımdır. Ekran son adımı "Sonuç" diye gösterir.
  adimlar.push({
    blok: 'sonuc',
    sonuc: { toplam_hakedis: kapanis.toplam_hakedis, ortak_sayisi: kapanis.ortak_sayisi },
    aciklama: `Bu ay ${kapanis.ortak_sayisi} ortağa toplam ${tutarMetni(kapanis.toplam_hakedis)} ödenecek.`,
  });
  const ozet =
    kapanis.engeller[0] ??
    `Bu ay ${kapanis.ortak_sayisi} ortağa toplam ${tutarMetni(kapanis.toplam_hakedis)} ödenecek.`;
  return cevap(
    'ay-kapanisi',
    ay,
    adimlar,
    [kapanisKaynagi(b, ay), ayKaynagi(ay, null, true), kuralKaynagi(b, undefined)],
    ozet,
  );
}

// ---------------------------------------------------------------------------
// Seviye
// ---------------------------------------------------------------------------

/**
 * Ortağın bir aydaki seviyesi: tahsilat, eşik ve oran.
 * Tahsilat, seviye ve oran ortağın ay kaydından gelir. Eşikler yürürlükteki kuralın kota bloğundan gelir.
 * Kimlik ay kodudur. Yönetim ekibi kimliği `ORTAK-AY` biçiminde verir.
 * Ortak da kendi kodunu kimliğe yazabilir. Başka ortağın seviyesi ortağa açılmaz.
 */
function seviyeAciklamasi(b: Baglam, kimlik: string): Aciklama | null {
  const eslesme = /^(.+)-([0-9]{4}-[0-9]{2})$/.exec(kimlik);
  const ay = eslesme?.[2] ?? kimlik;
  const ortakKodu = eslesme?.[1] ?? etkinOrtakKodu(b);
  if (!AY_DESENI.test(ay) || !ortakKodu || !gorebilir(b, ortakKodu)) return null;
  const kayit = ortakAyi(ortakKodu, ay);
  const ortak = ortakHaritasi.get(ortakKodu);
  if (!kayit || !ortak || kayit.kota_seviyesi === null || kayit.oran === null) return null;
  const kural = yururluktekiKural(projesi(ortakKodu), ortak.tur);
  const tablo = kademeTablolari(kural?.bloklar ?? [], kayit.katki ? [kayit.katki] : undefined)[0];
  const seviye = kayit.kota_seviyesi;
  const esik = tablo?.satirlar[seviye]?.esik ?? null;
  const sonraki = tablo?.satirlar[seviye + 1] ?? null;
  const siz = !b.personel;
  const ad = ortak.ad;
  const ayAdi = ayMetni(ay);
  // Sunucu ilk seviyeyi 0 olarak tutar. Okur ilk seviyeyi "1. seviye" diye bilir.
  const sira = seviye + 1;
  const adimlar: HamAdim[] = [
    {
      blok: 'olay',
      sonuc: { tahsilat: kayit.tahsilat },
      aciklama: siz
        ? `${ayAdi} ayında toplam ${tutarMetni(kayit.tahsilat)} tahsilat yaptınız.`
        : `${ad} ${ayAdi} ayında toplam ${tutarMetni(kayit.tahsilat)} tahsilat yaptı.`,
    },
  ];
  if (esik !== null) {
    adimlar.push({
      blok: 'kota',
      kural_surumu: kural?.surum ?? meta.kural_surumu,
      girdi: { tahsilat: kayit.tahsilat, esik },
      sonuc: { seviye },
      aciklama:
        esik > 0
          ? `${sira}. seviyenin eşiği ${tutarMetni(esik)}. Tahsilat bu eşiği geçti.`
          : `${sira}. seviye ilk seviyedir. Bu seviyenin eşiği yoktur.`,
    });
  }
  adimlar.push({
    blok: 'oran',
    kural_surumu: kural?.surum ?? meta.kural_surumu,
    sonuc: { seviye, oran: kayit.oran },
    aciklama: siz
      ? `${sira}. seviyede oranınız ${yuzdeMetni(kayit.oran)} olur.`
      : `${sira}. seviyede ${ad} için oran ${yuzdeMetni(kayit.oran)} olur.`,
  });
  if (tablo?.aciklama) adimlar.push({ blok: 'uygulama', aciklama: tablo.aciklama });
  if (sonraki && kayit.sonraki_seviye_kalan !== null) {
    adimlar.push({
      blok: 'sonraki',
      girdi: { esik: sonraki.esik },
      sonuc: { kalan: kayit.sonraki_seviye_kalan, oran: sonraki.oran },
      aciklama: `${sira + 1}. seviyenin eşiği ${tutarMetni(sonraki.esik)}. Bu eşiğe ${tutarMetni(kayit.sonraki_seviye_kalan)} kaldı. O seviyede oran ${yuzdeMetni(sonraki.oran)} olur.`,
    });
  } else {
    adimlar.push({
      blok: 'sonraki',
      aciklama: siz ? 'En üst seviyedesiniz.' : `${ad} en üst seviyede.`,
    });
  }
  const ozet = siz
    ? `${ayAdi} ayında ${sira}. seviyedesiniz. Oranınız ${yuzdeMetni(kayit.oran)}.`
    : `${ad} ${ayAdi} ayında ${sira}. seviyede. Oranı ${yuzdeMetni(kayit.oran)}.`;
  return cevap(
    'seviye',
    kimlik,
    adimlar,
    [kuralKaynagi(b, ortak.tur), ayKaynagi(ay, b.personel ? ortakKodu : null, b.personel)],
    ozet,
  );
}

// ---------------------------------------------------------------------------
// İşleyici
// ---------------------------------------------------------------------------

function aciklamaKur(
  nesne: string,
  kimlik: string,
  ortak: string | null,
): Aciklama | null | OrnekYanit {
  switch (nesne) {
    case 'hakedis-satiri':
    case 'hakedis-ayi':
    case 'seviye':
    case 'odeme': {
      const b = baglamAl();
      if (b instanceof HttpResponse) return b;
      if (nesne === 'hakedis-satiri') return hakedisSatiriAciklamasi(b, kimlik);
      if (nesne === 'seviye') {
        const tam = ortak && AY_DESENI.test(kimlik) ? `${ortak}-${kimlik}` : kimlik;
        return seviyeAciklamasi(b, tam);
      }
      if (nesne === 'hakedis-ayi') {
        // Kabuk katmanı ortak süzgecini kimlikte taşır: `ORTAK-AY`. Kaynak kimliği de bu biçimdedir.
        const ortakAyi = /^(.+)-([0-9]{4}-[0-9]{2})$/.exec(kimlik);
        if (!ortak && ortakAyi?.[1] && ortakAyi[2]) {
          return hakedisAyiAciklamasi(b, ortakAyi[2], ortakAyi[1]);
        }
        return hakedisAyiAciklamasi(b, kimlik, ortak);
      }
      return odemeAciklamasi(b, nesne, kimlik);
    }
    case 'odeme-talebi':
    case 'karlilik-satiri':
    case 'ay-kapanisi': {
      const b = personelBaglami();
      if (b instanceof HttpResponse) return b;
      if (nesne === 'odeme-talebi') return odemeAciklamasi(b, nesne, kimlik);
      if (nesne === 'karlilik-satiri') return karlilikAciklamasi(b, kimlik);
      return kapanisAciklamasi(b, kimlik);
    }
    default:
      // Karar, vergi profili, belge eşleşmesi, huni adımı ve ağ payı ayrı dosyadadır.
      // Ortak, müşteri ve senaryo aciklamaYonetim.ts dosyasındadır.
      if (yonetimNesnesiMi(nesne)) return yonetimAciklamasi(nesne, kimlik);
      return kayitNesnesiMi(nesne) ? kayitAciklamasi(nesne, kimlik) : null;
  }
}

export const aciklamaIsleyicileri: HttpHandler[] = [
  http.get(`${API}/aciklama/:nesne/:kimlik`, ({ params, request }) => {
    const ortak = new URL(request.url).searchParams.get('ortak');
    const sonuc = aciklamaKur(String(params.nesne), String(params.kimlik), ortak);
    if (sonuc instanceof HttpResponse) return sonuc;
    // Görülemeyen ya da açıklanamayan nesne için 404 döner. Kaydın varlığı sızmaz.
    if (!sonuc) return HATALAR.kayitYok();
    return yanit(sonuc satisfies Aciklama);
  }),
];
