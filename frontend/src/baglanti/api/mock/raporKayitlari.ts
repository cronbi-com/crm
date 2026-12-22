/**
 * Kayıt raporları: bağlantı, huni, belge, vergi profili, müşteri özeti, ödeme talepleri,
 * ödeme yılı ve kârlılık ayı.
 *
 * Örnek API sunucu gibi davranır. Sayılar örnek veri dosyalarından ve var olan örnek
 * sunucu işlevlerinden gelir. Tutarı olmayan kayıtta rapor sayılara ve tarihlere dayanır.
 * Kullanıcının göremediği kayıt için `null` döner. İşleyici bu durumda 404 verir.
 */
import { huniAdimlari, ortaginTakipSuresi } from './baglantilar';
import { belgeler } from './belgeler';
import { AY_DESENI, ayEkle, ayMetni, haftaGunluTarih, kurus, tutarMetni } from './bicim';
import { etkinOrtakKodu, ortakAyiOzeti } from './hakedis';
import { aySatirlari as karlilikAylari } from './karlilik';
import { musteriGorebilir } from './musteriler';
import { gorunenTalepler, vergiDokumu } from './odemeler';
import {
  aralik,
  degisimCifti,
  kapanisKaynagi,
  kuralKaynagi,
  oranHesapla,
  rapor,
  sutun,
  yuzdeMetni,
  type Cift,
  type Grafik,
  type Kaynak,
  type Rapor,
  type Satir,
} from './raporOrtak';
import type { Sema } from './tipler';
import {
  aylikOzetler,
  baglantilar,
  hakedisKayitlari,
  musteriler,
  musteriOdemeleri,
  ortakHaritasi,
  ortaklar,
  projesi,
  vergiProfilleri,
} from './veri';
import { ayKapanisiBul, vergiProfiliAyrintisi } from './yonetim';
import { BU_AY, gorebilir, type Baglam } from './yardimci';

type Talep = Sema<'OdemeTalebi'>;
type HuniAdimi = Sema<'HuniAdimi'>;
type HuniAdimTuru = Sema<'HuniAdimTuru'>;

const TALEP_DURUM_SOZU: Record<Talep['durum'], string> = {
  bekliyor: 'Onay bekliyor',
  onaylandi: 'Onaylandı',
  odendi: 'Ödendi',
};

// ---------------------------------------------------------------------------
// Bağlantı ve huni
// ---------------------------------------------------------------------------

const ADIM_ADI: Record<HuniAdimTuru, string> = {
  tiklama: 'Tıklama',
  kayit: 'Kayıt',
  musteri: 'Müşteri',
  tahsilat: 'Tahsilat',
};

/** Adımda kaç kişi olduğunu söyleyen cümle. */
function adimCumlesi(adim: HuniAdimTuru, sayi: number): string {
  switch (adim) {
    case 'tiklama':
      return `${sayi} kişi bağlantıya tıkladı.`;
    case 'kayit':
      return `${sayi} kişi bağlantıyla kayıt oldu.`;
    case 'musteri':
      return `${sayi} kişi müşteri oldu.`;
    case 'tahsilat':
      return `${sayi} müşterinin ödemesi alındı.`;
  }
}

/** Önceki adımdan bu adıma geçenleri söyleyen cümle. */
function gecisCumlesi(adim: HuniAdimTuru, sayi: number): string {
  switch (adim) {
    case 'tiklama':
      return `Bu kişilerden ${sayi} kişi bağlantıya tıkladı.`;
    case 'kayit':
      return `Bu kişilerden ${sayi} kişi kayıt oldu.`;
    case 'musteri':
      return `Bu kişilerden ${sayi} kişi müşteri oldu.`;
    case 'tahsilat':
      return `Bu müşterilerden ${sayi} müşterinin ödemesi alındı.`;
  }
}

type OlculenAdim = HuniAdimi & { sayi: number };

/** Ölçülen adımların grafiği ve tablosu. Ölçülmeyen adım grafiğe girmez. */
function huniGrafigi(olculen: OlculenAdim[], ozet: string): Pick<Rapor, 'grafik' | 'tablo'> {
  return {
    grafik: {
      tur: 'cubuk',
      ozet,
      etiketler: olculen.map((a) => ADIM_ADI[a.adim]),
      seriler: [{ ad: 'Kişi', degerler: olculen.map((a) => a.sayi) }],
      birim: 'adet',
    },
    tablo: {
      sutunlar: [
        sutun('adim', 'Adım', 'metin'),
        sutun('kisi', 'Kişi', 'metin'),
        sutun('kayip', 'Geçmeyen', 'metin'),
        sutun('oran', 'Geçiş oranı', 'yuzde'),
      ],
      satirlar: olculen.map((a): Satir => ({
        adim: ADIM_ADI[a.adim],
        kisi: `${a.sayi} kişi`,
        kayip: a.kayip === null ? null : `${a.kayip} kişi`,
        oran: a.gecis_orani,
      })),
    },
  };
}

/** Ölçülen iki komşu adımın çiftleri. Her çift bir adımdan sonrakine geçişi anlatır. */
function gecisCiftleri(olculen: OlculenAdim[]): Array<Cift & { adim: HuniAdimTuru }> {
  const ciftler: Array<Cift & { adim: HuniAdimTuru }> = [];
  for (let i = 1; i < olculen.length; i += 1) {
    const onceki = olculen[i - 1];
    const adim = olculen[i];
    // Önceki adımda kimse yoksa geçiş de yoktur. Bu çift yazılmaz.
    if (!onceki || !adim || onceki.sayi === 0) continue;
    ciftler.push({
      adim: adim.adim,
      neden: adimCumlesi(onceki.adim, onceki.sayi),
      sonuc: gecisCumlesi(adim.adim, adim.sayi),
    });
  }
  return ciftler;
}

function huniKaynagi(): Kaynak {
  return {
    tur: 'baglanti',
    kimlik: 'huni',
    surum: null,
    baslik: 'Bağlantı hunisi',
    adres: '/baglantilar',
  };
}

