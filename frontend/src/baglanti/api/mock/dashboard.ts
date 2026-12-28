/**
 * Dashboard sayfasının örnek uçları: çerçeve, ana rakamlar, grafikler ve hakediş bölümü.
 *
 * Örnek API sunucu gibi davranır:
 * - Sayfa "İş nasıl gidiyor?" sorusuna cevap verir. Bütün rakamları ve cümleleri sunucu yazar.
 * - Dönem bugünde biter. Önceki dönem, bir önceki haftanın, ayın ya da çeyreğin aynı gün sayısıdır.
 * - Rakamlar öteki örnek uçlarla aynı depodan okunur. Böylece sayılar listelerle aynıdır.
 * - Ortak ve ağ lideri yalnız kendi kayıtlarından hesaplanan rakamları görür.
 * - Sahip ve operasyon projenin rakamlarını görür. Muhasebe yalnız para rakamlarını görür.
 * - Müşteri desteği yalnız destek rakamlarını ve kendi işlerini görür. Satış tutarı görmez.
 * - Proje oturumdan gelir. Başka projenin kaydı hiçbir rakamda yer almaz.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayEkle, ayinSonGunu, ayMetni, haftaGunluTarih, tutarMetni } from './bicim';
import {
  bag,
  fazlasiCumlesi,
  gunFarki,
  kararSatirlari,
  kazancCumlesi,
  sozlesmeSatiri,
} from './bugun';
import {
  acikMi,
  crmDeposu,
  gorunenFirsatlar,
  gorunenGorevler,
  kullaniciKimligi,
  ortakAdi,
} from './crm';
import { cozumBitisi, gorunenTalepler as gorunenDestekTalepleri } from './crmDestek';
import { SIMDI } from './crmDestekVeri';
import { ASAMALAR, KAYIP_NEDENLERI, type FirsatKaydi } from './crmVeri';
import { gorunenTalepler as gorunenOdemeTalepleri } from './odemeler';
import { ortakOzeti, yonetimOzeti } from './ozet';
import type { Rol, Sema } from './tipler';
import { meta, musteriHaritasi, musteriOdemeleri } from './veri';
import { API, baglamAl, BU_AY, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Donem = Sema<'DashboardDonemi'>;
type Gosterge = Sema<'DashboardGostergesi'>;
type Degisim = Sema<'DashboardDegisimi'>;
type Grafik = Sema<'DashboardGrafigi'>;
type GrafikKimligi = Sema<'DashboardGrafikKimligi'>;
type Baglanti = Sema<'SayfaBaglantisi'>;

const BUGUN = meta.bugun;
const SIMDI_MS = Date.parse(SIMDI);
const GUN = 24 * 60 * 60_000;
const DAKIKA = 60_000;
/** Bekleyen kararlardan en çok kaçı döner. */
const KARAR_SINIRI = 5;

const DONEMLER: readonly { kod: Donem; ad: string }[] = [
  { kod: 'bu-hafta', ad: 'Bu hafta' },
  { kod: 'bu-ay', ad: 'Bu ay' },
  { kod: 'bu-ceyrek', ad: 'Bu çeyrek' },
];

const SATIS_ROLLERI: readonly Rol[] = ['sahip', 'operasyon', 'ag-lideri', 'ortak'];
/** Başkalarının satışını görebilen roller. */
const EKIP_GOREN_ROLLER: readonly Rol[] = ['sahip', 'operasyon'];
const PARA_GOREN_PERSONEL: readonly Rol[] = ['sahip', 'muhasebe'];
const satisRoluMu = (b: Baglam) => SATIS_ROLLERI.includes(b.rol);
const destekMi = (b: Baglam) => b.rol === 'destek';
const ortakMi = (b: Baglam) => !b.personel;

const GRAFIK_BASLIKLARI: Record<GrafikKimligi, string> = {
  huni: 'Satış hunisi',
  zaman: 'Adaylar ve kazanılan fırsatlar',
  temsilciler: 'Temsilciye göre satış',
  talepler: 'Duruma göre destek talepleri',
  'kayip-nedenleri': 'Kayıp nedenleri',
};

function rolunGrafikleri(b: Baglam): GrafikKimligi[] {
  // Öteki grafikler satış tutarı ve satış sayısı taşır.
  if (destekMi(b)) return ['talepler'];
  if (!satisRoluMu(b)) return [];
  const hepsi: GrafikKimligi[] = ['huni', 'zaman', 'temsilciler', 'talepler', 'kayip-nedenleri'];
  return hepsi.filter((g) => g !== 'temsilciler' || EKIP_GOREN_ROLLER.includes(b.rol));
}

const hakedisGorur = (b: Baglam) => ortakMi(b) || PARA_GOREN_PERSONEL.includes(b.rol);

// ---------------------------------------------------------------------------
// Dönem
// ---------------------------------------------------------------------------

interface Aralik {
  bas: string;
  bit: string;
}

interface DonemBilgisi {
  kod: Donem;
  ad: string;
  simdi: Aralik;
  onceki: Aralik;
  /** Örnek: "Geçen ayın ilk 18 günü". */
  oncekiAd: string;
}

function gunEkle(gun: string, n: number): string {
  return new Date(Date.parse(`${gun}T00:00:00Z`) + n * GUN).toISOString().slice(0, 10);
}

const icinde = (gun: string, a: Aralik) => gun >= a.bas && gun <= a.bit;

