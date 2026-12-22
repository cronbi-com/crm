/**
 * "Bu neden böyle?" ucunun kayıt açıklamaları: karar, vergi profili, belge eşleşmesi,
 * huni adımı ve ağ payı (C1 sözleşmesi).
 *
 * Örnek API sunucu gibi davranır. Cümleleri örnek veri dosyalarından ve var olan örnek
 * sunucu işlevlerinden kurar. Burada yeni tutar uydurulmaz. Açıklamayı kural üretir.
 * Kullanıcının göremediği kayıt için `null` döner. İşleyici bu durumda 404 verir.
 */
import { HttpResponse } from 'msw';
import { politikaAl, gorunenler, toplamHakedisi } from './ag';
import { ayMetni, haftaGunluTarih, tutarMetni } from './bicim';
import { belgeler } from './belgeler';
import { huniAdimlari } from './baglantilar';
import type { Sema } from './tipler';
import {
  baglantilar,
  kuralSetleri,
  meta,
  ortakAyi,
  ortakHaritasi,
  ortaklar,
  turler,
  vergiProfilleri,
} from './veri';
import { kararBul, vergiProfiliAyrintisi } from './yonetim';
import {
  baglamAl,
  BU_AY,
  gorebilir,
  personelBaglami,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

type Aciklama = Sema<'Aciklama'>;
type Adim = Sema<'AciklamaAdimi'>;
type Kaynak = Sema<'AciklamaKaynagi'>;
type HamAdim = Pick<Adim, 'blok' | 'aciklama'> &
  Partial<Pick<Adim, 'kural_surumu' | 'girdi' | 'sonuc'>>;

/** Bu dosyanın açıkladığı nesne türleri. */
export const KAYIT_NESNELERI = [
  'karar',
  'vergi-profili',
  'belge-eslesmesi',
  'huni-adimi',
  'ag-payi',
] as const;

export type KayitNesnesi = (typeof KAYIT_NESNELERI)[number];

export function kayitNesnesiMi(nesne: string): nesne is KayitNesnesi {
  return (KAYIT_NESNELERI as readonly string[]).includes(nesne);
}

function cevap(
  nesne: KayitNesnesi,
  kimlik: string,
  adimlar: HamAdim[],
  kaynaklar: Kaynak[],
  ozet?: string,
): Aciklama {
  const iz: Adim[] = adimlar.map((a, i) => ({
    sira: i + 1,
    blok: a.blok,
    kural_surumu: a.kural_surumu ?? null,
    girdi: a.girdi ?? {},
    sonuc: a.sonuc ?? {},
    aciklama: a.aciklama,
  }));
  return {
    nesne,
    kimlik,
    ozet_cumlesi: ozet ?? iz.at(-1)?.aciklama ?? '',
    iz,
    kaynaklar,
    veri_zamani: meta.bugun,
    uretim: 'kural',
  };
}

/** Oranı yüzdeyle yazar: 0,2 → "%20". */
function yuzdeMetni(oran: number): string {
  return `%${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(oran * 100)}`;
}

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

// ---------------------------------------------------------------------------
// Karar
// ---------------------------------------------------------------------------

function kararAciklamasi(b: Baglam, no: string): Aciklama | null {
  const karar = kararBul(b.proje, no, b.rol);
  if (!karar) return null;
  const adimlar: HamAdim[] = [
    { blok: 'olay', sonuc: { tur: karar.tur }, aciklama: karar.aciklama },
    {
      blok: 'kural',
      kural_surumu: karar.tur === 'kural_seti' ? meta.kural_surumu : null,
      aciklama: karar.neden,
    },
  ];
  if (karar.etki) {
    adimlar.push({
      blok: 'etki',
      sonuc: { tutar: karar.etki.tutar },
      aciklama: karar.etki.cumle.replace('{{tutar}}', tutarMetni(karar.etki.tutar)),
    });
  }
  if (karar.durum === 'bekliyor' && karar.son_tarih) {
    adimlar.push({
      blok: 'son-gun',
      sonuc: { son_tarih: karar.son_tarih, gecikti: karar.gecikti },
      aciklama: karar.gecikti
        ? `Kararın son günü ${haftaGunluTarih(karar.son_tarih)} idi. Bu gün geçti.`
        : `Kararın son günü ${haftaGunluTarih(karar.son_tarih)}.`,
    });
  }
  let sonuc: string;
  if (karar.durum === 'onaylandi') sonuc = 'Bu karar onaylandı.';
  else if (karar.durum === 'reddedildi') sonuc = 'Bu karar reddedildi.';
  else if (karar.tur === 'ay_kapanisi') sonuc = 'Bu karar ay kapanışı ekranında verilir.';
  else if (karar.secenekler.length > 0) {
    sonuc = 'Bu kararı siz verirsiniz. Onay iki adımda verilir.';
  } else sonuc = 'Bu kararı Sahip verir.';
  adimlar.push({ blok: 'sonuc', sonuc: { durum: karar.durum }, aciklama: sonuc });
  return cevap(
    'karar',
    no,
    adimlar,
    [{ tur: 'karar', kimlik: karar.no, surum: null, baslik: karar.baslik, adres: karar.adres }],
    karar.neden,
  );
}

// ---------------------------------------------------------------------------
// Vergi profili
// ---------------------------------------------------------------------------

function belgeCumlesi(tur: Sema<'BelgeTuru'>): string {
  switch (tur) {
    case 'fatura':
      return 'Bu profildeki ortak her ödeme için fatura keser.';
    case 'serbest_meslek_makbuzu':
      return 'Bu profildeki ortak her ödeme için serbest meslek makbuzu keser.';
    case 'gider_pusulasi':
      return 'Gider pusulasını şirket ortak adına düzenler. Ortak belgeyi imzalar.';
    case 'bordro':
      return 'Bu profilde belge gerekmez. Prim bordroya eklenir.';
    case 'yok':
      return 'Bu profilde belge gerekmez. Ödül ücretsiz kullanım olarak verilir.';
  }
}

function vergiProfiliAciklamasi(b: Baglam, kod: string): Aciklama | null {
  const kayit = vergiProfilleri.find((v) => v.kod === kod);
  if (!kayit) return null;
  // Ortak yalnız kendi profilini görür.
  if (!b.personel) {
    const kendi = b.ortakKodu ? ortakHaritasi.get(b.ortakKodu)?.vergi_profili_kodu : undefined;
    if (kendi !== kod) return null;
  }
  const sayi = ortaklar.filter((o) => o.proje === b.proje && o.vergi_profili_kodu === kod).length;
  const p = vergiProfiliAyrintisi(kayit, sayi);
  const adimlar: HamAdim[] = [];
  if (p.hukuki_bicim) {
    adimlar.push({
      blok: 'yasal-bicim',
      aciklama: `Bu profil şu yasal biçim içindir: ${p.hukuki_bicim}.`,
    });
  }
  adimlar.push({
    blok: 'belge',
    sonuc: { belge_turu: p.belge_turu },
    aciklama: belgeCumlesi(p.belge_turu),
  });
  adimlar.push({
    blok: 'kdv',
    sonuc: { kdv_orani: p.kdv_orani },
    aciklama:
      p.kdv_orani === null
        ? 'KDV oranını muhasebe ekibi henüz belirlemedi.'
        : p.kdv_orani === 0
          ? 'Bu belgede KDV yok.'
          : `Belgeye ${yuzdeMetni(p.kdv_orani)} KDV eklenir.`,
  });
  adimlar.push({
    blok: 'stopaj',
    sonuc: { stopaj_orani: p.stopaj_orani },
    aciklama:
      p.stopaj_orani === null
        ? 'Stopaj oranını muhasebe ekibi henüz belirlemedi.'
        : p.stopaj_orani === 0
          ? 'Bu profilde stopaj kesilmez.'
          : `Ödemeden ${yuzdeMetni(p.stopaj_orani)} stopaj kesilir.`,
  });
  adimlar.push({
    blok: 'onay',
    aciklama: 'Oranlar örnektir. Mali müşavir oranları onaylamalıdır.',
  });
  if (b.personel) {
    adimlar.push({
      blok: 'ortak-sayisi',
      sonuc: { ortak_sayisi: p.ortak_sayisi },
      aciklama: `Bu projede ${p.ortak_sayisi} ortak bu profili kullanıyor.`,
    });
  }
  adimlar.push({ blok: 'sonuc', aciklama: p.aciklama });
  return cevap('vergi-profili', kod, adimlar, [
    {
      tur: 'vergi-profili',
      kimlik: kod,
      surum: null,
      baslik: `${p.ad} vergi profili`,
      adres: b.personel ? '/yonetim/vergi' : '/profil',
    },
  ]);
}

// ---------------------------------------------------------------------------
// Belge eşleşmesi
// ---------------------------------------------------------------------------

const BELGE_ADLARI: Record<Sema<'BelgeTuru'>, string> = {
  fatura: 'fatura',
  serbest_meslek_makbuzu: 'serbest meslek makbuzu',
  gider_pusulasi: 'gider pusulası',
  bordro: 'bordro',
  yok: 'belge',
};

function belgeAciklamasi(b: Baglam, no: string): Aciklama | null {
  const belge = belgeler(b).find((x) => x.no === no);
  if (!belge) return null;
  const siz = b.ortakKodu === belge.ortak_kodu;
  const ad = belge.ortak_adi;
  const ayAdi = ayMetni(belge.ay);
  const belgeAdi = BELGE_ADLARI[belge.tur];
  const adimlar: HamAdim[] = [
    {
      blok: 'olay',
      sonuc: { tutar: belge.tutar },
      aciklama: siz
        ? `${ayAdi} ayı için ${tutarMetni(belge.tutar)} tutarında ödeme talebiniz var.`
        : `${ad} için ${ayAdi} ayında ${tutarMetni(belge.tutar)} tutarında ödeme talebi var.`,
    },
    {
      blok: 'belge',
      sonuc: { tur: belge.tur },
      aciklama: siz
        ? `Vergi profilinize göre bu ödeme için ${belgeAdi} gerekir.`
        : `Vergi profiline göre bu ödeme için ${belgeAdi} gerekir.`,
    },
    {
      blok: 'tutar',
      sonuc: { kdv_haric: belge.fatura.kdv_haric, toplam: belge.fatura.toplam },
      aciklama: `Belgede KDV hariç tutar ${tutarMetni(belge.fatura.kdv_haric)} olmalı. Belgenin toplamı ${tutarMetni(belge.fatura.toplam)} olmalı.`,
    },
  ];
  if (belge.dosya) {
    adimlar.push({
      blok: 'dosya',
      sonuc: { dosya: belge.dosya.ad },
      aciklama: `“${belge.dosya.ad}” dosyası ${haftaGunluTarih(belge.dosya.yuklenme_tarihi)} günü yüklendi.`,
    });
  } else if (belge.durum === 'kesilmeli') {
    adimlar.push({ blok: 'dosya', aciklama: 'Belge henüz yüklenmedi.' });
  } else {
    adimlar.push({ blok: 'dosya', aciklama: 'Belge geldi.' });
  }
  const sonuc =
    belge.durum === 'kesilmeli'
      ? `Belge gelmeden eşleşme başlamaz. Son gün ${haftaGunluTarih(belge.son_tarih)}.`
      : belge.durum === 'yuklendi'
        ? 'Muhasebe ekibi belgeyi ödeme talebiyle karşılaştırıyor.'
        : 'Belge ödeme talebiyle eşleşti.';
  adimlar.push({ blok: 'sonuc', sonuc: { durum: belge.durum }, aciklama: sonuc });
  const profil = ortakHaritasi.get(belge.ortak_kodu)?.vergi_profili_kodu;
  const kaynaklar: Kaynak[] = [
    {
      tur: 'odeme-talebi',
      kimlik: belge.odeme_talebi_no,
      surum: null,
      baslik: `${belge.odeme_talebi_no} numaralı ödeme talebi`,
      adres: b.personel ? '/yonetim/odemeler' : '/odemeler',
    },
  ];
  if (profil) {
    kaynaklar.push({
      tur: 'vergi-profili',
      kimlik: profil,
      surum: null,
      baslik: 'Vergi profili',
      adres: b.personel ? '/yonetim/vergi' : '/profil',
    });
  }
  return cevap('belge-eslesmesi', no, adimlar, kaynaklar);
}

// ---------------------------------------------------------------------------
// Huni adımı
// ---------------------------------------------------------------------------

const ADIM_TANIMI: Record<Sema<'HuniAdimTuru'>, string> = {
  tiklama: 'Tıklama, bağlantıya tıklayan kişidir.',
  kayit: 'Kayıt, bağlantıyla gelip kayıt olan kişidir. Buna tanıştırma da denir.',
  musteri: 'Müşteri, tanıştırmadan sonra satın alan kişidir.',
  tahsilat: 'Tahsilat, en az bir ödemesi alınmış müşteridir. İade edilen ödeme sayılmaz.',
};

const ADIM_ADI: Record<Sema<'HuniAdimTuru'>, string> = {
  tiklama: 'tıklama',
  kayit: 'kayıt',
  musteri: 'müşteri',
  tahsilat: 'tahsilat',
};

function huniAciklamasi(b: Baglam, adimKodu: string): Aciklama | null {
  const kodlar = new Set(
    baglantilar.filter((x) => gorebilir(b, x.ortak_kodu)).map((x) => x.ortak_kodu),
  );
  const liste = huniAdimlari(kodlar);
  const sira = liste.findIndex((a) => a.adim === adimKodu);
  const adim = liste[sira];
  // Ölçülmeyen adım açıklanmaz. Eylem listesi de bu adımda açıklamayı kapatır.
  if (!adim || adim.sayi === null) return null;
  const onceki = sira > 0 ? liste[sira - 1] : undefined;
  const baglantiSayisi = baglantilar.filter((x) => kodlar.has(x.ortak_kodu)).length;
  const adimlar: HamAdim[] = [
    { blok: 'tanim', aciklama: ADIM_TANIMI[adim.adim] },
    {
      blok: 'olay',
      sonuc: { sayi: adim.sayi, baglanti_sayisi: baglantiSayisi },
      aciklama: `${baglantiSayisi} bağlantıdan ${adim.sayi} kişi bu adıma ulaştı.`,
    },
  ];
  if (onceki && onceki.sayi !== null && adim.kayip !== null) {
    adimlar.push({
      blok: 'kayip',
      girdi: { onceki: onceki.sayi },
      sonuc: { kayip: adim.kayip, gecis_orani: adim.gecis_orani },
      aciklama:
        adim.kayip === 0
          ? `Önceki adımda ${onceki.sayi} kişi vardı. Hepsi bu adıma geçti.`
          : `Önceki adımda ${onceki.sayi} kişi vardı. ${adim.kayip} kişi bu adıma geçmedi.`,
    });
    if (adim.gecis_orani !== null) {
      adimlar.push({
        blok: 'oran',
        sonuc: { gecis_orani: adim.gecis_orani },
        aciklama: `Önceki adımdan geçenlerin oranı ${yuzdeMetni(adim.gecis_orani)} oldu.`,
      });
    }
  } else if (onceki) {
    adimlar.push({
      blok: 'kayip',
      aciklama: `Önceki adım (${ADIM_ADI[onceki.adim]}) ölçülmüyor. Bu yüzden kayıp hesaplanmaz.`,
    });
  }
  const ozet =
    adim.kayip !== null && adim.kayip > 0
      ? `Bu adımda ${adim.sayi} kişi var. Önceki adımdan ${adim.kayip} kişi geçmedi.`
      : `Bu adımda ${adim.sayi} kişi var.`;
  adimlar.push({ blok: 'sonuc', sonuc: { sayi: adim.sayi }, aciklama: ozet });
  return cevap(
    'huni-adimi',
    adim.adim,
    adimlar,
    [
      {
        tur: 'baglanti',
        kimlik: 'huni',
        surum: null,
        baslik: 'Bağlantı hunisi',
        adres: '/baglantilar',
      },
    ],
    ozet,
  );
}

// ---------------------------------------------------------------------------
// Ağ payı
// ---------------------------------------------------------------------------

function agPayiAciklamasi(b: Baglam, kod: string): Aciklama | null {
  const ortak = ortakHaritasi.get(kod);
  if (!ortak || ortak.proje !== b.proje) return null;
  const politika = politikaAl(b);
  let kendisi = false;
  if (!b.personel) {
    if (!b.ortakKodu) return null;
    const seviye = gorunenler(b.ortakKodu, politika.alt_seviye_sayisi).get(kod);
    if (seviye === undefined) return null;
    kendisi = seviye === 0;
  }
  // Tutarı gizli kişi açıklanmaz. Açıklama gizli tutarı gösterirdi.
  if (!kendisi && !politika.toplam_gorunur) return null;
  const ad = kendisi ? 'Siz' : politika.ad_gorunur ? ortak.ad : 'Bu kişi';
  const buAy = ortakAyi(kod, BU_AY)?.toplam_hakedis ?? 0;
  const toplam = toplamHakedisi(kod);
  const adimlar: HamAdim[] = [
    {
      blok: 'olay',
      sonuc: { bu_ay_hakedis: buAy },
      aciklama: kendisi
        ? `${ayMetni(BU_AY)} ayında ${tutarMetni(buAy)} hakediş kazandınız.`
        : `${ad} ${ayMetni(BU_AY)} ayında ${tutarMetni(buAy)} hakediş kazandı.`,
    },
    {
      blok: 'toplam',
      sonuc: { toplam_hakedis: toplam },
      aciklama: kendisi
        ? `Bütün aylarda toplam ${tutarMetni(toplam)} kazandınız.`
        : `${ad} bütün aylarda toplam ${tutarMetni(toplam)} kazandı.`,
    },
  ];
  const kuralSeti = kuralSetleri.find(
    (k) => k.proje === b.proje && k.tur === ortak.tur && k.durum === 'yururlukte',
  );
  const blok = kuralSeti?.bloklar.find((x) => x.tur === 'ag-payi');
  const oranlar = blok?.ayarlar.seviye_oranlari;
  const turAdi = ortak.tur_adi;
  let sonuc: string;
  let kuralCumlesi: string;
  if (Array.isArray(oranlar) && oranlar.length > 0) {
    const cumleler = oranlar
      .filter((o): o is number => typeof o === 'number')
      .map((o, i) => `${i + 1}. üst ortak ${yuzdeMetni(o)} alır.`);
    adimlar.push({
      blok: 'ag-payi',
      kural_surumu: kuralSeti?.surum ?? null,
      girdi: { seviye_oranlari: oranlar },
      aciklama: `“${turAdi}” kural setinde ağ payı kuralı var. ${cumleler.join(' ')}`,
    });
    kuralCumlesi = `“${turAdi}” kural setinde ağ payı kuralı var.`;
    sonuc = 'Ağ payı tutarları hakediş satırlarında görünür.';
  } else {
    adimlar.push({
      blok: 'ag-payi',
      kural_surumu: kuralSeti?.surum ?? null,
      aciklama: `“${turAdi}” kural setinde ağ payı kuralı yok.`,
    });
    kuralCumlesi = `“${turAdi}” kural setinde ağ payı kuralı yok.`;
    sonuc = kendisi
      ? 'Bu yüzden hakedişinizden üst ortaklara pay ayrılmaz.'
      : b.personel
        ? 'Bu yüzden bu kişinin hakedişinden üst ortaklara pay ayrılmaz.'
        : 'Bu yüzden bu kişi size ağ payı kazandırmaz.';
  }
  adimlar.push({ blok: 'sonuc', aciklama: sonuc });
  // Özet tek başına okunur. Bu yüzden kural cümlesi sonucun önüne gelir.
  const ozet = `${kuralCumlesi} ${sonuc}`;
  return cevap(
    'ag-payi',
    kod,
    adimlar,
    [
      kuralKaynagi(b, ortak.tur),
      {
        tur: 'ortak',
        kimlik: kod,
        surum: null,
        baslik: kendisi ? 'Sizin ağ kaydınız' : `${ad} ağ kaydı`,
        adres: kendisi ? '/ag' : `/ag/${kod}`,
      },
    ],
    ozet,
  );
}

// ---------------------------------------------------------------------------
// Giriş
// ---------------------------------------------------------------------------

/** Kayıt açıklamasını kurar. Oturum ya da yetki yoksa hata yanıtı döner. */
export function kayitAciklamasi(nesne: KayitNesnesi, kimlik: string): Aciklama | null | OrnekYanit {
  // Kararları yalnız yönetim ekibi görür. Diğer türleri ortak da kendi kaydı için açar.
  const b = nesne === 'karar' ? personelBaglami() : baglamAl();
  if (b instanceof HttpResponse) return b;
  switch (nesne) {
    case 'karar':
      return kararAciklamasi(b, kimlik);
    case 'vergi-profili':
      return vergiProfiliAciklamasi(b, kimlik);
    case 'belge-eslesmesi':
      return belgeAciklamasi(b, kimlik);
    case 'huni-adimi':
      return huniAciklamasi(b, kimlik);
    case 'ag-payi':
      return agPayiAciklamasi(b, kimlik);
  }
}