function gorunenBaglantiOrtaklari(b: Baglam): Set<string> {
  return new Set(baglantilar.filter((x) => gorebilir(b, x.ortak_kodu)).map((x) => x.ortak_kodu));
}

/** Bütün görünen bağlantıların hunisi. Kimlik `huni` olur. */
function huniRaporu(b: Baglam): Rapor | null {
  const kodlar = gorunenBaglantiOrtaklari(b);
  if (kodlar.size === 0) return null;
  const adimlar = huniAdimlari(kodlar);
  const olculen = adimlar.filter((a): a is OlculenAdim => a.sayi !== null);
  if (olculen.length === 0) return null;
  const baglantiSayisi = baglantilar.filter((x) => kodlar.has(x.ortak_kodu)).length;
  const ciftler: Cift[] = gecisCiftleri(olculen).map(({ neden, sonuc }) => ({ neden, sonuc }));
  const ilk = olculen[0];
  if (ilk?.sayi === 0) {
    ciftler.push({
      neden: 'Bağlantılarla henüz kimse kayıt olmadı.',
      sonuc: 'Bu yüzden huninin sonraki adımları boş.',
    });
  }
  if (adimlar.some((a) => a.sayi === null)) {
    ciftler.push({
      neden: 'Tıklama sayısı henüz ölçülmüyor.',
      sonuc: 'Huni kayıt adımıyla başlar.',
    });
  }
  return rapor('baglanti', 'huni', {
    baslik: 'Bağlantı hunisinin adımları',
    ozet_cumlesi:
      ilk && ilk.sayi > 0
        ? `${baglantiSayisi} bağlantıyla ${ilk.sayi} kişi ${ilk.adim === 'tiklama' ? 'tıkladı' : 'kayıt oldu'}.`
        : `${baglantiSayisi} bağlantıyla henüz kimse kayıt olmadı.`,
    ...huniGrafigi(olculen, 'Grafik huninin her adımında kaç kişi olduğunu gösterir.'),
    neden_sonuc: ciftler,
    kaynaklar: [huniKaynagi()],
  });
}

/** Huninin tek adımı. Ölçülmeyen adımın raporu yoktur. Eylem listesi de raporu kapatır. */
function huniAdimiRaporu(b: Baglam, adimKodu: string): Rapor | null {
  const kodlar = gorunenBaglantiOrtaklari(b);
  const adimlar = huniAdimlari(kodlar);
  const adim = adimlar.find((a) => a.adim === adimKodu);
  if (!adim || adim.sayi === null) return null;
  const olculen = adimlar.filter((a): a is OlculenAdim => a.sayi !== null);
  const sira = olculen.findIndex((a) => a.adim === adim.adim);
  const ciftler: Cift[] = gecisCiftleri(olculen)
    .filter((c, i) => c.adim === adim.adim || i === sira)
    .map(({ neden, sonuc }) => ({ neden, sonuc }));
  if (sira === 0 && adimlar.some((a) => a.sayi === null)) {
    ciftler.unshift({
      neden: 'Tıklama sayısı henüz ölçülmüyor.',
      sonuc: 'Bu adımın öncesi hesaplanmaz.',
    });
  }
  return rapor('huni-adimi', adim.adim, {
    baslik: `Hunide “${ADIM_ADI[adim.adim]}” adımı`,
    ozet_cumlesi: `Bu adımda ${adim.sayi} kişi var.`,
    ...huniGrafigi(olculen, 'Grafik huninin her adımında kaç kişi olduğunu gösterir.'),
    neden_sonuc: ciftler,
    kaynaklar: [huniKaynagi()],
  });
}

/** Ödemesi alınmış ve iade edilmemiş müşteriler. Huninin tahsilat adımı da bunu sayar. */
const odeyenMusteriler = new Set(
  musteriOdemeleri.filter((o) => !o.iade).map((o) => o.musteri_kodu),
);