/** Dönemin ve önceki dönemin gün aralıkları. Önceki dönem aynı gün sayısındadır. */
function donemBilgisi(kod: Donem): DonemBilgisi {
  const ad = DONEMLER.find((d) => d.kod === kod)?.ad ?? '';
  let bas: string;
  let oncekiBas: string;
  let birim: string;
  if (kod === 'bu-hafta') {
    const haftaGunu = new Date(`${BUGUN}T00:00:00Z`).getUTCDay();
    bas = gunEkle(BUGUN, -((haftaGunu + 6) % 7));
    oncekiBas = gunEkle(bas, -7);
    birim = 'haftanın';
  } else if (kod === 'bu-ay') {
    bas = `${BU_AY}-01`;
    oncekiBas = `${ayEkle(BU_AY, -1)}-01`;
    birim = 'ayın';
  } else {
    const ayNo = Number(BU_AY.slice(5));
    const ceyrekAyi = ayEkle(BU_AY, -((ayNo - 1) % 3));
    bas = `${ceyrekAyi}-01`;
    oncekiBas = `${ayEkle(ceyrekAyi, -3)}-01`;
    birim = 'çeyreğin';
  }
  const gunSayisi = gunFarki(bas, BUGUN) + 1;
  // Önceki dönem kendi sınırını aşmaz. Örnek: 31 çeken ayın 31. günü 30 çeken ayda yoktur.
  const oncekiSon = gunEkle(bas, -1);
  const oncekiBit = gunEkle(oncekiBas, gunSayisi - 1);
  return {
    kod,
    ad,
    simdi: { bas, bit: BUGUN },
    onceki: { bas: oncekiBas, bit: oncekiBit < oncekiSon ? oncekiBit : oncekiSon },
    oncekiAd: `Geçen ${birim} ilk ${gunSayisi} günü`,
  };
}

function donemOku(adres: string): DonemBilgisi | null {
  const deger = new URL(adres).searchParams.get('donem') ?? 'bu-ay';
  const donem = DONEMLER.find((d) => d.kod === deger);
  return donem ? donemBilgisi(donem.kod) : null;
}

const DONEM_GECERSIZ = () =>
  hata(400, 'donem-gecersiz', 'Dönem bu-hafta, bu-ay ya da bu-ceyrek olmalı.');

// ---------------------------------------------------------------------------
// Veri okuma
// ---------------------------------------------------------------------------

const adaylar = (b: Baglam) =>
  satisRoluMu(b) ? crmDeposu().adaylar.filter((a) => gorebilir(b, a.sahip_kodu)) : [];
const firsatlar = (b: Baglam) => (satisRoluMu(b) ? gorunenFirsatlar(b) : []);
const talepler = (b: Baglam) => (satisRoluMu(b) || destekMi(b) ? gorunenDestekTalepleri(b) : []);

const toplam = (liste: readonly FirsatKaydi[]) =>
  Math.round(liste.reduce((t, f) => t + f.tutar, 0) * 100) / 100;

/**
 * Fırsatın kapandığı gün: "Kazanıldı" ya da "Kaybedildi" aşamasına geçtiği gün.
 * Geçiş kaydı yoksa beklenen kapanış günü kullanılır.
 */
function kapanisGunu(f: FirsatKaydi): string {
  const gecis = crmDeposu()
    .hareketler.filter((h) => h.kayit_turu === 'firsat' && h.kayit_kodu === f.kod && h.asama)
    .filter((h) => h.ek === 'Kazanıldı' || h.ek === 'Kaybedildi')
    .map((h) => h.tarih)
    .sort()
    .at(-1);
  return gecis ?? f.beklenen_kapanis ?? f.kayit_tarihi;
}

const kapananlar = (b: Baglam, asama: 'kazanildi' | 'kaybedildi', a: Aralik) =>
  firsatlar(b).filter((f) => f.asama === asama && icinde(kapanisGunu(f), a));

function gonderilenTeklifler(b: Baglam, a: Aralik) {
  const gorunen = new Set(firsatlar(b).map((f) => f.kod));
  return crmDeposu().teklifler.filter(
    (t) => gorunen.has(t.firsat_kodu) && t.durum !== 'taslak' && icinde(t.olusturma_tarihi, a),
  );
}

/** Dönemde açılan taleplerin ortalama ilk yanıt süresi, dakika. Yanıtlanan talep yoksa `null`. */
function ilkYanitDakikasi(b: Baglam, a: Aralik): number | null {
  const mesajlar = crmDeposu().talepMesajlari;
  const sureler = talepler(b)
    .filter((t) => icinde(t.acilis_zamani.slice(0, 10), a))
    .flatMap((t) => {
      const ilk = mesajlar
        .filter((m) => m.talep_kodu === t.kod && m.tur === 'yanit')
        .map((m) => m.zaman)
        .sort()[0];
      return ilk ? [(Date.parse(ilk) - Date.parse(t.acilis_zamani)) / DAKIKA] : [];
    });
  if (sureler.length === 0) return null;
  return Math.round(sureler.reduce((t, s) => t + s, 0) / sureler.length);
}

/** Projenin dönemdeki tahsilatı: müşteri ödemelerinin toplamı. İade sayılmaz. */
function tahsilat(b: Baglam, a: Aralik): number {
  const tutar = musteriOdemeleri
    .filter((o) => !o.iade && icinde(o.tarih, a))
    .filter((o) => musteriHaritasi.get(o.musteri_kodu)?.proje === b.proje)
    .reduce((t, o) => t + o.tutar, 0);
  return Math.round(tutar * 100) / 100;
}

// ---------------------------------------------------------------------------
// Değişim
// ---------------------------------------------------------------------------

/** Süreyi yalın yazar: "45 dakika", "2 saat", "2 saat 30 dakika". */
function sureMetni(dakika: number): string {
  const saat = Math.floor(dakika / 60);
  const kalan = Math.round(dakika % 60);
  if (saat === 0) return `${kalan} dakika`;
  return kalan === 0 ? `${saat} saat` : `${saat} saat ${kalan} dakika`;
}

type Birim = 'adet' | 'tutar' | 'puan' | 'sure';

/**
 * Rakamın önceki döneme göre değişimi. `iyiYon` iş için iyi olan yöndür.
 * Örnek: ilk yanıt süresinin azalması iyidir.
 */
function degisim(
  simdi: number | null,
  once: number | null,
  birim: Birim,
  iyiYon: 'artti' | 'azaldi',
  cumle: string,
): Degisim {
  if (simdi === null || once === null) {
    return { yon: 'yok', ton: 'notr', metin: 'Karşılaştırma yok', cumle };
  }
  const fark = simdi - once;
  if (fark === 0) return { yon: 'ayni', ton: 'notr', metin: 'Değişmedi', cumle };
  const yon = fark > 0 ? 'artti' : 'azaldi';
  const mutlak = Math.abs(fark);
  let metin: string;
  if (birim === 'adet') metin = `${mutlak} ${fark > 0 ? 'fazla' : 'az'}`;
  else if (birim === 'puan') metin = `${mutlak} puan ${fark > 0 ? 'arttı' : 'azaldı'}`;
  else if (birim === 'sure') metin = `${sureMetni(mutlak)} ${fark > 0 ? 'uzadı' : 'kısaldı'}`;
  else if (once === 0) metin = 'Önceki dönemde yoktu';
  else metin = `%${Math.round((mutlak / once) * 100)} ${fark > 0 ? 'arttı' : 'azaldı'}`;
  return { yon, ton: yon === iyiYon ? 'iyi' : 'kotu', metin, cumle };
}

// ---------------------------------------------------------------------------
// Ana rakamlar
// ---------------------------------------------------------------------------

function satisGostergeleri(b: Baglam, d: DonemBilgisi): Gosterge[] {
  const once = `${d.oncekiAd}nde`;

  const yeni = adaylar(b).filter((a) => icinde(a.kayit_tarihi, d.simdi)).length;
  const yeniOnce = adaylar(b).filter((a) => icinde(a.kayit_tarihi, d.onceki)).length;

  const kazanilan = kapananlar(b, 'kazanildi', d.simdi);
  const kaybedilen = kapananlar(b, 'kaybedildi', d.simdi);
  const kapanan = kazanilan.length + kaybedilen.length;
  const kazanilanOnce = kapananlar(b, 'kazanildi', d.onceki);
  const kapananOnce = kazanilanOnce.length + kapananlar(b, 'kaybedildi', d.onceki).length;
  const oran = kapanan > 0 ? Math.round((kazanilan.length / kapanan) * 100) : null;
  const oranOnce = kapananOnce > 0 ? Math.round((kazanilanOnce.length / kapananOnce) * 100) : null;

  const acik = firsatlar(b).filter(acikMi);
  const teklifler = gonderilenTeklifler(b, d.simdi);
  const kabul = teklifler.filter((t) => t.durum === 'kabul').length;
  const teklifOnce = gonderilenTeklifler(b, d.onceki).length;

  return [
    {
      anahtar: 'yeni-aday',
      baslik: 'Yeni aday',
      deger_metni: String(yeni),
      cumle: yeni > 0 ? `${d.ad} ${yeni} yeni aday geldi.` : `${d.ad} yeni aday gelmedi.`,
      degisim: degisim(
        yeni,
        yeniOnce,
        'adet',
        'artti',
        yeniOnce > 0 ? `${once} ${yeniOnce} aday gelmişti.` : `${once} aday gelmemişti.`,
      ),
      baglanti: bag('Adayları açın', 'crm-adaylar'),
    },
    {
      anahtar: 'donusum',
      baslik: 'Kapanan fırsatları kazanma oranı',
      deger_metni: oran === null ? 'Veri yok' : `%${oran}`,
      cumle:
        oran === null
          ? `${d.ad} kapanan fırsat yok.`
          : `${d.ad} kapanan ${kapanan} fırsatın ${kazanilan.length} tanesi kazanıldı.`,
      degisim: degisim(
        oran,
        oranOnce,
        'puan',
        'artti',
        oranOnce === null ? `${once} kapanan fırsat yoktu.` : `${once} oran %${oranOnce} idi.`,
      ),
      baglanti: bag('Satış raporunu açın', 'crm-raporlar'),
    },
    {
      anahtar: 'acik-hat',
      baslik: 'Açık fırsat değeri',
      deger_metni: tutarMetni(toplam(acik)),
      cumle:
        acik.length > 0
          ? `${acik.length} açık fırsatın toplam değeri ${tutarMetni(toplam(acik))}.`
          : 'Açık fırsat yok.',
      degisim: null,
      baglanti: bag('Fırsatları açın', 'crm-firsatlar'),
    },
    {
      anahtar: 'kazanilan',
      baslik: 'Kazanılan satış',
      deger_metni: tutarMetni(toplam(kazanilan)),
      cumle:
        kazanilan.length > 0
          ? `${d.ad} ${kazanilan.length} fırsat kazanıldı.`
          : `${d.ad} kazanılan fırsat yok.`,
      degisim: degisim(
        toplam(kazanilan),
        toplam(kazanilanOnce),
        'tutar',
        'artti',
        kazanilanOnce.length > 0
          ? `${once} ${tutarMetni(toplam(kazanilanOnce))} satış kazanılmıştı.`
          : `${once} kazanılan fırsat yoktu.`,
      ),
      baglanti: bag('Satış raporunu açın', 'crm-raporlar'),
    },
    {
      anahtar: 'teklif',
      baslik: 'Gönderilen teklif',
      deger_metni: String(teklifler.length),
      cumle:
        teklifler.length === 0
          ? `${d.ad} gönderilen teklif yok.`
          : `${d.ad} ${teklifler.length} teklif gönderildi. ${
              kabul > 0 ? `${kabul} teklif kabul edildi.` : 'Kabul edilen teklif yok.'
            }`,
      degisim: degisim(
        teklifler.length,
        teklifOnce,
        'adet',
        'artti',
        teklifOnce > 0
          ? `${once} ${teklifOnce} teklif gönderilmişti.`
          : `${once} teklif gönderilmemişti.`,
      ),
      baglanti: bag('Fırsatları açın', 'crm-firsatlar'),
    },
  ];
}