/** Tek bağlantının raporu. Kimlik bağlantının kodudur, örneğin `B-istoc-cozum-03`. */
function baglantiRaporu(b: Baglam, kod: string): Rapor | null {
  if (kod === 'huni') return huniRaporu(b);
  const baglanti = baglantilar.find((x) => x.kod === kod);
  if (!baglanti || !gorebilir(b, baglanti.ortak_kodu)) return null;
  const siz = !b.personel && b.ortakKodu === baglanti.ortak_kodu;
  const ad = ortakHaritasi.get(baglanti.ortak_kodu)?.ad ?? baglanti.ortak_kodu;
  const tahsilat = musteriler.filter(
    (m) =>
      m.tanistiran_kodu === baglanti.ortak_kodu &&
      m.tanistirma_gecerli &&
      odeyenMusteriler.has(m.kod),
  ).length;
  const adimlar: OlculenAdim[] = [
    {
      adim: 'kayit',
      sayi: baglanti.tanistirma_sayisi,
      kayip: null,
      gecis_orani: null,
      eylemler: [],
    },
    {
      adim: 'musteri',
      sayi: baglanti.satis_sayisi,
      kayip: Math.max(baglanti.tanistirma_sayisi - baglanti.satis_sayisi, 0),
      gecis_orani: oranHesapla(baglanti.satis_sayisi, baglanti.tanistirma_sayisi),
      eylemler: [],
    },
    {
      adim: 'tahsilat',
      sayi: tahsilat,
      kayip: Math.max(baglanti.satis_sayisi - tahsilat, 0),
      gecis_orani: oranHesapla(tahsilat, baglanti.satis_sayisi),
      eylemler: [],
    },
  ];
  if (baglanti.tiklama_sayisi !== null) {
    adimlar.unshift({
      adim: 'tiklama',
      sayi: baglanti.tiklama_sayisi,
      kayip: null,
      gecis_orani: null,
      eylemler: [],
    });
  }
  const tarih = haftaGunluTarih(baglanti.olusturma_tarihi);
  const n = baglanti.tanistirma_sayisi;
  const ciftler: Cift[] = [
    {
      neden: `Bağlantı ${tarih} günü oluşturuldu.`,
      sonuc:
        n === 0
          ? siz
            ? 'Bu bağlantıyla henüz müşteri tanıştırmadınız.'
            : 'Bu bağlantıyla henüz müşteri tanıştırılmadı.'
          : siz
            ? `Bu günden beri bağlantınızla ${n} müşteri tanıştırdınız.`
            : `Bu günden beri bağlantıyla ${n} müşteri tanıştırıldı.`,
    },
  ];
  if (n > 0) ciftler.push(...gecisCiftleri(adimlar).map(({ neden, sonuc }) => ({ neden, sonuc })));
  const sure = ortaginTakipSuresi(baglanti.ortak_kodu);
  const turKodu = ortakHaritasi.get(baglanti.ortak_kodu)?.tur;
  ciftler.push({
    neden: `Bağlantı ${sure.deger} ${sure.birim === 'gun' ? 'gün' : 'ay'} geçerlidir.`,
    sonuc: 'Müşteri bu süre içinde satın alırsa satış bağlantıya yazılır.',
    kaynak: kuralKaynagi(b, turKodu),
  });
  if (baglanti.tiklama_sayisi === null) {
    ciftler.push({
      neden: 'Tıklama sayısı henüz ölçülmüyor.',
      sonuc: 'Raporda tıklama adımı yok.',
    });
  }
  return rapor('baglanti', kod, {
    baslik: siz ? 'Bağlantınızın adımları' : `${ad} bağlantısının adımları`,
    ozet_cumlesi: siz
      ? n > 0
        ? `Bu bağlantıyla ${n} müşteri tanıştırdınız.`
        : 'Bu bağlantıyla henüz müşteri tanıştırmadınız.'
      : n > 0
        ? `Bu bağlantıyla ${n} müşteri tanıştırıldı.`
        : 'Bu bağlantıyla henüz müşteri tanıştırılmadı.',
    ...huniGrafigi(adimlar, 'Grafik bu bağlantının her adımında kaç kişi olduğunu gösterir.'),
    neden_sonuc: ciftler,
    kaynaklar: [
      {
        tur: 'baglanti',
        kimlik: kod,
        surum: null,
        baslik: siz ? 'Bağlantınız' : `${ad} bağlantısı`,
        adres: '/baglantilar',
      },
      kuralKaynagi(b, turKodu),
    ],
  });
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

const BELGE_DURUMU: Record<Sema<'Belge'>['durum'], string> = {
  kesilmeli: 'Bekleniyor',
  yuklendi: 'Yüklendi',
  onaylandi: 'Eşleşti',
};

/** Belgenin raporu. Grafik aynı ortağın son altı belgesinin toplamını gösterir. */
function belgeRaporu(b: Baglam, nesne: string, no: string): Rapor | null {
  const liste = belgeler(b);
  const belge = liste.find((x) => x.no === no);
  if (!belge) return null;
  const siz = b.ortakKodu === belge.ortak_kodu;
  const ad = belge.ortak_adi;
  const belgeAdi = BELGE_ADLARI[belge.tur];
  const ayAdi = ayMetni(belge.ay);
  const sira = liste
    .filter((x) => x.ortak_kodu === belge.ortak_kodu && x.ay <= belge.ay)
    .sort((x, y) => x.ay.localeCompare(y.ay))
    .slice(-6);
  const f = belge.fatura;
  const ciftler: Cift[] = [
    {
      neden: siz
        ? `${ayAdi} ayı için ${tutarMetni(belge.tutar)} ödeme talebiniz var.`
        : `${ad} için ${ayAdi} ayında ${tutarMetni(belge.tutar)} ödeme talebi var.`,
      sonuc: siz ? `Bu talep için ${belgeAdi} kesersiniz.` : `Bu talep için ${belgeAdi} gerekir.`,
    },
  ];
  if (f.kdv !== null && f.kdv_orani !== null && f.kdv > 0) {
    ciftler.push({
      neden: `Belgeye ${yuzdeMetni(f.kdv_orani)} KDV eklenir.`,
      sonuc: `Belgenin toplamı ${tutarMetni(f.toplam)} olur.`,
    });
  } else {
    ciftler.push({
      neden: 'Bu belgede KDV yok.',
      sonuc: `Belgenin toplamı ${tutarMetni(f.toplam)} olur.`,
    });
  }
  if (f.stopaj !== null && f.stopaj_orani !== null && f.stopaj > 0) {
    ciftler.push({
      neden: `Ödemeden ${yuzdeMetni(f.stopaj_orani)} stopaj kesilir.`,
      sonuc: `Stopaj ${tutarMetni(f.stopaj)} olur.`,
    });
  } else if (f.stopaj_orani === null) {
    ciftler.push({
      neden: 'Stopaj oranını muhasebe ekibi henüz belirlemedi.',
      sonuc: 'Hesaba yatacak tutar henüz belli değil.',
    });
  }
  if (belge.durum === 'kesilmeli') {
    ciftler.push({
      neden: 'Belge henüz yüklenmedi.',
      sonuc: 'Belge gelmeden ödeme onaylanmaz.',
    });
  } else if (belge.durum === 'yuklendi') {
    ciftler.push({
      neden: 'Belge yüklendi.',
      sonuc: 'Muhasebe ekibi belgeyi ödeme talebiyle karşılaştırıyor.',
    });
  } else {
    ciftler.push({ neden: 'Belge ödeme talebiyle eşleşti.', sonuc: 'Ödeme yapıldı.' });
  }
  const profil = ortakHaritasi.get(belge.ortak_kodu)?.vergi_profili_kodu;
  const kaynaklar: Kaynak[] = [
    {
      tur: 'odeme-talebi',
      kimlik: belge.odeme_talebi_no,
      surum: null,
      baslik: `${belge.odeme_talebi_no} numaralı ödeme talebi`,
      adres: b.personel ? '/yonetim/odemeler' : '/odemeler',
    },
    {
      tur: 'belge',
      kimlik: belge.no,
      surum: null,
      baslik: `${belge.no} numaralı belge`,
      adres: '/belgeler',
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
  return rapor(nesne, no, {
    baslik: siz ? `Son ${sira.length} belgeniz` : `${ad} için son ${sira.length} belge`,
    ozet_cumlesi: siz
      ? `${ayAdi} ayı için ${tutarMetni(f.toplam)} tutarında ${belgeAdi} gerekir.`
      : `${ad} için ${ayAdi} ayında ${tutarMetni(f.toplam)} tutarında ${belgeAdi} gerekir.`,
    grafik: {
      tur: 'cubuk',
      ozet: `Grafik son ${sira.length} belgenin KDV dahil toplamını gösterir.`,
      etiketler: sira.map((x) => ayMetni(x.ay)),
      seriler: [{ ad: 'Belge toplamı', degerler: sira.map((x) => x.fatura.toplam) }],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('haric', 'KDV hariç', 'tutar'),
        sutun('kdv', 'KDV', 'tutar'),
        sutun('toplam', 'Belge toplamı', 'tutar'),
        sutun('durum', 'Durum', 'metin'),
      ],
      satirlar: sira.map((x) => ({
        ay: x.ay,
        haric: x.fatura.kdv_haric,
        kdv: x.fatura.kdv,
        toplam: x.fatura.toplam,
        durum: BELGE_DURUMU[x.durum],
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar,
  });
}

// ---------------------------------------------------------------------------
// Vergi profili
// ---------------------------------------------------------------------------

function belgeNedeni(tur: Sema<'BelgeTuru'>, siz: boolean): Cift {
  switch (tur) {
    case 'fatura':
    case 'serbest_meslek_makbuzu':
      return {
        neden: siz
          ? `Her ödeme için ${BELGE_ADLARI[tur]} kesersiniz.`
          : `Bu profildeki ortak her ödeme için ${BELGE_ADLARI[tur]} keser.`,
        sonuc: 'Belge gelmeden ödeme onaylanmaz.',
      };
    case 'gider_pusulasi':
      return {
        neden: 'Gider pusulasını şirket ortak adına düzenler.',
        sonuc: 'Ortak belgeyi imzalayınca ödeme onaylanır.',
      };
    case 'bordro':
      return {
        neden: 'Bu profilde belge gerekmez.',
        sonuc: 'Prim maaşla birlikte bordroya eklenir.',
      };
    case 'yok':
      return {
        neden: 'Bu profilde belge gerekmez.',
        sonuc: 'Ödül ücretsiz kullanım olarak verilir.',
      };
  }
}

interface VergiAyi {
  ay: string;
  hakedis: number;
  kdv: number;
  stopaj: number | null;
  yatan: number | null;
}

/** Talepleri aylara göre toplar. Bir talepte stopaj belli değilse o ayın yatan tutarı boştur. */
function vergiAylari(talepler: Talep[]): VergiAyi[] {
  const aylar = [...new Set(talepler.map((t) => t.ay))].sort().slice(-6);
  return aylar.map((ay) => {
    const grup = talepler.filter((t) => t.ay === ay);
    const dokumler = grup.map((t) => vergiDokumu(t));
    const stopajBelli = dokumler.every((d) => d?.stopaj !== null);
    return {
      ay,
      hakedis: kurus(grup.reduce((t, x) => t + x.tutar, 0)),
      kdv: kurus(dokumler.reduce((t, d) => t + (d?.kdv ?? 0), 0)),
      stopaj: stopajBelli ? kurus(dokumler.reduce((t, d) => t + (d?.stopaj ?? 0), 0)) : null,
      yatan: stopajBelli ? kurus(dokumler.reduce((t, d) => t + (d?.odenecek ?? 0), 0)) : null,
    };
  });
}

/**
 * Vergi profilinin raporu. Ortak yalnız kendi profilini açar.
 * Nakit ödenen profilde grafik talep tutarını ve hesaba yatan tutarı gösterir.
 * Bordro ve ücretsiz kullanımda grafik ayın kazancını gösterir. Bu profillerde vergi dökümü yoktur.
 */
function vergiProfiliRaporu(b: Baglam, kod: string): Rapor | null {
  const kayit = vergiProfilleri.find((v) => v.kod === kod);
  if (!kayit) return null;
  const kendi = etkinOrtakKodu(b);
  if (!b.personel && ortakHaritasi.get(kendi ?? '')?.vergi_profili_kodu !== kod) return null;
  const siz = !b.personel;
  const kodlar = new Set(
    siz && kendi
      ? [kendi]
      : ortaklar
          .filter((o) => o.proje === b.proje && o.vergi_profili_kodu === kod)
          .map((o) => o.kod),
  );
  const p = vergiProfiliAyrintisi(kayit, b.personel ? kodlar.size : 1);
  const ciftler: Cift[] = [];
  if (b.personel) {
    ciftler.push({
      neden: `Bu projede ${kodlar.size} ortak bu profili kullanıyor.`,
      sonuc: 'Bu ortakların ödemeleri bu profile göre hesaplanır.',
    });
  }
  ciftler.push(belgeNedeni(p.belge_turu, siz));
  const talepler = gorunenTalepler(b).filter(
    (t) => kodlar.has(t.ortak_kodu) && vergiDokumu(t) !== null,
  );
  const kaynak: Kaynak = {
    tur: 'vergi-profili',
    kimlik: kod,
    surum: null,
    baslik: `${p.ad} vergi profili`,
    adres: b.personel ? '/yonetim/vergi' : '/profil',
  };
  const ozet = siz
    ? `Vergi profiliniz “${p.ad}”.`
    : `Bu projede ${kodlar.size} ortak “${p.ad}” profilini kullanıyor.`;

  if (talepler.length > 0) {
    const aylar = vergiAylari(talepler);
    const son = aylar.at(-1);
    const sonAy = son ? ayMetni(son.ay) : '';
    if (p.kdv_orani === null) {
      ciftler.push({
        neden: 'KDV oranını muhasebe ekibi henüz belirlemedi.',
        sonuc: 'KDV tutarı henüz belli değil.',
      });
    } else if (p.kdv_orani === 0) {
      ciftler.push({ neden: 'Bu profilde KDV yok.', sonuc: 'Ödemeye KDV eklenmez.' });
    } else if (son) {
      ciftler.push({
        neden: `Belgeye ${yuzdeMetni(p.kdv_orani)} KDV eklenir.`,
        sonuc: `${sonAy} ayında KDV toplam ${tutarMetni(son.kdv)} oldu.`,
      });
    }
    if (p.stopaj_orani === null) {
      ciftler.push({
        neden: 'Stopaj oranını muhasebe ekibi henüz belirlemedi.',
        sonuc: 'Hesaba yatacak tutar henüz belli değil.',
      });
    } else if (p.stopaj_orani === 0) {
      ciftler.push({
        neden: 'Bu profilde stopaj kesilmez.',
        sonuc: 'Hakedişten kesinti yapılmaz.',
      });
    } else if (son && son.stopaj !== null) {
      ciftler.push({
        neden: `Ödemeden ${yuzdeMetni(p.stopaj_orani)} stopaj kesilir.`,
        sonuc: `${sonAy} ayında stopaj toplam ${tutarMetni(son.stopaj)} oldu.`,
      });
    }
    if (son && son.yatan !== null) {
      ciftler.push({
        neden: `${sonAy} ayında ${tutarMetni(son.hakedis)} hakediş için talep açıldı.`,
        sonuc: siz
          ? `Hesabınıza ${tutarMetni(son.yatan)} yatar.`
          : `Ortakların hesabına toplam ${tutarMetni(son.yatan)} yatar.`,
      });
    }
    // Hesaba yatan tutar belliyse grafik onu da gösterir. Değilse KDV varsa KDV gösterilir.
    const yatanBelli = aylar.every((a) => a.yatan !== null);
    const kdvVar = aylar.some((a) => a.kdv > 0);
    const talepSerisi = { ad: 'Talep tutarı', degerler: aylar.map((a) => a.hakedis) };
    const ikinci = yatanBelli
      ? { ad: 'Hesaba yatan', degerler: aylar.map((a) => a.yatan ?? 0) }
      : kdvVar
        ? { ad: 'KDV', degerler: aylar.map((a) => a.kdv) }
        : null;
    const grafik: Grafik = {
      tur: 'cubuk',
      ozet: ikinci
        ? `Grafik son ${aylar.length} ayda talep tutarını ve ${ikinci.ad === 'KDV' ? 'KDV tutarını' : 'hesaba yatan tutarı'} gösterir.`
        : `Grafik son ${aylar.length} ayda talep tutarını gösterir.`,
      etiketler: aylar.map((a) => ayMetni(a.ay)),
      seriler: ikinci ? [talepSerisi, ikinci] : [talepSerisi],
      birim: 'tl',
    };
    return rapor('vergi-profili', kod, {
      baslik: `“${p.ad}” profilinin son ${aylar.length} ayı`,
      ozet_cumlesi: ozet,
      grafik,
      tablo: {
        sutunlar: [
          sutun('ay', 'Ay', 'ay'),
          sutun('hakedis', 'Talep tutarı', 'tutar'),
          sutun('kdv', 'KDV', 'tutar'),
          sutun('stopaj', 'Stopaj', 'tutar'),
          sutun('yatan', 'Hesaba yatan', 'tutar'),
        ],
        satirlar: aylar.map((a) => ({
          ay: a.ay,
          hakedis: a.hakedis,
          kdv: a.kdv,
          stopaj: a.stopaj,
          yatan: a.yatan,
        })),
      },
      neden_sonuc: ciftler,
      kaynaklar: [kaynak],
    });
  }

  // Bordro ve ücretsiz kullanımda vergi dökümü yoktur. Rapor ayın kazancına dayanır.
  const aylar = aralik(BU_AY, 6);
  const ucretsiz = p.belge_turu === 'yok';
  const satirlar = aylar.map((ay) => {
    let toplam = 0;
    let kazanan = 0;
    for (const ortak of kodlar) {
      const o = ortakAyiOzeti(ortak, ay);
      const deger = ucretsiz ? (o.ucretsiz_ay ?? 0) : o.toplam_hakedis;
      if (deger === 0) continue;
      kazanan += 1;
      toplam += deger;
    }
    return { ay, kazanan, toplam: ucretsiz ? toplam : kurus(toplam) };
  });
  const ad = ucretsiz ? 'Ücretsiz ay' : 'Prim';
  return rapor('vergi-profili', kod, {
    baslik: `“${p.ad}” profilinin son ${aylar.length} ayı`,
    ozet_cumlesi: ozet,
    grafik: {
      tur: 'cubuk',
      ozet: ucretsiz
        ? `Grafik son ${aylar.length} ayda kazanılan ücretsiz kullanım ayını gösterir.`
        : `Grafik son ${aylar.length} ayda bordroya eklenen primi gösterir.`,
      etiketler: aylar.map(ayMetni),
      seriler: [{ ad, degerler: satirlar.map((s) => s.toplam) }],
      birim: ucretsiz ? 'adet' : 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('ortak', 'Kazanan ortak', 'metin'),
        sutun('toplam', ad, ucretsiz ? 'metin' : 'tutar'),
      ],
      satirlar: satirlar.map((s): Satir => ({
        ay: s.ay,
        ortak: `${s.kazanan} ortak`,
        toplam: ucretsiz ? `${s.toplam} ay` : s.toplam,
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [kaynak],
  });
}

// ---------------------------------------------------------------------------
// Müşteri özeti
// ---------------------------------------------------------------------------

/**
 * Müşteri listesinin özeti. Kimlik yönetim ekibinde `proje`, ortakta `ortak` olur.
 * Grafik son 12 ayda satın alan yeni müşteri sayısını gösterir.
 */
function musteriOzetiRaporu(b: Baglam, kimlik: string): Rapor | null {
  if (kimlik === 'proje' ? !b.personel : b.personel || kimlik !== 'ortak') return null;
  const gorunen = musteriler.filter((m) => musteriGorebilir(b, m));
  const kodlar = new Set(gorunen.map((m) => m.kod));
  const aylar = aralik(BU_AY, 12);
  const odemeler = new Map<string, number>();
  for (const o of musteriOdemeleri) {
    if (o.iade || !kodlar.has(o.musteri_kodu)) continue;
    const ay = o.tarih.slice(0, 7);
    odemeler.set(ay, (odemeler.get(ay) ?? 0) + o.tutar);
  }
  const yeni = aylar.map((ay) => gorunen.filter((m) => m.satis_tarihi.startsWith(ay)).length);
  const aktif = gorunen.filter((m) => m.durum === 'aktif').length;
  const ayrildi = gorunen.filter((m) => m.durum === 'ayrildi').length;
  const iade = gorunen.filter((m) => m.durum === 'iade').length;
  const odemeToplami = kurus(
    musteriOdemeleri
      .filter((o) => !o.iade && kodlar.has(o.musteri_kodu))
      .reduce((t, o) => t + o.tutar, 0),
  );
  const hakedisToplami = kurus(
    hakedisKayitlari
      .filter(
        (h) =>
          kodlar.has(h.musteri_kodu) &&
          (b.personel ? projesi(h.ortak_kodu) === b.proje : h.ortak_kodu === b.ortakKodu),
      )
      .reduce((t, h) => t + h.hakedis, 0),
  );
  const siz = !b.personel;
  const ciftler: Cift[] = [
    {
      neden: siz
        ? `Bugüne kadar ${gorunen.length} müşteriniz oldu.`
        : `Bugüne kadar projede ${gorunen.length} müşteri oldu.`,
      sonuc: `Bu müşterilerden ${aktif} müşteri şu an aktif.`,
    },
  ];
  if (ayrildi > 0) {
    ciftler.push({
      neden: `${ayrildi} müşteri ayrıldı.`,
      sonuc: 'Ayrılan müşteriden yeni hakediş doğmaz.',
    });
  }
  if (iade > 0) {
    ciftler.push({
      neden: `${iade} müşterinin satışı iade edildi.`,
      sonuc: 'İade edilen ödemenin hakedişi geri alınır.',
    });
  }
  ciftler.push({
    neden: `Müşteriler bugüne kadar toplam ${tutarMetni(odemeToplami)} ödedi.`,
    sonuc: siz
      ? `Bu ödemelerden toplam ${tutarMetni(hakedisToplami)} hakediş kazandınız.`
      : `Bu ödemelerden ortaklara toplam ${tutarMetni(hakedisToplami)} hakediş doğdu.`,
  });
  return rapor('musteri-ozeti', kimlik, {
    baslik: siz ? 'Son 12 ayda müşterileriniz' : 'Son 12 ayda projenin müşterileri',
    ozet_cumlesi: siz
      ? `${gorunen.length} müşterinizden ${aktif} müşteri şu an aktif.`
      : `Projedeki ${gorunen.length} müşteriden ${aktif} müşteri şu an aktif.`,
    grafik: {
      tur: 'cubuk',
      ozet: 'Grafik son 12 ayda her ay kaç yeni müşterinin satın aldığını gösterir.',
      etiketler: aylar.map(ayMetni),
      seriler: [{ ad: 'Yeni müşteri', degerler: yeni }],
      birim: 'adet',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('yeni', 'Yeni müşteri', 'metin'),
        sutun('odeme', 'Müşteri ödemesi', 'tutar'),
      ],
      satirlar: aylar.map((ay, i) => ({
        ay,
        yeni: `${yeni[i] ?? 0} müşteri`,
        odeme: kurus(odemeler.get(ay) ?? 0),
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      {
        tur: 'musteri',
        kimlik,
        surum: null,
        baslik: siz ? 'Müşterileriniz' : 'Projenin müşterileri',
        adres: '/musteriler',
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Ödeme talepleri: ayın talepleri, ödeme kararı, banka aktarımı ve ödeme yılı
// ---------------------------------------------------------------------------

interface TalepAyiSecenekleri {
  ozet?: string;
  /** Rapora ilk sırada eklenen çiftler. */
  oncekiCiftler?: Cift[];
  /** Rapora en sonda eklenen çiftler. */
  sonrakiCiftler?: Cift[];
  /** Rapora ilk sırada eklenen kaynaklar. */
  kaynaklar?: Kaynak[];
}

/**
 * Bir ayın ödeme talepleri durumlarına göre. Ödeme kararı, talep özeti ve banka aktarımı bunu kullanır.
 * Ayda talep yoksa `null` döner.
 */
export function talepAyiRaporu(
  b: Baglam,
  nesne: string,
  kimlik: string,
  ay: string,
  secenek: TalepAyiSecenekleri = {},
): Rapor | null {
  if (!AY_DESENI.test(ay)) return null;
  const talepler = gorunenTalepler(b).filter((t) => t.ay === ay);
  if (talepler.length === 0) return null;
  const durumlar = (['bekliyor', 'onaylandi', 'odendi'] as const)
    .map((durum) => {
      const grup = talepler.filter((t) => t.durum === durum);
      return { durum, sayi: grup.length, tutar: kurus(grup.reduce((t, x) => t + x.tutar, 0)) };
    })
    .filter((d) => d.sayi > 0);
  const ayAdi = ayMetni(ay);
  const toplam = kurus(talepler.reduce((t, x) => t + x.tutar, 0));
  const ciftler: Cift[] = [...(secenek.oncekiCiftler ?? [])];
  const kapanis = ayKapanisiBul(b.proje, ay);
  if (kapanis?.durum === 'odeme_talebi_acildi') {
    ciftler.push({
      neden: `${ayAdi} ay kapanışı tamamlandı.`,
      sonuc: `${talepler.length} ödeme talebi açıldı.`,
      kaynak: kapanisKaynagi(b, ay),
    });
  }
  const belgesiz = talepler.filter((t) => t.belge_durumu === 'bekleniyor').length;
  if (belgesiz > 0) {
    ciftler.push({
      neden: `${belgesiz} ortak henüz faturasını yüklemedi.`,
      sonuc: 'Bu talepler fatura gelmeden onaylanmaz.',
    });
  }
  ciftler.push(...(secenek.sonrakiCiftler ?? []));
  return rapor(nesne, kimlik, {
    baslik: `${ayAdi} ödeme talepleri`,
    ozet_cumlesi:
      secenek.ozet ??
      `${ayAdi} ayındaki ${talepler.length} ödeme talebinin toplamı ${tutarMetni(toplam)}.`,
    grafik: {
      tur: 'halka',
      ozet: `Grafik ${ayAdi} ödeme taleplerinin tutarını durumlarına göre gösterir.`,
      etiketler: durumlar.map((d) => TALEP_DURUM_SOZU[d.durum]),
      seriler: [{ ad: 'Talep tutarı', degerler: durumlar.map((d) => d.tutar) }],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('durum', 'Durum', 'metin'),
        sutun('sayi', 'Talep sayısı', 'metin'),
        sutun('tutar', 'Tutar', 'tutar'),
      ],
      satirlar: durumlar.map((d) => ({
        durum: TALEP_DURUM_SOZU[d.durum],
        sayi: `${d.sayi} talep`,
        tutar: d.tutar,
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      ...(secenek.kaynaklar ?? []),
      {
        tur: 'odeme-talebi',
        kimlik: ay,
        surum: null,
        baslik: `${ayAdi} ödeme talepleri`,
        adres: `/yonetim/odemeler?ay=${ay}`,
      },
    ],
  });
}

/** Ödeme listesinin bankaya aktarımı. Durum talep durumlarından çıkar. */
function aktarimRaporu(b: Baglam, ay: string): Rapor | null {
  const talepler = gorunenTalepler(b).filter((t) => t.ay === ay);
  const odenen = talepler.filter((t) => t.durum === 'odendi').length;
  const onaylanan = talepler.filter((t) => t.durum === 'onaylandi').length;
  const bekleyen = talepler.filter((t) => t.durum === 'bekliyor').length;
  let cift: Cift;
  let ozet: string;
  if (talepler.length > 0 && odenen === talepler.length) {
    cift = { neden: `${odenen} talebin hepsi ödendi.`, sonuc: 'Liste bankaya aktarıldı.' };
    ozet = `${ayMetni(ay)} ödeme listesi bankaya aktarıldı.`;
  } else if (onaylanan > 0) {
    cift = {
      neden: `${onaylanan} talep onaylandı.`,
      sonuc: 'Onaylanan talepler bankaya aktarılıyor.',
    };
    ozet = `${ayMetni(ay)} ödeme listesi bankaya aktarılıyor.`;
  } else {
    cift = { neden: `${bekleyen} talep onay bekliyor.`, sonuc: 'Onaydan sonra aktarım başlar.' };
    ozet = `${ayMetni(ay)} ödeme listesi onay bekliyor.`;
  }
  return talepAyiRaporu(b, 'aktarim', ay, ay, { ozet, sonrakiCiftler: [cift] });
}

/** Bir yılda ödenen talepler, ödeme ayına göre. Ortak yalnız kendi taleplerini görür. */
function odemeYiliRaporu(b: Baglam, kimlik: string): Rapor | null {
  if (!/^[0-9]{4}$/.test(kimlik)) return null;
  const talepler = gorunenTalepler(b).filter((t) => t.odeme_tarihi.startsWith(`${kimlik}-`));
  const odenen = talepler.filter((t) => t.durum === 'odendi');
  if (odenen.length === 0) return null;
  const aylar = [...new Set(odenen.map((t) => t.odeme_tarihi.slice(0, 7)))].sort();
  const satirlar = aylar.map((ay) => {
    const grup = odenen.filter((t) => t.odeme_tarihi.startsWith(ay));
    return { ay, sayi: grup.length, tutar: kurus(grup.reduce((t, x) => t + x.tutar, 0)) };
  });
  const toplam = kurus(odenen.reduce((t, x) => t + x.tutar, 0));
  const siz = !b.personel;
  const ciftler: Cift[] = [
    {
      neden: siz
        ? `${kimlik} yılında ${odenen.length} ödeme talebiniz ödendi.`
        : `${kimlik} yılında ${odenen.length} ödeme talebi ödendi.`,
      sonuc: siz
        ? `Size toplam ${tutarMetni(toplam)} ödendi.`
        : `Ortaklara toplam ${tutarMetni(toplam)} ödendi.`,
    },
  ];
  const enBuyuk = [...satirlar].sort((x, y) => y.tutar - x.tutar)[0];
  if (enBuyuk && satirlar.length > 1) {
    ciftler.push({
      neden: `${ayMetni(enBuyuk.ay)} ayında ${enBuyuk.sayi} talep ödendi.`,
      sonuc: `Bu yılın en büyük ödemesi ${tutarMetni(enBuyuk.tutar)} ile bu ayda yapıldı.`,
    });
  }
  const bekleyen = talepler.filter((t) => t.durum !== 'odendi').length;
  if (bekleyen > 0) {
    ciftler.push({
      neden: `${bekleyen} talep henüz ödenmedi.`,
      sonuc: 'Bu talepler ödenince yılın toplamı artar.',
    });
  }
  return rapor('odeme-yili', kimlik, {
    baslik: `${kimlik} yılında yapılan ödemeler`,
    ozet_cumlesi: siz
      ? `${kimlik} yılında size toplam ${tutarMetni(toplam)} ödendi.`
      : `${kimlik} yılında ortaklara toplam ${tutarMetni(toplam)} ödendi.`,
    grafik: {
      tur: 'cubuk',
      ozet: `Grafik ${kimlik} yılında her ay ödenen tutarı gösterir.`,
      etiketler: aylar.map(ayMetni),
      seriler: [{ ad: 'Ödenen', degerler: satirlar.map((s) => s.tutar) }],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ödeme ayı', 'ay'),
        sutun('sayi', 'Talep sayısı', 'metin'),
        sutun('tutar', 'Ödenen', 'tutar'),
      ],
      satirlar: satirlar.map((s) => ({ ay: s.ay, sayi: `${s.sayi} talep`, tutar: s.tutar })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      {
        tur: 'odeme-talebi',
        kimlik,
        surum: null,
        baslik: siz ? 'Ödemeleriniz' : 'Ödeme talepleri',
        adres: b.personel ? '/yonetim/odemeler' : '/odemeler',
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Kârlılık ayı
// ---------------------------------------------------------------------------

/** Tek ayın kârlılığı. Grafik o ayla biten altı ayı gösterir. */
function karlilikAyiRaporu(b: Baglam, ay: string): Rapor | null {
  if (!AY_DESENI.test(ay)) return null;
  const ilkAy = aylikOzetler.projeler.find((p) => p.proje === b.proje)?.ay ?? BU_AY;
  const hepsi = karlilikAylari(b.proje, ilkAy);
  const secilen = hepsi.find((s) => s.ay === ay);
  if (!secilen) return null;
  const satirlar = hepsi.filter((s) => s.ay <= ay && s.ay > ayEkle(ay, -6));
  const ayAdi = ayMetni(ay);
  const ciftler: Cift[] = [
    {
      neden: `${ayAdi} ayında müşteriler ${tutarMetni(secilen.ciro)} ödedi.`,
      sonuc: `Bu ay ortaklara ${tutarMetni(secilen.ortak_maliyeti)} ödendi.`,
    },
    {
      neden: `Ciroden ortaklara ödenen tutar düşüldü.`,
      sonuc: `Şirkete ${tutarMetni(secilen.sirkete_kalan)} kaldı.`,
    },
  ];
  const onceki = satirlar.at(-2);
  if (onceki) {
    const degisim = degisimCifti(
      { ay: onceki.ay, neden: onceki.ciro, sonuc: onceki.sirkete_kalan },
      { neden: secilen.ciro, sonuc: secilen.sirkete_kalan },
      { neden: 'Ciro', sonuc: 'Şirkete kalan' },
    );
    if (degisim) ciftler.push(degisim);
  }
  return rapor('karlilik-ayi', ay, {
    baslik: `Son ${satirlar.length} ayın kârlılığı`,
    ozet_cumlesi: `${ayAdi} ayında ciroden şirkete ${tutarMetni(secilen.sirkete_kalan)} kaldı.`,
    grafik: {
      tur: 'cubuk',
      ozet: `Grafik ${ayMetni(satirlar[0]?.ay ?? ay)} ile ${ayAdi} arasında ortaklara ödenen tutarı ve şirkete kalan tutarı gösterir.`,
      etiketler: satirlar.map((s) => ayMetni(s.ay)),
      seriler: [
        { ad: 'Ortaklara ödenen', degerler: satirlar.map((s) => s.ortak_maliyeti) },
        { ad: 'Şirkete kalan', degerler: satirlar.map((s) => s.sirkete_kalan) },
      ],
      birim: 'tl',
    },
    tablo: {
      sutunlar: [
        sutun('ay', 'Ay', 'ay'),
        sutun('ciro', 'Ciro', 'tutar'),
        sutun('maliyet', 'Ortaklara ödenen', 'tutar'),
        sutun('kalan', 'Şirkete kalan', 'tutar'),
        sutun('pay', 'Şirketin payı', 'yuzde'),
      ],
      satirlar: satirlar.map((s) => ({
        ay: s.ay,
        ciro: s.ciro,
        maliyet: s.ortak_maliyeti,
        kalan: s.sirkete_kalan,
        pay: oranHesapla(s.sirkete_kalan, s.ciro),
      })),
    },
    neden_sonuc: ciftler,
    kaynaklar: [
      {
        tur: 'karlilik',
        kimlik: `${b.proje}-${ay}`,
        surum: null,
        baslik: 'Kârlılık raporu',
        adres: '/yonetim/karlilik',
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Giriş
// ---------------------------------------------------------------------------

/** Bu dosyanın raporladığı türler. Değer doğruysa türü yalnız yönetim ekibi açar. */
export const KAYIT_RAPORLARI: Readonly<Record<string, boolean>> = {
  baglanti: false,
  'huni-adimi': false,
  'belge-eslesmesi': false,
  belge: false,
  'vergi-profili': false,
  'musteri-ozeti': false,
  'odeme-yili': false,
  'odeme-ozeti': true,
  aktarim: true,
  'karlilik-ayi': true,
};

/** Kayıt raporunu kurar. Tür bu dosyada yoksa ya da kayıt görülemiyorsa `null` döner. */
export function kayitRaporu(b: Baglam, nesne: string, kimlik: string): Rapor | null {
  switch (nesne) {
    case 'baglanti':
      return baglantiRaporu(b, kimlik);
    case 'huni-adimi':
      return huniAdimiRaporu(b, kimlik);
    case 'belge-eslesmesi':
    case 'belge':
      return belgeRaporu(b, nesne, kimlik);
    case 'vergi-profili':
      return vergiProfiliRaporu(b, kimlik);
    case 'musteri-ozeti':
      return musteriOzetiRaporu(b, kimlik);
    case 'odeme-yili':
      return odemeYiliRaporu(b, kimlik);
    case 'odeme-ozeti':
      return talepAyiRaporu(b, 'odeme-ozeti', kimlik, kimlik);
    case 'aktarim':
      return aktarimRaporu(b, kimlik);
    case 'karlilik-ayi':
      return karlilikAyiRaporu(b, kimlik);
    default:
      return null;
  }
}