function destekGostergeleri(b: Baglam, d: DonemBilgisi): Gosterge[] {
  const once = `${d.oncekiAd}nde`;
  const acikTalepler = talepler(b).filter((t) => cozumBitisi(t) !== null);
  const suresinde = acikTalepler.filter((t) => (cozumBitisi(t) ?? 0) >= SIMDI_MS).length;
  const uyum = acikTalepler.length > 0 ? Math.round((suresinde / acikTalepler.length) * 100) : null;

  const yanit = ilkYanitDakikasi(b, d.simdi);
  const yanitOnce = ilkYanitDakikasi(b, d.onceki);

  return [
    {
      anahtar: 'acik-talep',
      baslik: 'Açık destek talebi',
      deger_metni: String(acikTalepler.length),
      cumle:
        uyum === null
          ? 'Açık destek talebi yok.'
          : `${acikTalepler.length} açık talebin ${suresinde} tanesi süresinde. Süreye uyum %${uyum}.`,
      degisim: null,
      baglanti: bag('Destek taleplerini açın', 'crm-destek'),
    },
    {
      anahtar: 'ilk-yanit',
      baslik: 'İlk yanıt süresi',
      deger_metni: yanit === null ? 'Veri yok' : sureMetni(yanit),
      cumle:
        yanit === null
          ? `${d.ad} yanıtlanan destek talebi yok.`
          : `${d.ad} açılan taleplere ortalama ${sureMetni(yanit)} içinde ilk yanıt verildi.`,
      degisim: degisim(
        yanit,
        yanitOnce,
        'sure',
        'azaldi',
        yanitOnce === null
          ? `${once} yanıtlanan talep yoktu.`
          : `${once} ortalama ${sureMetni(yanitOnce)} idi.`,
      ),
      baglanti: bag('Destek raporunu açın', 'crm-destek-rapor'),
    },
  ];
}

/** Müşteri desteğinin kendi işleri: üzerindeki açık talepler ve günü gelen görevleri. */
function kendiIsGostergeleri(b: Baglam): Gosterge[] {
  const ben = kullaniciKimligi(b);
  const acik = talepler(b).filter((t) => cozumBitisi(t) !== null);
  const kendi = acik.filter((t) => t.sorumlu_kodu === ben).length;
  const sorumlusuz = acik.filter((t) => t.sorumlu_kodu === null).length;
  const gorevler = gorunenGorevler(b).filter((g) => g.durum === 'acik' && g.ekleyen === ben);
  const geciken = gorevler.filter((g) => g.bitis_tarihi < BUGUN).length;
  const bugunku = gorevler.filter((g) => g.bitis_tarihi === BUGUN).length;
  return [
    {
      anahtar: 'kendi-talep',
      baslik: 'Üzerinizdeki talepler',
      deger_metni: String(kendi),
      cumle: [
        kendi > 0 ? `Üzerinizde ${kendi} açık talep var.` : 'Üzerinizde açık talep yok.',
        sorumlusuz > 0 ? `Sorumlusu olmayan ${sorumlusuz} talep var.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      degisim: null,
      baglanti: bag('Taleplerinizi açın', 'crm-destek', {}, { kapsam: 'benim' }),
    },
    {
      anahtar: 'kendi-gorev',
      baslik: 'Günü gelen görevleriniz',
      deger_metni: String(geciken + bugunku),
      cumle:
        [
          geciken > 0 ? `${geciken} görev gecikti.` : '',
          bugunku > 0 ? `${bugunku} görev bugün.` : '',
        ]
          .filter(Boolean)
          .join(' ') || 'Bugün yapılacak göreviniz yok.',
      degisim: null,
      baglanti: bag('Görevleri açın', 'crm-gorevler'),
    },
  ];
}

function tahsilatGostergesi(b: Baglam, d: DonemBilgisi): Gosterge {
  const simdi = tahsilat(b, d.simdi);
  const once = tahsilat(b, d.onceki);
  return {
    anahtar: 'tahsilat',
    baslik: 'Tahsilat',
    deger_metni: tutarMetni(simdi),
    cumle: `${d.ad} müşterilerden ${tutarMetni(simdi)} tahsil edildi.`,
    degisim: degisim(
      simdi,
      once,
      'tutar',
      'artti',
      `${d.oncekiAd}nde ${tutarMetni(once)} tahsil edilmişti.`,
    ),
    baglanti: bag('Karlılığı açın', 'yonetim-karlilik'),
  };
}

/** Hakediş ay ay hesaplanır. Bu yüzden rakam dönemin bittiği ayı gösterir ve karşılaştırması yoktur. */
function odenecekGostergesi(b: Baglam): Gosterge {
  const odenecek = yonetimOzeti(b).ortaklara_odenecek ?? 0;
  return {
    anahtar: 'hakedis',
    baslik: 'Ortaklara ödenecek',
    deger_metni: tutarMetni(odenecek),
    cumle: `${ayMetni(BU_AY)} için ortaklara ${tutarMetni(odenecek)} ödenecek.`,
    degisim: null,
    baglanti: bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: BU_AY }),
  };
}

function bekleyenOdemeGostergesi(b: Baglam): Gosterge {
  const bekleyen = gorunenOdemeTalepleri(b).filter((t) => t.durum !== 'odendi');
  const tutar = Math.round(bekleyen.reduce((t, x) => t + x.tutar, 0) * 100) / 100;
  return {
    anahtar: 'bekleyen-odeme',
    baslik: 'Bekleyen ödeme',
    deger_metni: tutarMetni(tutar),
    cumle:
      bekleyen.length > 0
        ? `${bekleyen.length} ödeme talebi ödenmeyi bekliyor.`
        : 'Ödenmeyi bekleyen talep yok.',
    degisim: null,
    // Rakam bütün ayların ödenmemiş taleplerini sayar. Bu yüzden bağlantı ay süzgeci taşımaz.
    baglanti: bag('Ödeme taleplerini açın', 'yonetim-odemeler'),
  };
}

/** Mevcut müşteri tutar görmez. Değer ücretsiz ay sayısıdır. */
function kazancDegeri(ozet: Sema<'OrtakOzeti'>): string {
  return ozet.odeme_bicimi === 'ucretsiz_kullanim'
    ? `${ozet.ucretsiz_kullanim?.bu_ay_ucretsiz_ay ?? 0} ücretsiz ay`
    : tutarMetni(ozet.bu_ay_hakedis);
}

function kazancGostergesi(ortakKodu: string): Gosterge {
  const ozet = ortakOzeti(ortakKodu);
  return {
    anahtar: 'kazanc',
    baslik: 'Kazancınız',
    deger_metni: kazancDegeri(ozet),
    cumle: kazancCumlesi(ozet).cumle,
    degisim: null,
    baglanti: bag('Ayın hakedişini açın', 'hakedis-ay', { ay: BU_AY }),
  };
}

function gostergeler(b: Baglam, d: DonemBilgisi): Gosterge[] {
  if (destekMi(b)) return [...destekGostergeleri(b, d), ...kendiIsGostergeleri(b)];
  const liste: Gosterge[] = satisRoluMu(b)
    ? [...satisGostergeleri(b, d), ...destekGostergeleri(b, d)]
    : [];
  if (PARA_GOREN_PERSONEL.includes(b.rol)) {
    liste.push(tahsilatGostergesi(b, d), odenecekGostergesi(b));
  }
  if (b.rol === 'muhasebe') liste.push(bekleyenOdemeGostergesi(b));
  if (ortakMi(b) && b.ortakKodu) liste.push(kazancGostergesi(b.ortakKodu));
  return liste;
}

// ---------------------------------------------------------------------------
// Grafikler
// ---------------------------------------------------------------------------

function grafik(
  kimlik: string,
  baslik: string,
  tur: Grafik['tur'],
  alanlar: Pick<Grafik, 'ozet' | 'kategoriler' | 'seriler' | 'tablo'> & {
    baglanti?: Baglanti | null;
  },
): Grafik {
  return { kimlik, baslik, tur, bos_cumle: null, baglanti: null, ...alanlar };
}

function bosGrafik(
  kimlik: string,
  baslik: string,
  tur: Grafik['tur'],
  cumle: string,
  sutunlar: string[],
  baglanti: Baglanti | null,
): Grafik {
  return {
    kimlik,
    baslik,
    tur,
    ozet: cumle,
    kategoriler: [],
    seriler: [],
    tablo: { sutunlar, satirlar: [] },
    bos_cumle: cumle,
    baglanti,
  };
}

function huniGrafigi(b: Baglam): Grafik {
  const acik = firsatlar(b).filter(acikMi);
  const sutunlar = ['Aşama', 'Fırsat sayısı', 'Toplam tutar'];
  const baglanti = bag('Fırsatları açın', 'crm-firsatlar');
  if (acik.length === 0) {
    return bosGrafik(
      'huni',
      GRAFIK_BASLIKLARI.huni,
      'huni',
      'Açık fırsat yok.',
      sutunlar,
      baglanti,
    );
  }
  const asamalar = ASAMALAR.filter((a) => a.acik).map((a) => {
    const icindekiler = acik.filter((f) => f.asama === a.kod);
    return { kod: a.kod, ad: a.ad, adet: icindekiler.length, tutar: toplam(icindekiler) };
  });
  const enCok = [...asamalar].sort((x, y) => y.adet - x.adet)[0];
  return grafik('huni', GRAFIK_BASLIKLARI.huni, 'huni', {
    ozet: `${acik.length} açık fırsatın toplam değeri ${tutarMetni(toplam(acik))}. En çok fırsat ${enCok?.ad ?? ''} aşamasında.`,
    kategoriler: asamalar.map((a) => a.ad),
    seriler: [{ ad: 'Fırsat sayısı', degerler: asamalar.map((a) => a.adet) }],
    tablo: {
      sutunlar,
      satirlar: asamalar.map((a) => ({
        anahtar: a.kod,
        hucreler: [a.ad, String(a.adet), tutarMetni(a.tutar)],
      })),
    },
    baglanti,
  });
}

/** "16 Kasım 2026 Pazartesi" yazımından günü ve ayı alır: "16 Kasım". */
const gunVeAy = (gun: string) => haftaGunluTarih(gun).split(' ').slice(0, 2).join(' ');

/** Dönemi grafiğin parçalarına böler: haftada gün, ayda yedi gün, çeyrekte ay. */
function zamanParcalari(d: DonemBilgisi): { ad: string; aralik: Aralik }[] {
  const { bas, bit } = d.simdi;
  if (d.kod === 'bu-hafta') {
    const gunler = Array.from({ length: gunFarki(bas, bit) + 1 }, (_, i) => gunEkle(bas, i));
    return gunler.map((gun) => ({ ad: gunVeAy(gun), aralik: { bas: gun, bit: gun } }));
  }
  if (d.kod === 'bu-ay') {
    const parcalar: { ad: string; aralik: Aralik }[] = [];
    for (let ilk = bas; ilk <= bit; ilk = gunEkle(ilk, 7)) {
      const altinci = gunEkle(ilk, 6);
      const son = altinci < bit ? altinci : bit;
      const ayAdi = gunVeAy(ilk).split(' ')[1] ?? '';
      parcalar.push({
        ad: `${Number(ilk.slice(8))}–${Number(son.slice(8))} ${ayAdi}`,
        aralik: { bas: ilk, bit: son },
      });
    }
    return parcalar;
  }
  const parcalar: { ad: string; aralik: Aralik }[] = [];
  for (let ay = bas.slice(0, 7); ay <= bit.slice(0, 7); ay = ayEkle(ay, 1)) {
    const son = ayinSonGunu(ay);
    parcalar.push({ ad: ayMetni(ay), aralik: { bas: `${ay}-01`, bit: son < bit ? son : bit } });
  }
  return parcalar;
}

/** Dönemin özet cümlesi: gelen aday ve kazanılan fırsat. Sıfır sayı yazılmaz, yokluk söylenir. */
function donemCumlesi(d: DonemBilgisi, aday: number, kazanilan: number): string {
  const ilk = aday > 0 ? `${aday} yeni aday geldi` : 'yeni aday gelmedi';
  const ikinci = kazanilan > 0 ? `${kazanilan} fırsat kazanıldı` : 'fırsat kazanılmadı';
  return `${d.ad} ${ilk} ve ${ikinci}.`;
}

function zamanGrafigi(b: Baglam, d: DonemBilgisi): Grafik {
  const sutunlar = ['Dönem', 'Yeni aday', 'Kazanılan fırsat'];
  const baglanti = bag('Adayları açın', 'crm-adaylar');
  const parcalar = zamanParcalari(d).map((p) => ({
    ad: p.ad,
    aday: adaylar(b).filter((a) => icinde(a.kayit_tarihi, p.aralik)).length,
    kazanilan: kapananlar(b, 'kazanildi', p.aralik).length,
  }));
  const aday = parcalar.reduce((t, p) => t + p.aday, 0);
  const kazanilan = parcalar.reduce((t, p) => t + p.kazanilan, 0);
  if (aday + kazanilan === 0) {
    const cumle = donemCumlesi(d, 0, 0);
    return bosGrafik('zaman', GRAFIK_BASLIKLARI.zaman, 'cizgi', cumle, sutunlar, baglanti);
  }
  return grafik('zaman', GRAFIK_BASLIKLARI.zaman, 'cizgi', {
    ozet: donemCumlesi(d, aday, kazanilan),
    kategoriler: parcalar.map((p) => p.ad),
    seriler: [
      { ad: 'Yeni aday', degerler: parcalar.map((p) => p.aday) },
      { ad: 'Kazanılan fırsat', degerler: parcalar.map((p) => p.kazanilan) },
    ],
    tablo: {
      sutunlar,
      satirlar: parcalar.map((p) => ({
        anahtar: p.ad,
        hucreler: [p.ad, String(p.aday), String(p.kazanilan)],
      })),
    },
    baglanti,
  });
}

function temsilciGrafigi(b: Baglam, d: DonemBilgisi): Grafik {
  const sutunlar = ['Temsilci', 'Kazanılan fırsat', 'Kazanılan tutar', 'Açık fırsat'];
  const baglanti = bag('Satış raporunu açın', 'crm-raporlar');
  const baslik = GRAFIK_BASLIKLARI.temsilciler;
  const hepsi = firsatlar(b);
  const kazanilan = kapananlar(b, 'kazanildi', d.simdi);
  const satirlar = [...new Set(hepsi.map((f) => f.sahip_kodu))]
    .map((kod) => {
      const kendi = kazanilan.filter((f) => f.sahip_kodu === kod);
      return {
        kod,
        ad: ortakAdi(kod),
        adet: kendi.length,
        tutar: toplam(kendi),
        acik: hepsi.filter((f) => f.sahip_kodu === kod && acikMi(f)).length,
      };
    })
    .sort((x, y) => y.tutar - x.tutar || x.ad.localeCompare(y.ad, 'tr'));
  if (satirlar.length === 0) {
    return bosGrafik(
      'temsilciler',
      baslik,
      'cubuk',
      'Fırsatı olan temsilci yok.',
      sutunlar,
      baglanti,
    );
  }
  const tablo = {
    sutunlar,
    satirlar: satirlar.map((s) => ({
      anahtar: s.kod,
      hucreler: [s.ad, String(s.adet), tutarMetni(s.tutar), String(s.acik)],
    })),
  };
  const ilk = satirlar[0];
  if (!ilk || ilk.tutar === 0) {
    // Kazanılan satış yoksa çubuk çizilmez. Tablo açık fırsat sayılarını yine gösterir.
    const cumle = `${d.ad} kazanılan fırsat yok.`;
    return { ...bosGrafik('temsilciler', baslik, 'cubuk', cumle, sutunlar, baglanti), tablo };
  }
  return grafik('temsilciler', baslik, 'cubuk', {
    ozet: `${d.ad} en çok satışı ${ilk.ad} yaptı. Tutar ${tutarMetni(ilk.tutar)}.`,
    kategoriler: satirlar.map((s) => s.ad),
    seriler: [{ ad: 'Kazanılan tutar', degerler: satirlar.map((s) => s.tutar) }],
    tablo,
    baglanti,
  });
}

const TALEP_DURUMLARI: readonly [Sema<'CrmTalepDurumu'>, string][] = [
  ['acik', 'Açık'],
  ['yanitlandi', 'Yanıtlandı'],
  ['beklemede', 'Beklemede'],
  ['cozuldu', 'Çözüldü'],
  ['kapali', 'Kapalı'],
];

function talepGrafigi(b: Baglam, d: DonemBilgisi): Grafik {
  const sutunlar = ['Durum', 'Talep sayısı'];
  const baglanti = bag('Destek taleplerini açın', 'crm-destek');
  const baslik = GRAFIK_BASLIKLARI.talepler;
  const acilan = talepler(b).filter((t) => icinde(t.acilis_zamani.slice(0, 10), d.simdi));
  if (acilan.length === 0) {
    const cumle = 'Bu dönemde açılan destek talebi yok.';
    return bosGrafik('talepler', baslik, 'halka', cumle, sutunlar, baglanti);
  }
  const durumlar = TALEP_DURUMLARI.map(([kod, ad]) => ({
    kod,
    ad,
    adet: acilan.filter((t) => t.durum === kod).length,
  })).filter((x) => x.adet > 0);
  const surenler = acilan.filter((t) => cozumBitisi(t) !== null).length;
  return grafik('talepler', baslik, 'halka', {
    ozet: `${d.ad} ${acilan.length} destek talebi açıldı. ${surenler} talep hâlâ sürüyor.`,
    kategoriler: durumlar.map((x) => x.ad),
    seriler: [{ ad: 'Talep sayısı', degerler: durumlar.map((x) => x.adet) }],
    tablo: {
      sutunlar,
      satirlar: durumlar.map((x) => ({ anahtar: x.kod, hucreler: [x.ad, String(x.adet)] })),
    },
    baglanti,
  });
}

function kayipGrafigi(b: Baglam, d: DonemBilgisi): Grafik {
  const sutunlar = ['Neden', 'Fırsat sayısı', 'Tutar'];
  const baglanti = bag('Satış raporunu açın', 'crm-raporlar');
  const baslik = GRAFIK_BASLIKLARI['kayip-nedenleri'];
  const kaybedilen = kapananlar(b, 'kaybedildi', d.simdi);
  if (kaybedilen.length === 0) {
    const cumle = 'Bu dönemde kaybedilen fırsat yok.';
    return bosGrafik('kayip-nedenleri', baslik, 'cubuk', cumle, sutunlar, baglanti);
  }
  const nedenler = [
    ...KAYIP_NEDENLERI,
    { kod: null, ad: 'Neden yazılmadı' } as { kod: string | null; ad: string },
  ]
    .map((n) => {
      const icindekiler = kaybedilen.filter((f) => (f.kayip_nedeni ?? null) === n.kod);
      return {
        kod: n.kod ?? 'yok',
        ad: n.ad,
        adet: icindekiler.length,
        tutar: toplam(icindekiler),
      };
    })
    .filter((n) => n.adet > 0)
    .sort((x, y) => y.adet - x.adet || y.tutar - x.tutar);
  return grafik('kayip-nedenleri', baslik, 'cubuk', {
    ozet: `${d.ad} ${kaybedilen.length} fırsat kaybedildi. En sık neden “${nedenler[0]?.ad ?? ''}”.`,
    kategoriler: nedenler.map((n) => n.ad),
    seriler: [{ ad: 'Fırsat sayısı', degerler: nedenler.map((n) => n.adet) }],
    tablo: {
      sutunlar,
      satirlar: nedenler.map((n) => ({
        anahtar: n.kod,
        hucreler: [n.ad, String(n.adet), tutarMetni(n.tutar)],
      })),
    },
    baglanti,
  });
}

function grafikYaniti(b: Baglam, kimlik: GrafikKimligi, d: DonemBilgisi): Grafik {
  switch (kimlik) {
    case 'huni':
      return huniGrafigi(b);
    case 'zaman':
      return zamanGrafigi(b, d);
    case 'temsilciler':
      return temsilciGrafigi(b, d);
    case 'talepler':
      return talepGrafigi(b, d);
    case 'kayip-nedenleri':
      return kayipGrafigi(b, d);
  }
}

// ---------------------------------------------------------------------------
// Hakediş bölümü
// ---------------------------------------------------------------------------

const rakam = (
  anahtar: string,
  baslik: string,
  tutar: number,
  cumle: string,
  baglanti: Baglanti | null,
): Gosterge => ({
  anahtar,
  baslik,
  deger_metni: tutarMetni(tutar),
  cumle,
  degisim: null,
  baglanti,
});

const KAPANIS: Record<Sema<'AyKapanisiDurumu'>, { ad: string; cumle: (ay: string) => string }> = {
  acik: { ad: 'Açık', cumle: (ay) => `${ay} ayı açık. Ay bitince kapanışı başlatın.` },
  on_kapanis: { ad: 'Ön kapanış', cumle: (ay) => `${ay} ayı ön kapanışta. Farkları inceleyin.` },
  onayli: { ad: 'Onaylı', cumle: (ay) => `${ay} ayı onaylandı. Ödeme taleplerini açın.` },
  odeme_talebi_acildi: {
    ad: 'Ödeme talebi açıldı',
    cumle: (ay) => `${ay} ayı kapandı. Ödeme talepleri açıldı.`,
  },
};

function ortakHakedisi(ortakKodu: string): Sema<'DashboardHakedisi'> {
  const ozet = ortakOzeti(ortakKodu);
  const ay = ayMetni(BU_AY);
  const ayBaglantisi = bag('Ayın hakedişini açın', 'hakedis-ay', { ay: BU_AY });
  if (ozet.odeme_bicimi === 'ucretsiz_kullanim') {
    // Mevcut müşteri para almaz. Ödülü ücretsiz kullanım ayıdır. Tutar gösterilmez.
    const toplam = ozet.ucretsiz_kullanim?.toplam_ucretsiz_ay ?? 0;
    return {
      baslik: 'Hakediş',
      ay: BU_AY,
      cumle: `${kazancCumlesi(ozet).cumle} Toplam ${toplam} ücretsiz ayınız var.`,
      kayit: null,
      rakamlar: [
        {
          anahtar: 'kazanc',
          baslik: 'Kazancınız',
          deger_metni: kazancDegeri(ozet),
          cumle: `${ay} için kazandığınız ücretsiz kullanım.`,
          degisim: null,
          baglanti: ayBaglantisi,
        },
      ],
      dagilim: null,
      kapanis: null,
      kararlar: null,
    };
  }
  return {
    baslik: 'Hakediş',
    ay: BU_AY,
    cumle: `${kazancCumlesi(ozet).cumle} Ödeme günü ${haftaGunluTarih(ozet.odeme_tarihi)}.`,
    kayit: { nesne: 'hakedis-ayi', kimlik: BU_AY },
    rakamlar: [
      rakam(
        'kazanc',
        'Kazancınız',
        ozet.bu_ay_hakedis,
        `${ay} için yazılan hakedişiniz.`,
        ayBaglantisi,
      ),
      rakam(
        'tahsilat',
        'Müşteri ödemeleri',
        ozet.tahsilat,
        `Müşterileriniz bu ay ${tutarMetni(ozet.tahsilat)} ödedi.`,
        bag('Müşterileri açın', 'musteriler'),
      ),
    ],
    dagilim: null,
    kapanis: null,
    kararlar: null,
  };
}

function yonetimHakedisi(b: Baglam): Sema<'DashboardHakedisi'> {
  const ozet = yonetimOzeti(b);
  const ay = ayMetni(BU_AY);
  const odenecek = ozet.ortaklara_odenecek ?? 0;
  const kalan = ozet.sirkete_kalan ?? 0;
  const tahsil = ozet.tahsilat ?? 0;
  const kapanisBaglantisi = bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: BU_AY });
  const karlilik = bag('Karlılığı açın', 'yonetim-karlilik');
  const rakamlar = [
    rakam(
      'odenecek',
      'Ortaklara ödenecek',
      odenecek,
      `${ay} için ortaklara yazılan hakediş.`,
      kapanisBaglantisi,
    ),
    ...(b.rol === 'sahip'
      ? [
          rakam(
            'sirkete-kalan',
            'Şirkete kalan',
            kalan,
            'Tahsilattan hakediş ve maaş düşülünce kalan tutar.',
            karlilik,
          ),
        ]
      : []),
    rakam('tahsilat', 'Tahsilat', tahsil, `${ay} içinde müşterilerden gelen ödeme.`, karlilik),
  ];
  const turler = ozet.ortak_odemesi_turleri ?? [];
  const dagilim: Grafik | null =
    turler.length === 0
      ? null
      : grafik('dagilim', 'Türlere göre dağılım', 'halka', {
          ozet: `Ödenecek tutarın en büyük payı ${turler[0]?.tur_adi ?? ''} türünde.`,
          kategoriler: turler.map((t) => t.tur_adi),
          seriler: [{ ad: 'Ödenecek tutar', degerler: turler.map((t) => t.tutar) }],
          tablo: {
            sutunlar: ['Ortak türü', 'Ödenecek tutar'],
            satirlar: turler.map((t) => ({
              anahtar: t.tur,
              hucreler: [t.tur_adi, tutarMetni(t.tutar)],
            })),
          },
          baglanti: bag('Ortakları açın', 'yonetim-ortaklar'),
        });
  const durum = ozet.ay_kapanisi_durumu ?? 'acik';
  const kararSatirlar = [...kararSatirlari(b, 'geciken'), ...kararSatirlari(b, 'bekleyen')];
  return {
    baslik: 'Hakediş',
    ay: BU_AY,
    cumle: `${ay} için ortaklara ${tutarMetni(odenecek)} ödenecek.`,
    kayit: { nesne: 'ay-kapanisi', kimlik: BU_AY },
    rakamlar,
    dagilim,
    kapanis: {
      durum,
      durum_adi: KAPANIS[durum].ad,
      cumle: KAPANIS[durum].cumle(ay),
      baglanti: kapanisBaglantisi,
    },
    kararlar:
      b.rol === 'sahip'
        ? {
            cumle:
              kararSatirlar.length > 0
                ? `Onayınızı bekleyen ${kararSatirlar.length} karar var.`
                : 'Onayınızı bekleyen karar yok.',
            toplam: kararSatirlar.length,
            satirlar: kararSatirlar.slice(0, KARAR_SINIRI).map(sozlesmeSatiri),
            fazlasi_cumlesi: fazlasiCumlesi(kararSatirlar.length, KARAR_SINIRI, 'karar'),
            tumu: bag('Bütün kararları açın', 'yonetim-kararlar'),
          }
        : null,
  };
}

// ---------------------------------------------------------------------------
// İşleyiciler
// ---------------------------------------------------------------------------

function ozetCumlesi(b: Baglam, d: DonemBilgisi): string {
  if (destekMi(b)) {
    const acilan = talepler(b).filter((t) => icinde(t.acilis_zamani.slice(0, 10), d.simdi));
    const suren = acilan.filter((t) => cozumBitisi(t) !== null).length;
    return acilan.length > 0
      ? `${d.ad} ${acilan.length} destek talebi açıldı. ${suren} talep hâlâ sürüyor.`
      : `${d.ad} açılan destek talebi yok.`;
  }
  if (!satisRoluMu(b)) {
    return `${d.ad} müşterilerden ${tutarMetni(tahsilat(b, d.simdi))} tahsil edildi.`;
  }
  const yeni = adaylar(b).filter((a) => icinde(a.kayit_tarihi, d.simdi)).length;
  return donemCumlesi(d, yeni, kapananlar(b, 'kazanildi', d.simdi).length);
}

function cerceveYaniti(b: Baglam, d: DonemBilgisi): Sema<'Dashboard'> {
  return {
    donem: d.kod,
    donem_adi: d.ad,
    aralik_cumlesi: `${haftaGunluTarih(d.simdi.bas)} ile ${haftaGunluTarih(d.simdi.bit)} arası.`,
    onceki_donem_adi: d.oncekiAd,
    karsilastirma_cumlesi: `Rakamlar şu dönemle karşılaştırılır: ${d.oncekiAd}.`,
    donemler: [...DONEMLER],
    ozet_cumlesi: ozetCumlesi(b, d),
    grafikler: rolunGrafikleri(b).map((kimlik) => ({ kimlik, baslik: GRAFIK_BASLIKLARI[kimlik] })),
    hakedis_var: hakedisGorur(b),
  };
}

export const dashboardIsleyicileri: HttpHandler[] = [
  http.get(`${API}/dashboard`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const d = donemOku(request.url);
    if (!d) return DONEM_GECERSIZ();
    return yanit(cerceveYaniti(b, d));
  }),

  http.get(`${API}/dashboard/gostergeler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const d = donemOku(request.url);
    if (!d) return DONEM_GECERSIZ();
    return yanit({
      donem: d.kod,
      gostergeler: gostergeler(b, d),
    } satisfies Sema<'DashboardGostergeleri'>);
  }),

  http.get(`${API}/dashboard/grafikler/:grafik`, ({ request, params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const d = donemOku(request.url);
    if (!d) return DONEM_GECERSIZ();
    const kimlik = rolunGrafikleri(b).find((g) => g === String(params.grafik));
    if (!kimlik) return HATALAR.kayitYok();
    return yanit(grafikYaniti(b, kimlik, d));
  }),

  http.get(`${API}/dashboard/hakedis`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!donemOku(request.url)) return DONEM_GECERSIZ();
    if (!hakedisGorur(b)) return HATALAR.kayitYok();
    if (ortakMi(b)) {
      return b.ortakKodu ? yanit(ortakHakedisi(b.ortakKodu)) : HATALAR.kayitYok();
    }
    return yanit(yonetimHakedisi(b));
  }),
];
