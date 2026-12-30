/**
 * CRM örnek API'si: adaylar, fırsatlar, kişiler, kurumlar, görevler, notlar ve görüşmeler.
 *
 * Örnek API sunucu gibi davranır:
 * - Ortak yalnız kendi kayıtlarını alır. Personel projenin bütün kayıtlarını alır.
 * - Görülemeyen kayıt 404 döner. Böylece kaydın varlığı sızmaz.
 * - Sayılar, toplamlar ve bağlı kayıt adları yalnız görülebilen kayıtlardan kurulur.
 * - Sıradaki işi, eksik bilgiyi, sonraki aşamayı ve "gecikti" bilgisini burası hesaplar.
 * - Formlar şemadan çizilir. Gelen değerler aynı şemayla burada doğrulanır.
 * - Yazma isteği okunan sürümü geri gönderir. Sürüm eskiyse 409 döner.
 * - Proje oturumdan gelir. İstekte proje parametresi yoktur. Ürünler, kurlar, e-posta ayarları,
 *   e-posta kaydı, hazır yanıtlar, çözüm süreleri, destek talepleri, abonelik, ödeme bildirimleri,
 *   kullanıcılar, denetim kaydı, bildirimler, hesap bağlantıları ve özel alan tanımları projeye
 *   özeldir. Başka projenin kodu bilinmeyen kod gibidir.
 *
 * Değişiklikler bellekte durur. Sayfa yenilenince örnek veri başa döner.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { CRM_KIPI } from '../../kip';
import { haftaGunluTarih, kurus } from './bicim';
import {
  degistir,
  durumBul,
  ESKI_DURUMDAN,
  genelDurum,
  grupBilgisi,
  grupBul,
  katalog,
  kol,
  konuBul,
  nedenBul,
  ilkAramaMetni,
  ilkIsGunu,
  sonrakiIsGunu,
  type ElleGrup,
  type GrupBilgisi,
} from './durumGruplari';
import { formSemasi, semaylaDogrula, type FormAdi } from './crmSema';
import { bolgeOku } from './crmBolge';
import { kartlariBagla, kartvizitler, kartYeri } from './crmKart';
import { kisiSatirlari } from './crmKayitKisileri';
import { birKez, istekleriSifirla } from './crmTekrar';
import {
  ADAY_DURUM_ADLARI,
  ADAYLAR,
  ASAMALAR,
  FIRSATLAR,
  GOREVLER,
  HAREKETLER,
  KISI_GORUSMELERI,
  KAYIP_NEDENLERI,
  KISILER,
  KURUMLAR,
  NOTLAR,
  PROJE_KURLARI,
  PROJE_URUNLERI,
  TEKLIFLER,
  kalemiSabitle,
  type AdayKaydi,
  type AktarimKaydi,
  type FirsatKaydi,
  type GorevKaydi,
  type HareketKaydi,
  type KisiKaydi,
  type KurTablosu,
  type KurumKaydi,
  type OzelDegerler,
  type NotKaydi,
  type TeklifBaglantisiKaydi,
  type TeklifKaydi,
  type UrunKaydi,
} from './crmVeri';
import { degisenler, gorevDegisimiOku, randevuGoreviMi } from './crmGorevDegisimi';
import { gittiMi, gonderimOlayi, gonderimYaniti } from './crmEpostaSonucu';
import {
  PROJE_COZUM_SURELERI,
  PROJE_HAZIR_YANITLARI,
  TALEP_MESAJLARI,
  TALEPLER,
  type CozumSureleri,
  type HazirYanitKaydi,
  type TalepKaydi,
  type TalepMesajiKaydi,
} from './crmDestekVeri';
import { saatDoluMu, saatGectiMi, type RandevuKaydi } from './crmRandevuSaatleri';
import { epostaBaslangici, type EpostaDurumu } from './crmEpostaVeri';
import {
  EKLER,
  PROJE_ABONELIKLERI,
  PROJE_BILDIRIMLERI,
  PROJE_KULLANICILARI,
  PROJE_ODEME_BILDIRIMLERI,
  PROJE_OZEL_ALANLARI,
  PROJE_PERSONEL_DENETIMI,
  type AbonelikKaydi,
  type BildirimKaydi,
  type DenetimDegisikligi,
  type DenetimEylemi,
  type DenetimKaydi,
  type EkKaydi,
  type KullaniciKaydi,
  type OdemeBildirimiKaydi,
  type OzelAlanHedefi,
  type OzelAlanKaydi,
} from './crmYonetimVeri';
import {
  BAGLANTI_KURULUMU,
  BAGLANTI_TURLERI,
  PROJE_BAGLANTILARI,
  type BaglantiKaydi,
  type BaglantiTuru,
} from './crmBaglantiVeri';
import type { PostaKutusuKaydi } from './crmPostaKutusu';
import { SEGIKA_FIRSATLARI, SEGIKA_KISILERI, SEGIKA_KURUMLARI } from './crmSegikaVeri';
import { ornekProje } from './oturumDurumu';
import { numaraAnahtari } from './telefon';
import type { Proje, Rol, Sema } from './tipler';
import { meta, ortakHaritasi } from './veri';
import type { ListeAdi } from '../crmListeIslemleri';
import { fark, formFarklari } from './crmDenetimDegerleri';
import { devret } from './crmDevir';
import { adayDuzenle, adayDuzenlemesi, adayFormDegerleri } from './crmAdayDuzenle';
import { listeninOzeti, listeyiSuz, ozelAlanHedefi } from './crmListeAlanlari';
import { aramaOku, satirUyar, sayfala, sayfaOku } from './crmSayfalama';
import {
  API,
  baglamAl,
  gorebilir,
  hata,
  HATALAR,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

type KayitTuru = Sema<'CrmKayitTuru'>;
type IsZamani = Sema<'CrmIsZamani'>;
type Alanlar = Record<string, unknown>;

const BUGUN = meta.bugun;
export const NOT_EN_UZUN = 1000;
/** Yönetim ekibinin eklediği kaydın ilk sorumlusu. Kendi projesinin ortağıdır. Ekip sonra başkasına atar. */
export const varsayilanSahip = (b: Baglam) => `${b.proje}-cozum-01`;
/**
 * Her projenin kod aralığı: tabandan büyük, tavana kadar. Böylece bir kod iki projede birden olmaz.
 * İstoç 0001'den, Segika 5001'den, üçüncü örnek proje 8001'den sayar.
 */
const KOD_ARALIKLARI: Readonly<Record<Proje, readonly [taban: number, tavan: number]>> = {
  istoc: [0, 5000],
  segika: [5000, 8000],
  canli: [8000, 9999],
};
const GORUSME_TURLERI = new Set<HareketKaydi['tur']>(['arama', 'eposta', 'toplanti', 'ziyaret']);

/**
 * Her projenin kendine ait verisi. Kullanıcı yalnız kendi projesinin satırlarını görür ve değiştirir.
 * Proje oturumdan gelir. İstekte proje parametresi yoktur. Başka projenin kodu bilinmeyen kod gibidir.
 */
export interface ProjeDeposu {
  /** Ürün kataloğu. Teklif yalnız kendi projesinin ürününü kabul eder. */
  urunler: UrunKaydi[];
  /** Kur tablosu. Teklif kendi projesinin kuruyla çevrilir. */
  kurlar: KurTablosu;
  /** E-posta ayarları, imzalar ve gönderim kaydı. */
  eposta: EpostaDurumu;
  hazirYanitlar: HazirYanitKaydi[];
  /** Destek taleplerinin önceliğe göre çözüm süreleri. */
  cozumSureleri: CozumSureleri;
  abonelik: AbonelikKaydi;
  odemeBildirimleri: OdemeBildirimiKaydi[];
  /** Projenin kullanıcıları. Kullanıcı sınırı yalnız bu listeyi sayar. */
  kullanicilar: KullaniciKaydi[];
  talepler: TalepKaydi[];
  talepMesajlari: TalepMesajiKaydi[];
  denetim: DenetimKaydi[];
  /** Silinen kayıtlar. Her satır, onunla birlikte silinenleri de geri getirir. */
  silinenler: SilinenKaydi[];
  /** Şirketin kayıt formlarına eklediği alanlar. Form şeması ve aktarım sütunları bunlardan kurulur. */
  ozelAlanlar: OzelAlanKaydi[];
  /** Kullanıcıların bildirimleri. Aynı kişi her projede yalnız o projenin bildirimini görür. */
  bildirimler: BildirimKaydi[];
  /** Kullanıcının açtığı bildirim yolları: `atama:eposta`. Kaydı olmayan kullanıcının bütün yolları kapalıdır. */
  bildirimTercihleri: Map<string, { surum: number; acik: Set<string> }>;
  /** Projenin otomatik kural ayarları. Kaydı olmayan proje hazır ayarla çalışır. */
  kuralAyarlari: Map<string, { surum: number; ayar: Map<string, KuralAyari> }>;
  /** Kullanıcıların e-posta ve takvim bağlantıları. Aynı kişi her projede ayrıca bağlanır. */
  baglantilar: BaglantiKaydi[];
  /** Telefon takvimi açık olan kullanıcı -> adresin sıra numarası. Yenileme numarayı artırır. */
  telefonTakvimleri: Map<string, number>;
  /** Anlık bildirim açılan cihazlar: cihaz kodu -> sahibi ve adı. */
  anlikCihazlar: Map<string, { kullanici: string; ad: string }>;
  /** Başlatılan ama henüz onaylanmayan bağlantılar: `kullanıcı|tür`. */
  bekleyenBaglantilar: Set<string>;
  /** Bağlı şirket posta kutuları. Parola saklanmaz. */
  postaKutulari: PostaKutusuKaydi[];
  /** Kullanıcının posta parolası denemesi. Sınır aşılınca uç 429 döner. */
  postaDenemeleri: Map<string, number>;
}

/** Silinen bir kayıt. Gerçek sunucu kaydı saklar. Örnek API geri koyan işlevi tutar. */
export interface SilinenKaydi {
  silinen_kod: string;
  tur: Sema<'CrmSilinenTuru'>;
  kod: string;
  ad: string;
  silen: string;
  silen_adi: string;
  zaman: string;
  /** Kayıt şimdi geri gelemiyorsa nedenini söyler. */
  engel: () => string | null;
  geriKoy: () => void;
  /** Notun ve görüşmenin durduğu kayıt. Denetim satırında bu kayıt yazar. */
  ust?: { kod: string; ad: string };
}

/** Tek listede duran veri. Bu kayıtların görünürlüğünü kaydın sahibi olan ortağın projesi belirler. */
interface OrtakDepo {
  adaylar: AdayKaydi[];
  firsatlar: FirsatKaydi[];
  kisiler: KisiKaydi[];
  kurumlar: KurumKaydi[];
  gorevler: GorevKaydi[];
  notlar: NotKaydi[];
  hareketler: HareketKaydi[];
  teklifler: TeklifKaydi[];
  teklifBaglantilari: TeklifBaglantisiKaydi[];
  /** Adayların randevu bağlantıları. Örnek API müşterinin sayfasını çizmez. */
  /** Durum seçilirken verilen saatli randevular. Adayın son randevusu durur. */
  randevular: RandevuKaydi[];
  /** Arka planda süren dosya aktarımları. Son başlayan en sondadır. */
  aktarimlar: AktarimKaydi[];
  randevuBaglantilari: { belirtec: string; aday_kodu: string; bitis_tarihi: string }[];
  ekler: EkKaydi[];
  /** Aday ve fırsat kaydına bağlı öteki kişiler. Kurumdaki kişiyi `kurum_kodu` bağlar. */
  kisiBaglari: { tur: 'aday' | 'firsat'; kayit: string; kisi: string }[];
  /**
   * Yöneticinin sunucuda kurduğu bağlantı türleri. Bu ayar sunucunun kurulumudur.
   * Uygulamadan değişmez ve bütün projeler için aynıdır.
   */
  baglantiKurulumu: Record<BaglantiTuru, boolean>;
}

/**
 * İşleyicilerin okuduğu depo. Projeye özel alanlar oturumdaki kullanıcının projesini gösterir.
 * Örneğin `depo.urunler` İstoç oturumunda İstoç'un, Segika oturumunda Segika'nın kataloğudur.
 */
export /** Bir otomatik kuralın projedeki ayarı. */
interface KuralAyari {
  acik: boolean;
  gun: number | null;
}

interface Depo extends OrtakDepo, ProjeDeposu {}

const ikiHane = (sayi: number) => String(sayi).padStart(2, '0');

/**
 * Denetim kaydının başlangıcı. Ortakların geçmiş işlemleri kayıt geçmişinden türetilir.
 * Yönetim ekibinin geçmiş işlemleri eklenir. Satırlar zamana göre sıralanır ve kodlanır.
 * Her projenin kaydı ayrıdır. Örnek geçmiş kayıtları İstoç'a aittir.
 */
function baslangicDenetimi(proje: Proje): DenetimKaydi[] {
  const adlar = new Map<string, string>([
    ...ADAYLAR.map((a): [string, string] => [a.kod, a.ad]),
    ...FIRSATLAR.map((f): [string, string] => [f.kod, f.ad]),
  ]);
  const ortaklar = HAREKETLER.filter((h) => h.yapan_kodu.startsWith(`${proje}-`)).map(
    (h, sira): Omit<DenetimKaydi, 'kod'> => {
      const ad = adlar.get(h.kayit_kodu) ?? h.kayit_kodu;
      const yapan = ortakHaritasi.get(h.yapan_kodu)?.ad ?? 'Çözüm ortağı';
      const tur = h.kayit_turu === 'aday' ? 'aday' : 'fırsat';
      let ne = `“${ad}” kaydına görüşme yazdı.`;
      if (h.tur === 'kayit') ne = `“${ad}” adlı ${tur} kaydını ekledi.`;
      else if (h.tur === 'durum' && h.asama) {
        ne = `“${ad}” adlı fırsatı “${h.ek}” aşamasına taşıdı.`;
      } else if (h.tur === 'durum') ne = `“${ad}” adlı adayın durumunu “${h.ek}” yaptı.`;
      return {
        zaman: `${h.tarih}T${ikiHane(10 + (sira % 8))}:${ikiHane((sira * 7) % 60)}:00+03:00`,
        yapan: h.yapan_kodu,
        yapan_adi: yapan,
        eylem: h.tur === 'kayit' ? 'kayit-ekleme' : 'kayit-degisikligi',
        cumle: `${yapan} ${ne}`,
        kayit_kodu: h.kayit_kodu,
        kayit_adi: ad,
      };
    },
  );
  const [taban] = KOD_ARALIKLARI[proje];
  return [...ortaklar, ...PROJE_PERSONEL_DENETIMI[proje]]
    .sort((x, y) => x.zaman.localeCompare(y.zaman))
    .map((kayit, sira) => ({
      ...kayit,
      kod: `DNT-${String(taban + sira + 1).padStart(4, '0')}`,
    }));
}

/** Bir projenin kendi verisini başlangıç değerleriyle kurar. Destek talebi örnekleri İstoç'a aittir. */
function projeDeposuKur(proje: Proje): ProjeDeposu {
  return {
    urunler: PROJE_URUNLERI[proje].map((u) => ({ ...u, ozellikler: [...u.ozellikler] })),
    kurlar: { ...PROJE_KURLARI[proje] },
    eposta: epostaBaslangici(proje),
    hazirYanitlar: PROJE_HAZIR_YANITLARI[proje].map((y) => ({ ...y })),
    cozumSureleri: { ...PROJE_COZUM_SURELERI[proje] },
    abonelik: { ...PROJE_ABONELIKLERI[proje] },
    odemeBildirimleri: PROJE_ODEME_BILDIRIMLERI[proje].map((o) => ({ ...o })),
    kullanicilar: PROJE_KULLANICILARI[proje].map((k) => {
      const ortak = k.ortak_kodu ? ortakHaritasi.get(k.ortak_kodu) : undefined;
      return { ...k, ad: ortak?.ad ?? k.ad, eposta: ortak?.eposta ?? k.eposta };
    }),
    talepler: proje === 'istoc' ? TALEPLER.map((t) => ({ ...t })) : [],
    talepMesajlari: proje === 'istoc' ? TALEP_MESAJLARI.map((m) => ({ ...m })) : [],
    denetim: baslangicDenetimi(proje),
    silinenler: [],
    ozelAlanlar: PROJE_OZEL_ALANLARI[proje].map((a) => ({
      ...a,
      secenekler: a.secenekler.map((s) => ({ ...s })),
    })),
    bildirimler: PROJE_BILDIRIMLERI[proje].map((x) => ({ ...x })),
    bildirimTercihleri: new Map(),
    kuralAyarlari: new Map(),
    baglantilar: PROJE_BAGLANTILARI[proje].map((x) => ({ ...x })),
    telefonTakvimleri: new Map(),
    anlikCihazlar: new Map(),
    bekleyenBaglantilar: new Set(),
    postaKutulari: [],
    postaDenemeleri: new Map(),
  };
}

/** Projeye özel bir alanı, oturumdaki kullanıcının projesine bağlar. */
function projeAlani<K extends keyof ProjeDeposu>(
  projeler: Record<Proje, ProjeDeposu>,
  alan: K,
): PropertyDescriptor {
  return {
    enumerable: true,
    get: () => projeler[ornekProje()][alan],
    set: (deger: ProjeDeposu[K]) => {
      projeler[ornekProje()][alan] = deger;
    },
  };
}

function depoKur(): { depo: Depo; projeler: Record<Proje, ProjeDeposu> } {
  const projeler: Record<Proje, ProjeDeposu> = {
    istoc: projeDeposuKur('istoc'),
    segika: projeDeposuKur('segika'),
    canli: projeDeposuKur('canli'),
  };
  const ornekUrunler = [...PROJE_URUNLERI.istoc, ...PROJE_URUNLERI.segika];
  const ortak: OrtakDepo = {
    baglantiKurulumu: { ...BAGLANTI_KURULUMU },
    adaylar: ADAYLAR.map((a) => ({ ...a, ozel: { ...a.ozel } })),
    firsatlar: [...FIRSATLAR, ...SEGIKA_FIRSATLARI].map((f) => ({ ...f })),
    kisiler: [...KISILER, ...SEGIKA_KISILERI].map((k) => ({ ...k })),
    kurumlar: [...KURUMLAR, ...SEGIKA_KURUMLARI].map((k) => ({ ...k })),
    gorevler: GOREVLER.map((g) => ({ ...g })),
    notlar: NOTLAR.map((n) => ({ ...n })),
    hareketler: [...HAREKETLER, ...KISI_GORUSMELERI].map((h) => ({ ...h })),
    teklifBaglantilari: [],
    randevular: [],
    aktarimlar: [],
    randevuBaglantilari: [],
    teklifler: TEKLIFLER.map((t) => ({
      ...t,
      kalemler: t.kalemler.map((k) =>
        kalemiSabitle(
          k,
          ornekUrunler.find((u) => u.kod === k.urun_kodu),
        ),
      ),
    })),
    ekler: EKLER.map((e) => ({ ...e })),
    kisiBaglari: [],
  };
  const alanlar = Object.keys(projeler.istoc) as (keyof ProjeDeposu)[];
  const depo = Object.defineProperties(
    ortak,
    Object.fromEntries(alanlar.map((alan) => [alan, projeAlani(projeler, alan)])),
  ) as Depo;
  return { depo, projeler };
}

let { depo, projeler } = depoKur();

/** Görünüm uçları aynı bellekteki veriyi okur. Projeye özel alanlar oturumun projesini gösterir. */
export function crmDeposu(): Depo {
  return depo;
}

/**
 * Bütün projelerdeki ürün kodları. Yeni ürünün kodu bu listeye göre seçilir.
 * Böylece yeni kod başka projenin bir ürününün koduyla aynı olmaz.
 */
export function butunUrunKodlari(): string[] {
  return Object.values(projeler).flatMap((p) => p.urunler.map((u) => u.kod));
}

/**
 * Bütün projelerdeki kullanıcıların e-postaları. Giriş hesabı sitede tektir.
 * Bu yüzden davet edilen e-posta bütün projelerde aranır.
 */
export function butunKullaniciEpostalari(): string[] {
  return Object.values(projeler).flatMap((p) => p.kullanicilar.map((k) => k.eposta));
}

/** Örnek veriyi başa döndürür. İki proje de başa döner. Testler her testten sonra çağırır. */
export function crmSifirla(): void {
  istekleriSifirla();
  ({ depo, projeler } = depoKur());
}

const asamaHaritasi = new Map(ASAMALAR.map((a) => [a.kod, a]));
const kayipNedeniAdi = new Map<string, string>(KAYIP_NEDENLERI.map((n) => [n.kod, n.ad]));

const ADAY_DURUMLARI = new Set<string>(Object.keys(ADAY_DURUM_ADLARI));
const ADAY_ADIMLARI = new Set<string>(['arama', 'ilgi', 'tanisma', 'abonelik', 'firsat', 'kapali']);
/** Müşteri bu kadar ayrı gün telefonu açmazsa CRM başka bir yol önerir. */
const ACILMAYAN_GUN_SINIRI = 3;
const GOREV_DURUMLARI = new Set<string>(['acik', 'tamamlandi']);
const KAYIT_TURLERI = new Set<string>(['aday', 'firsat', 'kisi', 'kurum']);

type Izinler = Sema<'CrmIzinler'>;

const BUTUN_IZINLER: Izinler = {
  kayit_yazabilir: true,
  firsat_yazabilir: true,
  satis_raporu_gorebilir: true,
  hakedis_gorebilir: true,
  ice_aktarabilir: true,
  kayit_silebilir: true,
  kayit_birlestirebilir: true,
  teklif_durumu_degistirebilir: true,
  odeme_onaylayabilir: true,
  ayar_yonetebilir: true,
  hazir_yanit_yonetebilir: true,
  sorumlu_atayabilir: true,
  urun_yonetebilir: true,
  kural_yonetebilir: true,
  kendi_kaydini_silebilir: true,
  silinenleri_gorebilir: true,
  silme_kurulu: true,
};
const ORTAK_IZINLERI: Izinler = {
  ...BUTUN_IZINLER,
  // Ortak yalnız kendi notunu, görüşmesini ve görevini siler.
  kayit_silebilir: false,
  silinenleri_gorebilir: false,
  odeme_onaylayabilir: false,
  ayar_yonetebilir: false,
  hazir_yanit_yonetebilir: false,
  sorumlu_atayabilir: false,
  urun_yonetebilir: false,
  kural_yonetebilir: false,
};

/**
 * Rol tablosu. Yazma uçları ve `/crm/izinler` ucu aynı tabloyu okur.
 * Böylece ekranın gösterdiği düğme ile sunucunun kararı birbirini tutar.
 * Ortak ve ağ lideri yalnız görebildiği kayda yazar. Kapsamı her uç ayrıca denetler.
 */
const ROL_IZINLERI: Readonly<Record<Rol, Izinler>> = {
  sahip: BUTUN_IZINLER,
  muhasebe: {
    kayit_yazabilir: false,
    firsat_yazabilir: false,
    satis_raporu_gorebilir: true,
    hakedis_gorebilir: true,
    ice_aktarabilir: false,
    kayit_silebilir: false,
    kayit_birlestirebilir: false,
    teklif_durumu_degistirebilir: true,
    odeme_onaylayabilir: true,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: false,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kendi_kaydini_silebilir: false,
    silinenleri_gorebilir: false,
    silme_kurulu: true,
  },
  operasyon: {
    ...BUTUN_IZINLER,
    kayit_birlestirebilir: false,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
  },
  // Satış sonrası destek ekibi. Talebi ve hazır yanıtı yönetir, fırsatı ve teklifi yalnız okur.
  destek: {
    kayit_yazabilir: true,
    firsat_yazabilir: false,
    satis_raporu_gorebilir: false,
    hakedis_gorebilir: false,
    ice_aktarabilir: false,
    kayit_silebilir: false,
    kayit_birlestirebilir: false,
    teklif_durumu_degistirebilir: false,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: true,
    sorumlu_atayabilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kendi_kaydini_silebilir: false,
    silinenleri_gorebilir: false,
    silme_kurulu: true,
  },
  'ag-lideri': ORTAK_IZINLERI,
  ortak: ORTAK_IZINLERI,
};

/** Oturumdaki kullanıcının CRM izinleri. */
export function izinler(b: Baglam): Izinler {
  const izin = { ...ROL_IZINLERI[b.rol] };
  if (!CRM_KIPI) return izin;
  // Bu işlerin Frappe CRM'de karşılığı yoktur. Ekran düğmelerini çizmez.
  return {
    ...izin,
    kayit_silebilir: false,
    kayit_birlestirebilir: false,
    teklif_durumu_degistirebilir: false,
    odeme_onaylayabilir: false,
    ayar_yonetebilir: false,
    hazir_yanit_yonetebilir: false,
    urun_yonetebilir: false,
    kural_yonetebilir: false,
    kendi_kaydini_silebilir: false,
    silinenleri_gorebilir: false,
    silme_kurulu: false,
    // Satış ekibi yalnız kendi kayıtlarını görür. Başkasına atadığı kayıt ondan kaybolur.
    sorumlu_atayabilir: b.rol === 'sahip',
  };
}

/** İzni olan kullanıcının bağlamı. İzin yoksa verilen ret yanıtı döner. */
export function izinliBaglam(
  izin: keyof Izinler,
  ret: () => ReturnType<typeof hata> = HATALAR.yetkiYok,
): Baglam | ReturnType<typeof hata> {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  return izinler(b)[izin] ? b : ret();
}

/** Satış raporunu, huniyi ve özet tabloyu veren uçların bağlamı. */
export function satisRaporuBaglami(): Baglam | ReturnType<typeof hata> {
  return izinliBaglam('satis_raporu_gorebilir');
}

/** Ayar ekranlarını yalnız işletme sahibi görür ve değiştirir. Başka rol 403 alır. */
export function sahipBaglami(): Baglam | ReturnType<typeof hata> {
  return izinliBaglam('ayar_yonetebilir');
}

/**
 * Kayıt değiştiren uçların bağlamı. Muhasebe rolü aday, fırsat, kişi, kurum, görev ve notu
 * yalnız okur. Yazma isteği 403 alır.
 */
export function yazanBaglami(): Baglam | ReturnType<typeof hata> {
  return izinliBaglam('kayit_yazabilir', SALT_OKUR);
}

/** Müşteri desteği fırsatı ve teklifi yalnız okur. */
export const FIRSATI_OKUR = () =>
  hata(
    403,
    'salt-okur',
    'Müşteri desteği rolü fırsatı ve teklifi değiştiremez. Yalnız okuyabilir.',
  );

/** Fırsatı ve teklifi yazan uçların bağlamı. */
export function firsatYazanBaglami(): Baglam | ReturnType<typeof hata> {
  const b = yazanBaglami();
  if (b instanceof HttpResponse) return b;
  return izinler(b).firsat_yazabilir ? b : FIRSATI_OKUR();
}

/** Dosyadan toplu kayıt ekleyen uçların bağlamı. */
export function iceAktaranBaglami(): Baglam | ReturnType<typeof hata> {
  const b = yazanBaglami();
  if (b instanceof HttpResponse) return b;
  return izinler(b).ice_aktarabilir
    ? b
    : hata(403, 'yetki-yok', 'Müşteri desteği rolü içe aktarma yapamaz.');
}

const BIRLESTIREMEZ = (b: Baglam) =>
  hata(
    403,
    'silemez',
    `${b.rol === 'destek' ? 'Müşteri desteği' : 'Operasyon'} rolü kayıt birleştiremez.`,
  );

/**
 * Bir şey silen uçların bağlamı. Muhasebe ve müşteri desteği silemez.
 * Ortağın neyi silebildiğini uç ayrıca denetler.
 */
export function silenBaglami(): Baglam | ReturnType<typeof hata> {
  const b = yazanBaglami();
  if (b instanceof HttpResponse) return b;
  return izinler(b).kendi_kaydini_silebilir
    ? b
    : hata(403, 'silemez', 'Müşteri desteği rolü kayıt silemez.');
}

/** Kayıt birleştiren uçların bağlamı. Muhasebe ve operasyon bu işi yapamaz. */
export function birlestirenBaglami(): Baglam | ReturnType<typeof hata> {
  const b = yazanBaglami();
  if (b instanceof HttpResponse) return b;
  return izinler(b).kayit_birlestirebilir ? b : BIRLESTIREMEZ(b);
}

/** Muhasebe rolü CRM kayıtlarını yalnız okur. Yazma isteği 403 alır. */
export function SALT_OKUR() {
  return hata(403, 'salt-okur', 'Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir.');
}

/** Kayda bağlı destek taleplerini bulan işlev. Destek uçları yüklenince kendini buraya kaydeder. */
type TalepBulucu = (b: Baglam, tur: KayitTuru, kod: string) => Sema<'CrmTalep'>[];
let talepBulucu: TalepBulucu = () => [];
export function talepBulucuyuKaydet(bulucu: TalepBulucu): void {
  talepBulucu = bulucu;
}

/**
 * Talebi bulan işlev. Kullanıcı talebi göremiyorsa `null` döner. Görünürlüğü destek uçları bilir.
 * Dosya ekleri bu işlevle talebe bağlanır.
 */
type TalepErisimi = (b: Baglam, kod: string) => { ad: string; sorumlu: string | null } | null;
let talepErisimi: TalepErisimi = () => null;
export function talepErisiminiKaydet(erisim: TalepErisimi): void {
  talepErisimi = erisim;
}
export function gorunenTalep(b: Baglam, kod: string) {
  return talepErisimi(b, kod);
}

/** Hook kaydı kendisi yeniden okur. Bu yüzden cümle sayfayı yenilemeyi söylemez. Taslak korunur. */
export const SURUM_ESKI = () =>
  hata(409, 'surum-eski', 'Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.');

/** Sürüm opak bir metindir. Örnek API onu artan sayı olarak üretir. */
export function sonrakiSurum(surum: string): string {
  return String((Number(surum) || 0) + 1);
}

export function kurumBul(kod: string | null): KurumKaydi | undefined {
  return kod === null ? undefined : depo.kurumlar.find((k) => k.kod === kod);
}

function kisiBul(kod: string | null): KisiKaydi | undefined {
  return kod === null ? undefined : depo.kisiler.find((k) => k.kod === kod);
}

/** Bağlı kaydın adı yalnız kullanıcı o kaydı görebiliyorsa verilir. */
export function gorunenAd(
  b: Baglam,
  kayit: { ad: string; sahip_kodu: string } | undefined,
): string | null {
  return kayit && gorebilir(b, kayit.sahip_kodu) ? kayit.ad : null;
}

/**
 * Yeni kaydın kodu. Her projenin kendi sayı aralığı vardır: Segika 5001'den, İstoç 0001'den sayar.
 * Böylece bir kod iki projede birden olmaz ve başka projenin kodu bilinmeyen kod gibi kalır.
 * Gerçek sunucu kendi adlandırma kuralını kullanır. Aralık yalnız örnek veriye özgüdür.
 */
export function sonrakiKod(onek: string, kodlar: readonly string[]): string {
  const [taban, tavan] = KOD_ARALIKLARI[ornekProje()];
  const enBuyuk = kodlar.reduce((ara, kod) => {
    const no = Number(kod.slice(4)) || 0;
    return no > taban && no <= tavan ? Math.max(ara, no) : ara;
  }, taban);
  return `${onek}-${String(enBuyuk + 1).padStart(4, '0')}`;
}

export function zaman(tarih: string): IsZamani {
  if (tarih < BUGUN) return 'gecikti';
  return tarih === BUGUN ? 'bugun' : 'sonra';
}

/** İşin günü kaç gün önce geçti? Gecikmeyen işte `null` döner. */
function gecikmeGunu(tarih: string): number | null {
  const gun = Math.round((Date.parse(BUGUN) - Date.parse(tarih)) / 86_400_000);
  return gun > 0 ? gun : null;
}

function acikGorevler(tur: KayitTuru, kod: string): GorevKaydi[] {
  return depo.gorevler
    .filter((g) => g.kayit_turu === tur && g.kayit_kodu === kod && g.durum === 'acik')
    .sort((x, y) => x.bitis_tarihi.localeCompare(y.bitis_tarihi) || x.kod.localeCompare(y.kod));
}

/** Sıradaki iş, kaydın günü en yakın açık görevidir. */
function siradakiIs(tur: KayitTuru, kod: string) {
  const ilk = acikGorevler(tur, kod)[0];
  return {
    siradaki_is: ilk?.baslik ?? null,
    siradaki_is_tarihi: ilk?.bitis_tarihi ?? null,
    siradaki_is_zamani: ilk ? zaman(ilk.bitis_tarihi) : null,
    siradaki_is_gecikme_gunu: ilk ? gecikmeGunu(ilk.bitis_tarihi) : null,
  };
}

export function ortakAdi(kod: string): string {
  return ortakHaritasi.get(kod)?.ad ?? 'Çözüm ortağı';
}

/** Kaydı yazan kişi oturumdaki kullanıcı mı? Yönetim ekibinde kişi e-postasıyla ayrılır. */
export function sizMi(b: Baglam, kayit: { yapan: string; personel_eposta?: string }): boolean {
  if (kayit.personel_eposta)
    return b.personel && b.oturum.kullanici.eposta === kayit.personel_eposta;
  return !b.personel && b.ortakKodu === kayit.yapan;
}

/** Yönetim ekibinden biri yazdıysa kaydına adı ve e-postası eklenir. */
export function yazanBilgisi(b: Baglam): { personel_adi?: string; personel_eposta?: string } {
  return b.personel
    ? { personel_adi: b.oturum.kullanici.ad, personel_eposta: b.oturum.kullanici.eposta }
    : {};
}

/** Bir kayıt türünün açık özel alanları. Kapalı alan hiçbir yerde görünmez. */
export function etkinOzelAlanlar(hedef: OzelAlanHedefi = 'aday'): OzelAlanKaydi[] {
  return depo.ozelAlanlar.filter((a) => a.etkin && a.hedef === hedef);
}

/**
 * Özel alanın ekranda yazan değeri. Seçim alanında seçeneğin adı, tarih alanında gün adıyla tarih,
 * evet ya da hayır alanında "Evet" ya da "Hayır" yazar.
 */
export function ozelDegerMetni(tanim: OzelAlanKaydi, deger: string | number | boolean): string {
  if (tanim.tur === 'evet-hayir') return deger === true ? 'Evet' : 'Hayır';
  if (tanim.tur === 'secim') {
    return tanim.secenekler.find((s) => s.kod === deger)?.ad ?? String(deger);
  }
  if (tanim.tur === 'tarih' && typeof deger === 'string') return haftaGunluTarih(deger);
  return String(deger);
}

function ozelAlanlar(hedef: OzelAlanHedefi, ozel: OzelDegerler = {}): Sema<'CrmOzelAlan'>[] {
  return etkinOzelAlanlar(hedef).flatMap((tanim) => {
    const deger = ozel[tanim.anahtar];
    if (deger === undefined) return [];
    return [{ anahtar: tanim.anahtar, etiket: tanim.etiket, deger: ozelDegerMetni(tanim, deger) }];
  });
}

/** Açık özel alanların ham değerleri. Düzenleme formu bu değerlerle açılır. */
export function ozelHamDegerler(hedef: OzelAlanHedefi, ozel: OzelDegerler = {}): OzelDegerler {
  const ham: OzelDegerler = {};
  for (const { anahtar } of etkinOzelAlanlar(hedef)) {
    const deger = ozel[anahtar];
    if (deger !== undefined) ham[anahtar] = deger;
  }
  return ham;
}

/**
 * Doğrulanmış form alanlarından özel değerleri okur. Form bütün alanlarıyla gelir.
 * Açık alanın gelmeyen değeri boşalır. Kapalı alanın eski değeri kayıtta kalır.
 */
export function ozelDegerleriOku(
  hedef: OzelAlanHedefi,
  alanlar: Alanlar,
  eski: OzelDegerler = {},
): OzelDegerler {
  const acik = new Map<string, unknown>(
    etkinOzelAlanlar(hedef).map((tanim) => [tanim.anahtar, alanlar[tanim.anahtar]]),
  );
  // Kapalı alanın eski değeri kalır. Açık alanın eski değeri yerini formdan gelen değere bırakır.
  const yeni: OzelDegerler = Object.fromEntries(
    Object.entries(eski).filter(([anahtar]) => !acik.has(anahtar)),
  );
  for (const [anahtar, deger] of acik) {
    if (typeof deger === 'string' || typeof deger === 'number' || typeof deger === 'boolean') {
      yeni[anahtar] = deger;
    }
  }
  return yeni;
}

/** Değeri olan temel alanlar. Düzenleme formunun ilk değerleri için kullanılır. */
function doluAlanlar(alanlar: Record<string, string | number | null | undefined>): OzelDegerler {
  const dolu: OzelDegerler = {};
  for (const [ad, deger] of Object.entries(alanlar)) {
    if (deger !== null && deger !== undefined && deger !== '') dolu[ad] = deger;
  }
  return dolu;
}

/** Dışa aktarma hücresi: özel alanın değeri. Tarih yıl-ay-gün yazılır. */
export function ozelHucre(tanim: OzelAlanKaydi, ozel: OzelDegerler = {}): string | number | null {
  const deger = ozel[tanim.anahtar];
  if (deger === undefined) return null;
  if (typeof deger === 'number') return deger;
  return tanim.tur === 'tarih' ? String(deger) : ozelDegerMetni(tanim, deger);
}

/** Adayın durum grupları. Adlar oturumdaki projenin listesinden gelir. */
export function adayGruplari(a: AdayKaydi): GrupBilgisi {
  return grupBilgisi(ornekProje(), a.durum, a.gruplar);
}

/** Numaranın son on rakamı. "+90 532 ..." ile "0532 ..." aynı numaradır. */
const yalinNumara = (numara: string) => numara.replace(/\D/g, '').slice(-10);

/**
 * Karttaki arama düğmesinin numarası. Kural backend'deki `arama_numarasi.py` ile aynıdır.
 * Müşteri "Aramayın" dediyse aynı numarayı taşıyan bütün kartlarda numara boştur.
 * `b` verilmezse kaydın kendisi zaten görünür kayıttır.
 */
export function aramaTelefonu(b: Baglam | null, tur: KayitTuru, kod: string): string | null {
  let numara: string | null = null;
  if (tur === 'aday') numara = depo.adaylar.find((a) => a.kod === kod)?.telefon ?? null;
  else if (tur === 'kisi') numara = kisiBul(kod)?.telefon ?? null;
  else if (tur === 'firsat') {
    const kisi = kisiBul(depo.firsatlar.find((f) => f.kod === kod)?.kisi_kodu ?? null);
    numara = kisi && (b === null || gorebilir(b, kisi.sahip_kodu)) ? kisi.telefon : null;
  }
  if (!numara) return null;
  const aranan = yalinNumara(numara);
  const kapali = depo.adaylar.some(
    (a) => a.gruplar?.arama === 'aramayin' && a.telefon && yalinNumara(a.telefon) === aranan,
  );
  return kapali ? null : numara;
}

/** Karttaki kişinin adı ve kodu. Kullanıcı kişiyi göremiyorsa kod gelmez. */
function kartlar(b: Baglam | null, tur: KayitTuru, kod: string, anaAdi = '') {
  return kartvizitler(depo.ekler, kartYeri(tur, kod), anaAdi, (kisi) => {
    const k = kisiBul(kisi);
    if (!k) return null;
    return { kod: b === null || gorebilir(b, k.sahip_kodu) ? k.kod : null, ad: k.ad, ana: false };
  });
}

function adaySatiri(a: AdayKaydi): Sema<'CrmAday'> {
  const { ozel, ...alanlar } = a;
  delete alanlar.gruplar;
  return {
    ...alanlar,
    ...adayGruplari(a),
    sahip_adi: ortakAdi(a.sahip_kodu),
    arama_telefonu: aramaTelefonu(null, 'aday', a.kod),
    ozel_alanlar: ozelAlanlar('aday', ozel),
    kartvizitler: kartlar(null, 'aday', a.kod, a.ad),
    ...siradakiIs('aday', a.kod),
  };
}

export function acikMi(f: FirsatKaydi): boolean {
  return asamaHaritasi.get(f.asama)?.acik ?? false;
}

function hareketSirasi(
  x: { h: HareketKaydi; sira: number },
  y: { h: HareketKaydi; sira: number },
): number {
  return y.h.tarih.localeCompare(x.h.tarih) || y.sira - x.sira;
}

/** Müşterinin açık teklif sayfasında verdiği onayın işareti. */
export const MUSTERI_TEKLIF_ONAYI = 'musteri-onayi';

const gonderimBul = (h: HareketKaydi) =>
  h.gonderim ? depo.eposta.gonderimler.find((g) => g.kod === h.gonderim) : undefined;

/** Sırada bekleyen ya da gitmeyen e-posta. Bu olay görüşme sayılmaz. */
export function gitmeyenEposta(h: HareketKaydi): boolean {
  const gonderim = gonderimBul(h);
  return gonderim !== undefined && !gittiMi(gonderim);
}

/**
 * Olayın cümlesi. Olayı oturumdaki kişi yaptıysa cümle "siz" ile kurulur.
 * `adiyla` doğruysa cümlede her zaman kişinin adı yazar. Başkasının da okuyacağı metin böyle kurulur.
 */
export function hareketCumlesi(b: Baglam, h: HareketKaydi, adiyla = false): string {
  const siz = !adiyla && sizMi(b, { yapan: h.yapan_kodu, personel_eposta: h.personel_eposta });
  const ad = h.personel_adi ?? ortakAdi(h.yapan_kodu);
  const ek = h.ek ?? '';
  const gonderim = gonderimBul(h);
  if (gonderim) return gonderimOlayi(gonderim, siz, ad);
  if (h.karar) {
    const { teklif, durum, duzeltme } = h.karar;
    if (duzeltme) {
      return `${teklif} numaralı teklifin kararını ${siz ? 'düzelttiniz' : `${ad} düzeltti`}. Yeni durum “${durum}”.`;
    }
    return siz
      ? `${teklif} numaralı teklifi “${durum}” yaptınız.`
      : `${ad} ${teklif} numaralı teklifi “${durum}” yaptı.`;
  }
  /** Görüşme ve durum tek alandan kaydedildiyse cümle ikisini de söyler. */
  function gorusme(sizCumlesi: string, yaptigi: string): string {
    if (siz) return h.grup ? `${sizCumlesi} Durumu “${ek}” yaptınız.` : sizCumlesi;
    return h.grup ? `${ad} ${yaptigi} ve durumu “${ek}” yaptı.` : `${ad} ${yaptigi}.`;
  }
  if (h.randevu) return siz ? `${ek} planladınız.` : `${ad} ${ek} planladı.`;
  switch (h.tur) {
    case 'kayit':
      return siz ? 'Bu kaydı siz açtınız.' : `${ad} bu kaydı açtı.`;
    case 'arama':
      return gorusme('Telefonla görüştünüz.', 'telefonla görüştü');
    case 'eposta':
      // Bağlı posta kutusundan düşen ileti. Gelen iletide kaydın satış temsilcisi "siz" sayılır.
      if (h.posta?.yon === 'gelen') {
        return siz ? 'Müşteri e-postanızı yanıtladı.' : 'Müşteri e-postayı yanıtladı.';
      }
      if (h.posta) {
        return siz
          ? 'Posta kutunuzdan e-posta gönderdiniz.'
          : `${ad} posta kutusundan e-posta gönderdi.`;
      }
      return gorusme('E-posta gönderdiniz.', 'e-posta gönderdi');
    case 'toplanti':
      return gorusme('Toplantı yaptınız.', 'toplantı yaptı');
    case 'ziyaret':
      return gorusme('Müşteriyi ziyaret ettiniz.', 'müşteriyi ziyaret etti');
    case 'not':
      return siz ? 'Not yazdınız.' : `${ad} not yazdı.`;
    case 'donusum':
      return siz ? 'Adayı fırsata dönüştürdünüz.' : `${ad} adayı fırsata dönüştürdü.`;
    case 'teklif':
      if (ek === MUSTERI_TEKLIF_ONAYI) return 'Müşteri teklifi web sayfasından onayladı.';
      return siz ? 'Teklif hazırladınız.' : `${ad} teklif hazırladı.`;
    case 'dosya':
      return siz ? 'Dosya eklediniz.' : `${ad} dosya ekledi.`;
    case 'destek':
      if (ek === 'cozuldu') {
        return siz ? 'Destek talebini çözdünüz.' : `${ad} destek talebini çözdü.`;
      }
      return siz ? 'Destek talebi açtınız.' : `${ad} destek talebi açtı.`;
    case 'atama':
      return `Sorumlu ${ek} oldu.`;
    case 'durum':
      if (h.asama) {
        return siz
          ? `Fırsatı “${ek}” aşamasına taşıdınız.`
          : `${ad} fırsatı “${ek}” aşamasına taşıdı.`;
      }
      return siz ? `Durumu “${ek}” yaptınız.` : `${ad} durumu “${ek}” yaptı.`;
  }
}

/** Olayın altındaki yazı. Olay not taşıyorsa not en sonda durur. */
export function hareketOzeti(h: HareketKaydi): string | null {
  return [h.ozet, h.not_metni ? `Not: ${h.not_metni}` : null].filter(Boolean).join(' ') || null;
}

/** Kaydın son görüşmesi: arama, e-posta, toplantı ya da ziyaret. */
function sonGorusme(b: Baglam, tur: KayitTuru, kod: string) {
  const son = depo.hareketler
    .map((h, sira) => ({ h, sira }))
    .filter(
      ({ h }) =>
        h.kayit_turu === tur &&
        h.kayit_kodu === kod &&
        GORUSME_TURLERI.has(h.tur) &&
        !gitmeyenEposta(h),
    )
    .sort(hareketSirasi)[0];
  return {
    son_gorusme: son ? (hareketOzeti(son.h) ?? hareketCumlesi(b, son.h)) : null,
    son_gorusme_tarihi: son?.h.tarih ?? null,
  };
}

/** Kurumun bölgesi. "Belirtilmedi" yazan şehir boş sayılır. */
const kurumBolgesi = (k: KurumKaydi) =>
  bolgeOku({ ...k, sehir: k.sehir === 'Belirtilmedi' ? null : k.sehir });

/** Bağlı kurumun bölgesi. Kullanıcı kurumu göremiyorsa hepsi boştur. */
function gorunenBolge(b: Baglam, kod: string | null) {
  const kurum = kurumBul(kod);
  return kurum && gorebilir(b, kurum.sahip_kodu) ? kurumBolgesi(kurum) : bolgeOku({});
}

function firsatSatiri(b: Baglam, f: FirsatKaydi): Sema<'CrmFirsat'> {
  const asama = asamaHaritasi.get(f.asama);
  const acik = asama?.acik ?? false;
  const olasilik = asama?.olasilik ?? 0;
  const is = siradakiIs('firsat', f.kod);
  const gorusme = sonGorusme(b, 'firsat', f.kod);
  const eksikler: Sema<'CrmEksikKodu'>[] = [];
  if (acik) {
    if (f.kisi_kodu === null) eksikler.push('kisi');
    if (f.ihtiyac === null) eksikler.push('ihtiyac');
    if (gorusme.son_gorusme === null) eksikler.push('son-gorusme');
    if (is.siradaki_is === null) eksikler.push('siradaki-is');
    if (f.beklenen_kapanis === null) eksikler.push('kapanis');
  }
  const { ozel, ...temel } = f;
  delete temel.aday_kodu;
  return {
    ...temel,
    ozel_alanlar: ozelAlanlar('firsat', ozel),
    kartvizitler: kartlar(b, 'firsat', f.kod),
    form_degerleri: {
      ...doluAlanlar({
        ad: f.ad,
        // Kullanıcının göremediği kayıt seçim listesinde yoktur. Kodu da gönderilmez.
        kurum_kodu: gorunenAd(b, kurumBul(f.kurum_kodu)) ? f.kurum_kodu : null,
        kisi_kodu: gorunenAd(b, kisiBul(f.kisi_kodu)) ? f.kisi_kodu : null,
        tutar: f.tutar,
        beklenen_kapanis: f.beklenen_kapanis,
        ihtiyac: f.ihtiyac,
      }),
      ...ozelHamDegerler('firsat', ozel),
    },
    ...gorunenBolge(b, f.kurum_kodu),
    kurum_adi: gorunenAd(b, kurumBul(f.kurum_kodu)) ?? '',
    kisi_adi: gorunenAd(b, kisiBul(f.kisi_kodu)),
    arama_telefonu: aramaTelefonu(b, 'firsat', f.kod),
    asama_adi: asama?.ad ?? '',
    acik,
    sahip_adi: ortakAdi(f.sahip_kodu),
    olasilik,
    beklenen_tutar: kurus(f.tutar * olasilik),
    kayip_nedeni_adi: f.kayip_nedeni ? (kayipNedeniAdi.get(f.kayip_nedeni) ?? null) : null,
    ...gorusme,
    eksikler,
    ...is,
  };
}

export function gorunenFirsatlar(b: Baglam): FirsatKaydi[] {
  return depo.firsatlar.filter((f) => gorebilir(b, f.sahip_kodu));
}

function kisiSatiri(
  b: Baglam,
  k: KisiKaydi,
  // Liste bütün kişiler için aynı açık fırsatları kullanır. Böylece her kişide yeniden süzülmez.
  acikFirsatlar: readonly FirsatKaydi[] = gorunenFirsatlar(b).filter(acikMi),
): Sema<'CrmKisi'> {
  return {
    kod: k.kod,
    ad: k.ad,
    unvan: k.unvan,
    etiket: k.etiket,
    taraf: k.taraf,
    sektor: k.sektor,
    isletme_turu: k.isletme_turu,
    telefon_turu: k.telefon_turu,
    eposta_turu: k.eposta_turu,
    durum: k.durum,
    kurum_kodu: k.kurum_kodu,
    telefon: k.telefon,
    eposta: k.eposta,
    ...gorunenBolge(b, k.kurum_kodu),
    kurum_adi: gorunenAd(b, kurumBul(k.kurum_kodu)),
    sahip_adi: ortakAdi(k.sahip_kodu),
    arama_telefonu: aramaTelefonu(b, 'kisi', k.kod),
    acik_firsat_sayisi: acikFirsatlar.filter((f) => f.kisi_kodu === k.kod).length,
    surum: k.surum ?? '1',
    ozel_alanlar: ozelAlanlar('kisi', k.ozel),
    kartvizitler: kartlar(b, 'kisi', k.kod),
    form_degerleri: {
      ...doluAlanlar({
        ad: k.ad,
        unvan: k.unvan,
        telefon: k.telefon,
        eposta: k.eposta,
        kurum_kodu: k.kurum_kodu,
      }),
      ...ozelHamDegerler('kisi', k.ozel),
    },
  };
}

function kurumSatiri(b: Baglam, k: KurumKaydi): Sema<'CrmKurum'> {
  const acik = gorunenFirsatlar(b).filter((f) => f.kurum_kodu === k.kod && acikMi(f));
  return {
    kod: k.kod,
    ad: k.ad,
    sektor: k.sektor,
    ...kurumBolgesi(k),
    sehir: k.sehir,
    kisi_sayisi: depo.kisiler.filter(
      (kisi) => kisi.kurum_kodu === k.kod && gorebilir(b, kisi.sahip_kodu),
    ).length,
    acik_firsat_sayisi: acik.length,
    acik_firsat_tutari: kurus(acik.reduce((toplam, f) => toplam + f.tutar, 0)),
    ...ustKurum(b, k),
    sahip_adi: ortakAdi(k.sahip_kodu),
    surum: k.surum ?? '1',
    ozel_alanlar: ozelAlanlar('kurum', k.ozel),
    kartvizitler: kartlar(b, 'kurum', k.kod),
    form_degerleri: {
      ...doluAlanlar({ ad: k.ad, sektor: k.sektor, ...bolgeOku(k) }),
      ...ozelHamDegerler('kurum', k.ozel),
    },
  };
}

/** Üst kurumun kodu ve adı. Kullanıcı üst kurumu göremiyorsa ikisi de boştur. */
function ustKurum(
  b: Baglam,
  k: KurumKaydi,
): Pick<Sema<'CrmKurum'>, 'ust_kurum_kodu' | 'ust_kurum_adi'> {
  const ust = depo.kurumlar.find((x) => x.kod === k.ust_kurum_kodu);
  return ust && gorebilir(b, ust.sahip_kodu)
    ? { ust_kurum_kodu: ust.kod, ust_kurum_adi: ust.ad }
    : { ust_kurum_kodu: null, ust_kurum_adi: null };
}

/** Kurumun alt kurumları arasında aranan kurum var mı? Zinciri yukarı doğru izler. */
function ustZincirindeMi(baslangic: string, aranan: string): boolean {
  const gorulen = new Set<string>();
  let simdiki = depo.kurumlar.find((x) => x.kod === baslangic);
  while (simdiki && !gorulen.has(simdiki.kod)) {
    if (simdiki.kod === aranan) return true;
    gorulen.add(simdiki.kod);
    const ust = simdiki.ust_kurum_kodu;
    simdiki = depo.kurumlar.find((x) => x.kod === ust);
  }
  return false;
}

/** Kaydın sahibini ve adını bulur. Kayıt yoksa `null` döner. */
export function kayitBul(tur: KayitTuru, kod: string): { sahip: string; ad: string } | null {
  switch (tur) {
    case 'aday': {
      const a = depo.adaylar.find((x) => x.kod === kod);
      return a ? { sahip: a.sahip_kodu, ad: a.ad } : null;
    }
    case 'firsat': {
      const f = depo.firsatlar.find((x) => x.kod === kod);
      return f ? { sahip: f.sahip_kodu, ad: f.ad } : null;
    }
    case 'kisi': {
      const k = kisiBul(kod);
      return k ? { sahip: k.sahip_kodu, ad: k.ad } : null;
    }
    case 'kurum': {
      const k = kurumBul(kod);
      return k ? { sahip: k.sahip_kodu, ad: k.ad } : null;
    }
    case 'talep':
      // Talebin tek sahibi yoktur. Görünürlüğünü destek uçları belirler: `gorunenTalep`.
      return null;
  }
}

/**
 * Görevin takvim cümlesi. Görev, sorumlusunun bağlı takvimlerine yazılır.
 * Sorumlu, görevin bağlı olduğu kaydın satış temsilcisidir. Bağlı takvim yoksa `null` döner.
 */
function takvimCumlesi(b: Baglam, sorumlu: string | null): string | null {
  if (sorumlu === null) return null;
  const takvimler = depo.baglantilar
    .filter(
      (x) =>
        x.kullanici === sorumlu &&
        x.durum === 'bagli' &&
        depo.baglantiKurulumu[x.tur] &&
        BAGLANTI_TURLERI[x.tur].is === 'takvim',
    )
    .map((x) => BAGLANTI_TURLERI[x.tur].ad);
  if (takvimler.length === 0) return null;
  if (kullaniciKimligi(b) !== sorumlu) return 'Bu görev sorumlusunun takvimine yazıldı.';
  return `Bu görev ${takvimler.join(' ve ')} hesabınıza yazıldı.`;
}

export function gorevSatiri(b: Baglam, g: GorevKaydi): Sema<'CrmGorev'> {
  const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
  const takvim = takvimCumlesi(b, kayit?.sahip ?? null);
  // Tamamlanma günü sözleşmede yoktur. Yanıtta dönmez.
  const alanlar: GorevKaydi = { ...g };
  delete alanlar.tamamlanma_tarihi;
  delete alanlar.durum_gorevi;
  delete alanlar.ekleyen;
  return {
    ...alanlar,
    zaman: zaman(g.bitis_tarihi),
    kayit_adi: kayit?.ad ?? '',
    arama_telefonu: aramaTelefonu(b, g.kayit_turu, g.kayit_kodu),
    // Görevin sorumlusu, bağlı olduğu kaydın satış temsilcisidir.
    sorumlu_adi: kayit ? ortakAdi(kayit.sahip) : '',
    takvimde: takvim !== null,
    takvim_cumlesi: takvim,
    ertelenebilir: !randevuGoreviMi(g),
  };
}

/** Kullanıcının görebildiği görevler. Görevin görünürlüğü bağlı olduğu kayıttan gelir. */
export function gorunenGorevler(b: Baglam): GorevKaydi[] {
  return depo.gorevler.filter((g) => {
    const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
    return kayit !== null && gorebilir(b, kayit.sahip);
  });
}

/** Kayıtta başka açık görev kalmadıysa ve kayıt açıksa yeni takip görevi önerilir. */
function siradakiOnerilir(g: GorevKaydi): boolean {
  const ayniKayit = (x: GorevKaydi) =>
    x.kayit_turu === g.kayit_turu && x.kayit_kodu === g.kayit_kodu;
  if (depo.gorevler.some((x) => x.durum === 'acik' && ayniKayit(x))) return false;
  if (g.kayit_turu === 'aday') {
    const aday = depo.adaylar.find((a) => a.kod === g.kayit_kodu);
    return aday !== undefined && aday.durum !== 'donustu' && aday.durum !== 'kayip';
  }
  if (g.kayit_turu === 'firsat') {
    const firsat = depo.firsatlar.find((f) => f.kod === g.kayit_kodu);
    return firsat !== undefined && acikMi(firsat);
  }
  return true;
}

/** Görevin pano sütunu: tamamlanan görev ayrı sütundadır, açık görev gününe göre dizilir. */
export function gorevGrubu(g: GorevKaydi): 'gecikti' | 'bugun' | 'sonra' | 'tamamlandi' {
  return g.durum === 'tamamlandi' ? 'tamamlandi' : zaman(g.bitis_tarihi);
}

function gorevSirasi(x: GorevKaydi, y: GorevKaydi): number {
  return x.bitis_tarihi.localeCompare(y.bitis_tarihi) || x.kod.localeCompare(y.kod);
}

function kayitGorevleri(b: Baglam, tur: KayitTuru, kod: string): Sema<'CrmGorev'>[] {
  return depo.gorevler
    .filter((g) => g.kayit_turu === tur && g.kayit_kodu === kod)
    .sort((x, y) => x.durum.localeCompare(y.durum) || gorevSirasi(x, y))
    .map((g) => gorevSatiri(b, g));
}

/** Yeni notun saati. Örnek sunucuda saat ilerlemez. Her yeni not bir dakika sonraya yazılır. */
export function yeniNotSaati(): string {
  const dakika = 10 * 60 + Math.max(0, depo.notlar.length - NOTLAR.length) + 1;
  return `${String(Math.floor(dakika / 60)).padStart(2, '0')}:${String(dakika % 60).padStart(2, '0')}`;
}

/** Elle yazılan görüşme mi? Sistemin yazdığı olay düzeltilmez ve silinmez. */
export function elleYazildiMi(h: HareketKaydi): boolean {
  return GORUSME_TURLERI.has(h.tur) && !h.gonderim && !h.posta && !h.karar && !h.grup;
}

/** Notu ve görüşmeyi yazan kişi ile yönetim düzeltir. Müşteri desteği silemez. */
export function yaziIzinleri(b: Baglam, yazan: { yapan: string; personel_eposta?: string }) {
  const izin = izinler(b);
  const kendisi = sizMi(b, yazan);
  return {
    duzenlenebilir: izin.kayit_yazabilir && (izin.kayit_silebilir || kendisi),
    silinebilir: izin.kayit_silebilir || (izin.kendi_kaydini_silebilir && kendisi),
  };
}

export function notSatiri(b: Baglam, n: NotKaydi): Sema<'CrmNot'> {
  const yazan = { yapan: n.yazan_kodu, personel_eposta: n.personel_eposta };
  // Görüşme sonucuyla yazılan not görüşmenin parçasıdır. Kullanıcı onu görüşmeden değiştirir.
  const kendiKaydi = n.kod.startsWith('NOT-');
  return {
    ...(kendiKaydi
      ? { ...yaziIzinleri(b, yazan), surum: n.surum ?? '1' }
      : { duzenlenebilir: false, silinebilir: false }),
    kod: n.kod,
    metin: n.metin,
    yazan_adi: n.personel_adi ?? ortakAdi(n.yazan_kodu),
    // Örnek kişilerin profil resmi yoktur. Ekran adın baş harflerini çizer.
    yazan_resmi: null,
    siz: sizMi(b, { yapan: n.yazan_kodu, personel_eposta: n.personel_eposta }),
    tarih: n.tarih,
    zaman: `${n.tarih}T${n.saat}:00+03:00`,
  };
}

function kayitNotlari(b: Baglam, tur: KayitTuru, kod: string): Sema<'CrmNot'>[] {
  // Görüşme sonucuyla yazılan not olayın içindedir. Liste onu da gösterir.
  const olayNotlari = depo.hareketler.flatMap((h): NotKaydi[] =>
    h.not_metni ? [{ ...h, metin: h.not_metni, yazan_kodu: h.yapan_kodu, saat: h.saat ?? '' }] : [],
  );
  return [...depo.notlar, ...olayNotlari]
    .filter((n) => n.kayit_turu === tur && n.kayit_kodu === kod)
    .sort((x, y) => x.tarih.localeCompare(y.tarih) || x.kod.localeCompare(y.kod))
    .map((n) => notSatiri(b, n));
}

export function hareketSatiri(b: Baglam, h: HareketKaydi): Sema<'CrmHareket'> {
  const gonderim = gonderimBul(h);
  const yazan = { yapan: h.yapan_kodu, personel_eposta: h.personel_eposta };
  return {
    ...(elleYazildiMi(h)
      ? { ...yaziIzinleri(b, yazan), surum: h.surum ?? '1' }
      : { duzenlenebilir: false, silinebilir: false }),
    gonderim: gonderim ? gonderimYaniti(gonderim, depo.eposta) : null,
    kod: h.kod,
    tur: h.tur,
    cumle: hareketCumlesi(b, h),
    ozet: hareketOzeti(h),
    tarih: h.tarih,
    kayit_turu: h.kayit_turu,
    kayit_kodu: h.kayit_kodu,
    kayit_adi: kayitBul(h.kayit_turu, h.kayit_kodu)?.ad ?? '',
    eposta: h.posta
      ? {
          yon: h.posta.yon,
          etiket: h.posta.yon === 'gelen' ? 'Gelen e-posta' : 'Giden e-posta',
          kutu_adi: BAGLANTI_TURLERI[h.posta.kutu].ad,
          gonderen: h.posta.gonderen,
          konu: h.posta.konu,
          alinti: h.posta.alinti,
        }
      : null,
  };
}

function kayitHareketleri(b: Baglam, tur: KayitTuru, kod: string): Sema<'CrmHareket'>[] {
  return depo.hareketler
    .map((h, sira) => ({ h, sira }))
    .filter(({ h }) => h.kayit_turu === tur && h.kayit_kodu === kod)
    .sort(hareketSirasi)
    .map(({ h }) => hareketSatiri(b, h));
}

/**
 * Birden çok kaydın ortak geçmişi. Kişi ve kurum sayfası müşterinin bütün geçmişini bununla görür.
 * Notlar da akışa "not" olayı olarak girer. Yeni olay önce gelir.
 */
function ortakAkis(b: Baglam, kayitlar: ReadonlyArray<[KayitTuru, string]>): Sema<'CrmHareket'>[] {
  const anahtarlar = new Set(kayitlar.map(([tur, kod]) => `${tur}:${kod}`));
  const olaylar = depo.hareketler
    .map((h, sira) => ({ h, sira }))
    .filter(({ h }) => anahtarlar.has(`${h.kayit_turu}:${h.kayit_kodu}`));
  const notlar = depo.notlar
    .filter((n) => anahtarlar.has(`${n.kayit_turu}:${n.kayit_kodu}`))
    .map((n, sira) => {
      const h: HareketKaydi = {
        kod: `HRK-${n.kod}`,
        kayit_turu: n.kayit_turu,
        kayit_kodu: n.kayit_kodu,
        tur: 'not',
        yapan_kodu: n.yazan_kodu,
        ...(n.personel_adi ? { personel_adi: n.personel_adi } : {}),
        ...(n.personel_eposta ? { personel_eposta: n.personel_eposta } : {}),
        ozet: n.metin,
        tarih: n.tarih,
      };
      return { h, sira: depo.hareketler.length + sira };
    });
  return [...olaylar, ...notlar].sort(hareketSirasi).map(({ h }) => hareketSatiri(b, h));
}

export function hareketEkle(
  b: Baglam,
  tur: KayitTuru,
  kod: string,
  sahip: string,
  olay: Pick<
    HareketKaydi,
    | 'tur'
    | 'ek'
    | 'asama'
    | 'ozet'
    | 'grup'
    | 'sonuc'
    | 'not_metni'
    | 'saat'
    | 'gonderim'
    | 'karar'
    | 'randevu'
  >,
): HareketKaydi {
  const yeni: HareketKaydi = {
    kod: sonrakiKod(
      'HRK',
      depo.hareketler.map((h) => h.kod),
    ),
    kayit_turu: tur,
    kayit_kodu: kod,
    yapan_kodu: b.ortakKodu ?? sahip,
    ...yazanBilgisi(b),
    tarih: BUGUN,
    ...olay,
  };
  depo.hareketler.push(yeni);
  return yeni;
}

/** Bildirimin alıcısı: ortağın kodu ya da yönetim ekibindeki kişinin e-postası. */
export function kullaniciKimligi(b: Baglam): string {
  return b.ortakKodu ?? `personel:${b.oturum.kullanici.eposta}`;
}

/**
 * Denetim kaydına bir satır yazar. Her yazma işleyicisi bu yardımcıyı çağırır.
 * `ne` cümlenin kişiden sonraki kısmıdır. Örnek: `“Ayşe Korkmaz” adlı aday kaydını ekledi.`
 * `degisiklikler` değişen bilgilerin eski ve yeni değeridir. Değer, kayıt değişmeden önce okunur.
 * Gerçek sunucu saati kendi saatinden alır. Örnek API bugünün saatlerini sırayla verir.
 */
export function denetimYaz(
  b: Baglam,
  eylem: DenetimEylemi,
  ne: string,
  kayit?: { kod: string; ad: string },
  degisiklikler?: readonly DenetimDegisikligi[],
): void {
  denetimSatiriYaz(
    { kimlik: kullaniciKimligi(b), ad: b.oturum.kullanici.ad },
    eylem,
    ne,
    kayit,
    degisiklikler,
  );
}

/** Oturumu olmayan müşterinin işini de yazar. Örneğin müşteri teklifi açık sayfada onayladı. */
export function denetimSatiriYaz(
  yapan: { kimlik: string; ad: string },
  eylem: DenetimEylemi,
  ne: string,
  kayit?: { kod: string; ad: string },
  degisiklikler: readonly DenetimDegisikligi[] = [],
): void {
  const bugunku = depo.denetim.filter((d) => d.zaman.startsWith(BUGUN)).length;
  depo.denetim.push({
    kod: sonrakiKod(
      'DNT',
      depo.denetim.map((d) => d.kod),
    ),
    zaman: `${BUGUN}T${ikiHane(Math.min(23, 9 + Math.floor(bugunku / 60)))}:${ikiHane(bugunku % 60)}:00+03:00`,
    yapan: yapan.kimlik,
    yapan_adi: yapan.ad,
    eylem,
    cumle: `${yapan.ad} ${ne}`,
    kayit_kodu: kayit?.kod ?? null,
    kayit_adi: kayit?.ad ?? null,
    degisiklikler,
  });
}

/**
 * Günü gelen ve geçen açık görevleri kaydın sorumlusuna hatırlatır.
 * Gerçek sunucu bunu her sabah saat 09.00'da ve bildirimler okunurken yapar.
 * Örnek API yalnız bildirimler okunurken yapar. Her görev bir kez hatırlatılır.
 * İşletme sahibi bu kuralı kapattıysa hatırlatma yazılmaz.
 */
export function hatirlatmalariUret(): void {
  const proje = ornekProje();
  if (depo.kuralAyarlari.get(proje)?.ayar.get('gorev-gunu')?.acik === false) return;
  for (const g of depo.gorevler) {
    if (g.durum !== 'acik' || !g.hatirlatma || g.bitis_tarihi > BUGUN) continue;
    const kaynak = `gorev:${g.kod}`;
    const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
    // Hatırlatma görevin projesine yazılır. Başka projenin görevi burada hatırlatılmaz.
    if (!kayit?.sahip.startsWith(`${proje}-`)) continue;
    if (depo.bildirimler.some((x) => x.kaynak === kaynak)) continue;
    depo.bildirimler.push({
      kod: sonrakiKod(
        'BLD',
        depo.bildirimler.map((x) => x.kod),
      ),
      alici: kayit.sahip,
      tur: 'hatirlatma',
      cumle:
        g.bitis_tarihi === BUGUN
          ? `“${g.baslik}” görevinin günü bugün.`
          : `“${g.baslik}” görevinin günü geçti.`,
      kayit_turu: g.kayit_turu,
      kayit_kodu: g.kayit_kodu,
      tarih: g.bitis_tarihi,
      okundu: false,
      kaynak,
    });
  }
}

/**
 * Bir kullanıcıya bildirim yazar. Olayı yapan kişi alıcının kendisiyse bildirim yazılmaz.
 * Önce bekleyen hatırlatmalar üretilir. Böylece yeni bildirim listede en üstte durur.
 */
export function bildirimEkle(
  b: Baglam,
  alici: string,
  bildirim: Pick<BildirimKaydi, 'tur' | 'cumle' | 'kayit_turu' | 'kayit_kodu'>,
): void {
  if (kullaniciKimligi(b) === alici) return;
  bildirimYaz(alici, bildirim);
}

/** Bildirimi yazar. Olayı oturumdaki kişi yapmadıysa kullanılır. Örneğin müşteri e-posta yazdıysa. */
export function bildirimYaz(
  alici: string,
  bildirim: Pick<BildirimKaydi, 'tur' | 'cumle' | 'kayit_turu' | 'kayit_kodu'>,
): void {
  hatirlatmalariUret();
  depo.bildirimler.push({
    kod: sonrakiKod(
      'BLD',
      depo.bildirimler.map((x) => x.kod),
    ),
    alici,
    tarih: BUGUN,
    okundu: false,
    ...bildirim,
  });
}

/** Geciken görev önerisi her kayıt türünde aynıdır. */
function gecikenOnerisi(tur: KayitTuru, kod: string): Sema<'CrmOneri'>[] {
  const geciken = acikGorevler(tur, kod).filter((g) => zaman(g.bitis_tarihi) === 'gecikti').length;
  if (geciken === 0) return [];
  return [
    {
      kimlik: 'geciken-gorev',
      metin: 'Geciken görevi bugün tamamlayın.',
      neden: `Bu kayıtta ${geciken} görev gecikti.`,
    },
  ];
}

/** Müşterinin son görüşmeden sonra telefonu açmadığı ayrı günlerin sayısı. */
function acilmayanGunSayisi(kod: string): number {
  const gunler = new Set<string>();
  const olaylar = depo.hareketler.filter(
    (h) => h.kayit_turu === 'aday' && h.kayit_kodu === kod && h.grup,
  );
  for (const h of olaylar.reverse()) {
    if (h.grup !== 'arama' || (h.sonuc !== 'acmadi' && h.sonuc !== 'tekrar-aranacak')) break;
    if (h.sonuc === 'acmadi') gunler.add(h.tarih);
  }
  return gunler.size;
}

/** Durum gruplarının önerdiği sıradaki adım. */
function durumOnerileri(a: AdayKaydi): Sema<'CrmOneri'>[] {
  const g = adayGruplari(a);
  const eposta = (neden: string) => ({
    kimlik: 'tanitim-epostasi',
    metin: 'Tanıtım e-postası gönderin.',
    neden,
  });
  if (g.eposta_durumu === 'yanit-geldi' && g.adim === 'arama') {
    return [
      {
        kimlik: 'yanit-geldi',
        metin: 'Müşteriyi arayın.',
        neden: 'Müşteri tanıtım e-postanızı yanıtladı.',
      },
    ];
  }
  if (g.ilgi === 'bilgi-istedi' && g.eposta_durumu === 'gonderilmedi') {
    return [eposta('Müşteri bilgi istedi.')];
  }
  if (g.arama === 'acmadi' && acilmayanGunSayisi(a.kod) >= ACILMAYAN_GUN_SINIRI) {
    const neden = `Müşteri ${ACILMAYAN_GUN_SINIRI} ayrı gün telefonu açmadı.`;
    if (g.eposta_durumu === 'gonderilmedi' && a.eposta) return [eposta(neden)];
    return [{ kimlik: 'ulasilamadi', metin: 'Durumu “Ulaşılamadı” yapabilirsiniz.', neden }];
  }
  return [];
}

/** Öneriyi kural üretir. Yapay zekâ kullanılmaz. */
function adayOnerileri(a: AdayKaydi): Sema<'CrmOneri'>[] {
  if (a.durum === 'kayip' || a.durum === 'donustu') return [];
  const oneriler = [...gecikenOnerisi('aday', a.kod), ...durumOnerileri(a)];
  if (a.durum === 'yeni' && a.son_temas_tarihi === null) {
    // Kullanıcı arama gününü kaydettiyse cümle o günü yazar.
    const kayitli = acikGorevler('aday', a.kod).find(
      (g) => g.baslik === ILK_ARAMA_BASLIGI && g.bitis_tarihi >= BUGUN,
    );
    oneriler.push({
      kimlik: 'ilk-arama',
      metin: ilkAramaMetni(kayitli?.bitis_tarihi ?? ilkIsGunu(BUGUN), BUGUN),
      neden: 'Bu adayla henüz görüşmediniz.',
    });
  }
  if (a.durum === 'uygun') {
    oneriler.push({
      kimlik: 'firsata-donustur',
      metin: 'Adayı fırsata dönüştürün.',
      neden: 'Aday satışa uygun bulundu.',
    });
  }
  if (acikGorevler('aday', a.kod).length === 0) {
    oneriler.push({
      kimlik: 'is-yok',
      metin: 'Sıradaki işi görev olarak ekleyin.',
      neden: 'Bu kayıtta açık görev yok.',
    });
  }
  return oneriler;
}

function firsatOnerileri(f: FirsatKaydi): Sema<'CrmOneri'>[] {
  if (!acikMi(f)) return [];
  const oneriler = gecikenOnerisi('firsat', f.kod);
  if (f.asama === 'pazarlik') {
    oneriler.push({
      kimlik: 'sozlesme',
      metin: 'Sözleşme taslağını hazırlayın.',
      neden: 'Fırsat pazarlık aşamasında.',
    });
  }
  if (acikGorevler('firsat', f.kod).length === 0) {
    oneriler.push({
      kimlik: 'is-yok',
      metin: 'Sıradaki işi görev olarak ekleyin.',
      neden: 'Bu kayıtta açık görev yok.',
    });
  }
  return oneriler;
}

/** Bu durumlar günü sormaz, günü sistem bulur. Ekran aynı günü hazır gösterir. */
const onerilenGunler = () => ({ acmadi: sonrakiIsGunu(BUGUN), gelmedi: BUGUN });

/** Hiç aranmamış ve açık görevi olmayan adayda ilk arama günü önerilir. */
function takipOnerileri(a: AdayKaydi): Sema<'CrmTakipOnerileri'> {
  const ilk =
    a.durum === 'yeni' &&
    adayGruplari(a).arama === 'aranacak' &&
    acikGorevler('aday', a.kod).length === 0;
  return {
    ilk_arama: ilk ? ilkIsGunu(BUGUN) : null,
    durumlar: Object.entries(onerilenGunler()).map(([durum, tarih]) => ({ durum, tarih })),
  };
}

/** Fırsata dönüşen adayın fırsatı. Kullanıcı fırsatı göremiyorsa nedeni yazar. */
function donusenFirsat(b: Baglam, a: AdayKaydi): Sema<'CrmDonusenFirsat'> | null {
  if (a.durum !== 'donustu') return null;
  const firsat = depo.firsatlar.find((f) => f.aday_kodu === a.kod);
  if (firsat && gorebilir(b, firsat.sahip_kodu)) {
    return { kod: firsat.kod, ad: firsat.ad, cumle: null };
  }
  const cumle = firsat
    ? 'Bu fırsatı görme izniniz yok. Fırsatın satış temsilcisine sorun.'
    : 'Fırsat kaydı bulunamadı. Kayıt silinmiş olabilir.';
  return { kod: null, ad: null, cumle };
}

export function adayAyrintisi(b: Baglam, a: AdayKaydi): Sema<'CrmAdayAyrintisi'> {
  return {
    aday: adaySatiri(a),
    form_degerleri: adayFormDegerleri(a),
    duzenleme: adayDuzenlemesi(b, a),
    destek_talepleri: talepBulucu(b, 'aday', a.kod),
    gorevler: kayitGorevleri(b, 'aday', a.kod),
    notlar: kayitNotlari(b, 'aday', a.kod),
    hareketler: kayitHareketleri(b, 'aday', a.kod),
    oneriler: adayOnerileri(a),
    takip_onerileri: takipOnerileri(a),
    donusen_firsat: donusenFirsat(b, a),
    kisiler: kisiSatirlari(b, 'aday', a.kod),
  };
}

/** Fırsatların toplam tutarı. Satış toplamını göremeyen rolde boştur. */
function tutarToplami(b: Baglam, firsatlar: readonly Pick<FirsatKaydi, 'tutar'>[]): number | null {
  if (!izinler(b).satis_raporu_gorebilir) return null;
  return kurus(firsatlar.reduce((toplam, f) => toplam + f.tutar, 0));
}

function asamalar(
  b: Baglam,
  firsatlar: readonly Pick<FirsatKaydi, 'asama' | 'tutar'>[],
): Sema<'CrmAsama'>[] {
  return ASAMALAR.map((a) => {
    const icindekiler = firsatlar.filter((f) => f.asama === a.kod);
    return {
      ...a,
      firsat_sayisi: icindekiler.length,
      toplam_tutar: tutarToplami(b, icindekiler),
    };
  });
}

/** Fırsatın taşınabileceği sıradaki aşama. Kapalı fırsatta yoktur. */
function sonrakiAsama(f: FirsatKaydi): Sema<'CrmSecenek'> | null {
  const simdiki = asamaHaritasi.get(f.asama);
  if (!simdiki?.acik) return null;
  const sonraki = [...ASAMALAR].sort((x, y) => x.sira - y.sira).find((a) => a.sira > simdiki.sira);
  return sonraki ? { kod: sonraki.kod, ad: sonraki.ad } : null;
}

/** Fırsatın ilgili kişisi ve telefonu. Kişi görülemiyorsa boştur. */
function ilgiliKisi(b: Baglam, f: FirsatKaydi): Sema<'CrmFirsatAyrintisi'>['ilgili_kisi'] {
  const kisi = depo.kisiler.find((k) => k.kod === f.kisi_kodu);
  if (!kisi || !gorebilir(b, kisi.sahip_kodu)) return null;
  // Örnek veride fırsat adayını tutmaz. "Aramayın" kuralını fırsatta yalnız backend uygular.
  return { kod: kisi.kod, ad: kisi.ad, telefon: kisi.telefon, aranmasin: false };
}

function firsatAyrintisi(b: Baglam, f: FirsatKaydi): Sema<'CrmFirsatAyrintisi'> {
  return {
    firsat: firsatSatiri(b, f),
    kisiler: kisiSatirlari(b, 'firsat', f.kod),
    ilgili_kisi: ilgiliKisi(b, f),
    destek_talepleri: talepBulucu(b, 'firsat', f.kod),
    asamalar: asamalar(b, gorunenFirsatlar(b)),
    sonraki_asama: sonrakiAsama(f),
    gorevler: kayitGorevleri(b, 'firsat', f.kod),
    notlar: kayitNotlari(b, 'firsat', f.kod),
    hareketler: kayitHareketleri(b, 'firsat', f.kod),
    oneriler: firsatOnerileri(f),
    kayip_nedenleri: KAYIP_NEDENLERI.map((n) => ({ kod: n.kod, ad: n.ad })),
  };
}

/** İşi olan kayıt önce gelir. Günü en yakın iş en üsttedir. */
/** Ada göre sıra. Adlar eşitse kodu küçük olan önce gelir. Böylece sıra her istekte aynıdır. */
function adSirasi(x: { ad: string; kod: string }, y: { ad: string; kod: string }): number {
  return x.ad.localeCompare(y.ad, 'tr') || x.kod.localeCompare(y.kod);
}

function isSirasi(
  x: { siradaki_is_tarihi: string | null; kod: string },
  y: { siradaki_is_tarihi: string | null; kod: string },
): number {
  if (x.siradaki_is_tarihi === null && y.siradaki_is_tarihi === null) {
    // Gerçek kayıtlarda en yeni kayıt üstte durur. Yeni gelen aday böylece hemen görünür.
    return CRM_KIPI ? y.kod.localeCompare(x.kod) : x.kod.localeCompare(y.kod);
  }
  if (x.siradaki_is_tarihi === null) return 1;
  if (y.siradaki_is_tarihi === null) return -1;
  return x.siradaki_is_tarihi.localeCompare(y.siradaki_is_tarihi) || x.kod.localeCompare(y.kod);
}

export async function govdeOku(request: Request): Promise<Alanlar | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Alanlar) : null;
}

export function nesne(deger: unknown): Alanlar {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger)
    ? (deger as Alanlar)
    : {};
}

export function metin(deger: unknown): string | null {
  return typeof deger === 'string' && deger.trim().length > 0 ? deger.trim() : null;
}

/**
 * Formdan gelen bağ. Boş gelen bağ kalkar.
 * Kullanıcının göremediği bağ formda yazmaz, bu yüzden boş gelse de kayıtta kalır.
 */
export function bagiOku(gelen: unknown, eski: string | null, eskiAd: string | null): string | null {
  return metin(gelen) ?? (eski !== null && eskiAd === null ? eski : null);
}

/** Şemalardaki seçim listeleri: kullanıcının görebildiği kurumlar ve kişiler. */
export function secenekler(b: Baglam) {
  return {
    kurumlar: depo.kurumlar
      .filter((k) => gorebilir(b, k.sahip_kodu))
      .map((k) => ({ kod: k.kod, ad: k.ad })),
    kisiler: depo.kisiler
      .filter((k) => gorebilir(b, k.sahip_kodu))
      .map((k) => ({ kod: k.kod, ad: k.ad })),
    // Açık özel alanların hepsi. Şema kendi kayıt türünün alanlarını seçer.
    ozelAlanlar: depo.ozelAlanlar.filter((a) => a.etkin),
    // Teklif formu yalnız açık ürünü seçtirir.
    urunler: depo.urunler.filter((u) => u.etkin).map((u) => ({ kod: u.kod, ad: u.ad })),
    firsatlar: gorunenFirsatlar(b).map((f) => ({ kod: f.kod, ad: f.ad })),
    adaylar: depo.adaylar
      .filter((a) => gorebilir(b, a.sahip_kodu))
      .map((a) => ({ kod: a.kod, ad: a.ad })),
    // Personel kaydı başkası adına girer. Ortak yalnız kendi adına girer.
    temsilciler: b.personel
      ? [...ortakHaritasi.values()]
          .filter((o) => gorebilir(b, o.kod))
          .map((o) => ({ kod: o.kod, ad: o.ad }))
          .sort((x, y) => x.ad.localeCompare(y.ad, 'tr'))
      : [],
  };
}

/** Formun alanları. Denetim satırı alanın adını ve seçimin adını buradan okur. */
export const formAlanlari = (b: Baglam, form: FormAdi) =>
  formSemasi(form, secenekler(b))?.properties ?? {};

/** Kaydın düzenleme formundaki değerleri. Denetim satırında bağlı kaydın kodu değil adı yazar. */
const firsatDegerleri = (f: FirsatKaydi) => ({
  ...ozelHamDegerler('firsat', f.ozel),
  ad: f.ad,
  kurum_kodu: kurumBul(f.kurum_kodu)?.ad,
  kisi_kodu: kisiBul(f.kisi_kodu)?.ad,
  tutar: f.tutar,
  beklenen_kapanis: f.beklenen_kapanis,
  ihtiyac: f.ihtiyac,
});
const kisiDegerleri = (k: KisiKaydi) => ({
  ...ozelHamDegerler('kisi', k.ozel),
  ad: k.ad,
  unvan: k.unvan,
  telefon: k.telefon,
  eposta: k.eposta,
  kurum_kodu: kurumBul(k.kurum_kodu)?.ad,
});
const kurumDegerleri = (k: KurumKaydi) => ({
  ...ozelHamDegerler('kurum', k.ozel),
  ad: k.ad,
  sektor: k.sektor,
  ...bolgeOku(k),
});

/** Değişen durum grupları. Bir seçim öteki grupları da değiştirebilir. */
function durumFarklari(proje: string, eski: GrupBilgisi, yeni: GrupBilgisi) {
  return [
    ...(['arama', 'ilgi', 'tanisma', 'abonelik'] as const).flatMap((grup) =>
      fark(
        grupBul(proje, grup)?.ad ?? grup,
        durumBul(proje, grup, eski[grup])?.ad,
        durumBul(proje, grup, yeni[grup])?.ad,
      ),
    ),
    ...fark('İlgisini çeken konu', konuBul(proje, eski.konu)?.ad, konuBul(proje, yeni.konu)?.ad),
    ...fark('Müşterinin nedeni', nedenBul(proje, eski.neden)?.ad, nedenBul(proje, yeni.neden)?.ad),
  ];
}

/** Formun şemasını kurar ve gelen alanları doğrular. */
export function formuDogrula(b: Baglam, form: FormAdi, alanlar: unknown) {
  return semaylaDogrula(formSemasi(form, secenekler(b)), nesne(alanlar));
}

/** Karşılaştırma için sadeleştirir: küçük harf, boşluksuz, şirket eki ve noktalama olmadan. */
export function sade(deger: string | null | undefined): string {
  return (deger ?? '')
    .toLocaleLowerCase('tr')
    .replace(/(^|\s)(a\.?\s?ş\.?|ltd\.?\s?şti\.?)(?=\s|$)/g, ' ')
    .replace(/[^\p{L}\p{N}@+]/gu, '');
}

/**
 * Yeni adaya benzeyen aday ve kişiler. Yalnız kullanıcının görebildiği kayıtlar döner.
 * Ad, yalnız kurumla birlikte eşleşir. `haric` düzenlenen adayın kodudur.
 */
export function benzerKayitlar(
  b: Baglam,
  alanlar: Alanlar,
  haric?: string,
): Sema<'CrmMukerrerKaydi'>[] {
  const eposta = sade(metin(alanlar.eposta));
  const telefon = numaraAnahtari(metin(alanlar.telefon));
  const kurum = sade(metin(alanlar.kurum_adi));
  const adVeKurum = `${sade(metin(alanlar.ad))}|${kurum}`;
  const uyar = (k: { eposta: string | null; telefon: string | null }) =>
    (eposta.length > 0 && sade(k.eposta) === eposta) ||
    (telefon.length > 0 && numaraAnahtari(k.telefon) === telefon);
  const adaylar = depo.adaylar
    .filter((a) => gorebilir(b, a.sahip_kodu))
    .filter((a) => a.kod !== haric)
    .filter((a) => uyar(a) || (kurum && `${sade(a.ad)}|${sade(a.kurum_adi)}` === adVeKurum))
    .map((a) => ({
      kayit_turu: 'aday' as const,
      kayit_kodu: a.kod,
      ad: a.ad,
      aciklama: a.kurum_adi
        ? `${a.kurum_adi} adlı kurumdan bir aday.`
        : 'Kurumu yazılmamış bir aday.',
    }));
  const kisiler = depo.kisiler
    .filter((k) => gorebilir(b, k.sahip_kodu))
    .filter(uyar)
    .map((k) => ({
      kayit_turu: 'kisi' as const,
      kayit_kodu: k.kod,
      ad: k.ad,
      aciklama: 'Kişiler listesinde kayıtlı.',
    }));
  return [...adaylar, ...kisiler];
}

/** İstekteki kaydı bulur ve yetkiyi denetler. Hata varsa yanıtı döner. */
function istekKaydi(b: Baglam, govde: Alanlar | null) {
  const tur = govde?.kayit_turu;
  const kod = govde?.kayit_kodu;
  if (typeof tur !== 'string' || !KAYIT_TURLERI.has(tur) || typeof kod !== 'string') {
    return hata(400, 'kayit-gecersiz', 'İşlemin yapılacağı kaydı gönderin.');
  }
  const kayit = kayitBul(tur as KayitTuru, kod);
  if (!kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
  return { tur: tur as KayitTuru, kod, sahip: kayit.sahip, ad: kayit.ad };
}

export function kisiAyrintisi(b: Baglam, k: KisiKaydi): Sema<'CrmKisiAyrintisi'> {
  const firsatlar = gorunenFirsatlar(b).filter((f) => f.kisi_kodu === k.kod);
  return {
    kisi: kisiSatiri(b, k),
    destek_talepleri: talepBulucu(b, 'kisi', k.kod),
    firsatlar: firsatlar.map((f) => firsatSatiri(b, f)),
    notlar: kayitNotlari(b, 'kisi', k.kod),
    hareketler: ortakAkis(b, [
      ['kisi', k.kod],
      ...firsatlar.map((f): [KayitTuru, string] => ['firsat', f.kod]),
    ]),
  };
}

export function kurumAyrintisi(b: Baglam, k: KurumKaydi): Sema<'CrmKurumAyrintisi'> {
  const kisiler = depo.kisiler.filter(
    (kisi) => kisi.kurum_kodu === k.kod && gorebilir(b, kisi.sahip_kodu),
  );
  const firsatlar = gorunenFirsatlar(b).filter((f) => f.kurum_kodu === k.kod);
  return {
    kurum: kurumSatiri(b, k),
    destek_talepleri: talepBulucu(b, 'kurum', k.kod),
    alt_kurumlar: depo.kurumlar
      .filter((alt) => alt.ust_kurum_kodu === k.kod && gorebilir(b, alt.sahip_kodu))
      .map((alt) => ({ kod: alt.kod, ad: alt.ad }))
      .sort((x, y) => x.ad.localeCompare(y.ad, 'tr')),
    kisiler: kisiler
      .map((kisi) => kisiSatiri(b, kisi))
      .sort((x, y) => x.ad.localeCompare(y.ad, 'tr')),
    firsatlar: firsatlar.map((f) => firsatSatiri(b, f)),
    notlar: kayitNotlari(b, 'kurum', k.kod),
    hareketler: ortakAkis(b, [
      ['kurum', k.kod],
      ...kisiler.map((kisi): [KayitTuru, string] => ['kisi', kisi.kod]),
      ...firsatlar.map((f): [KayitTuru, string] => ['firsat', f.kod]),
    ]),
  };
}

/** Kişi ve kurum formunun değerlerini şemayla doğrular. İçe aktarma düzenleme formunun kuralını kullanır. */
export function kayitAlanlariniDogrula(
  b: Baglam,
  form: 'kisi' | 'kurum' | 'kisi-duzenle' | 'kurum-duzenle',
  alanlar: unknown,
) {
  return formuDogrula(b, form, alanlar);
}

/** Aday formunun değerlerini şemayla doğrular. İçe aktarma da aynı kuralı kullanır. */
export function adayAlanlariniDogrula(b: Baglam, alanlar: unknown) {
  return formuDogrula(b, 'aday', alanlar);
}

/** Doğrulanmış alanlardan aday kaydı oluşturur ve geçmişe yazar. */
export function adayOlustur(b: Baglam, alanlar: Alanlar): AdayKaydi {
  const ozel = ozelDegerleriOku('aday', alanlar);
  const yeni: AdayKaydi = {
    kod: sonrakiKod(
      'ADY',
      depo.adaylar.map((a) => a.kod),
    ),
    ad: String(alanlar.ad),
    kurum_adi: metin(alanlar.kurum_adi) ?? '',
    telefon: metin(alanlar.telefon),
    eposta: metin(alanlar.eposta),
    kaynak: alanlar.kaynak as AdayKaydi['kaynak'],
    durum: 'yeni',
    // Şema, personelin yalnız listedeki kişiyi seçmesine izin verir.
    sahip_kodu: b.ortakKodu ?? metin(alanlar.sahip_kodu) ?? varsayilanSahip(b),
    kayit_tarihi: BUGUN,
    son_temas_tarihi: null,
    ihtiyac: metin(alanlar.ihtiyac),
    unvan: metin(alanlar.unvan),
    ...bolgeOku(alanlar),
    ozel,
    surum: '1',
  };
  depo.adaylar.push(yeni);
  hareketEkle(b, 'aday', yeni.kod, yeni.sahip_kodu, { tur: 'kayit' });
  // Kaydı başkası girdiyse satış temsilcisi haber alır.
  bildirimEkle(b, yeni.sahip_kodu, {
    tur: 'atama',
    cumle: `${b.oturum.kullanici.ad} “${yeni.ad}” adlı adayı sizin adınıza kaydetti.`,
    kayit_turu: 'aday',
    kayit_kodu: yeni.kod,
  });
  return yeni;
}

/** Kaydın özel alanlarının ham değerleri. Koşullu filtre bu değerlere bakar. */
function ozelOkuyucu(liste: ListeAdi): (kod: string) => OzelDegerler | undefined {
  const kaynak = {
    aday: depo.adaylar,
    firsat: depo.firsatlar,
    kisi: depo.kisiler,
    kurum: depo.kurumlar,
    gorev: [],
    talep: [],
  }[liste];
  const harita = new Map(kaynak.map((k) => [k.kod, k.ozel]));
  return (kod) => harita.get(kod);
}

/** Listeyi sorgudaki koşullu filtreyle süzer ve istenen sütuna göre sıralar. */
export function suz<T extends { kod: string }>(
  liste: ListeAdi,
  sorgu: URLSearchParams,
  satirlar: readonly T[],
): T[] | OrnekYanit {
  const hedef = ozelAlanHedefi(liste);
  return listeyiSuz(
    liste,
    sorgu,
    satirlar,
    hedef ? etkinOzelAlanlar(hedef) : [],
    ozelOkuyucu(liste),
  );
}

/** Filtre penceresinin sayıları. Satırlar arama ve durum seçiminden geçmiştir. */
export function listeOzeti<T extends { kod: string }>(
  liste: ListeAdi,
  sorgu: URLSearchParams,
  satirlar: readonly T[],
) {
  const hedef = ozelAlanHedefi(liste);
  const ozelAlanlar = hedef ? etkinOzelAlanlar(hedef) : [];
  return listeninOzeti(liste, sorgu, satirlar, ozelAlanlar, ozelOkuyucu(liste));
}

type KayitListesi = Exclude<ListeAdi, 'talep'>;
type ListeSatiri = {
  aday: Sema<'CrmAday'>;
  firsat: Sema<'CrmFirsat'>;
  kisi: Sema<'CrmKisi'>;
  kurum: Sema<'CrmKurum'>;
  gorev: Sema<'CrmGorev'>;
};

const SATIR_URETICILERI: {
  [K in KayitListesi]: (b: Baglam) => ListeSatiri[K][];
} = {
  aday: (b) =>
    depo.adaylar
      .filter((a) => gorebilir(b, a.sahip_kodu))
      .map(adaySatiri)
      .sort(isSirasi),
  firsat: (b) =>
    gorunenFirsatlar(b)
      .map((f) => firsatSatiri(b, f))
      .sort(isSirasi),
  kisi: (b) => {
    const acikFirsatlar = gorunenFirsatlar(b).filter(acikMi);
    return depo.kisiler
      .filter((k) => gorebilir(b, k.sahip_kodu))
      .map((k) => kisiSatiri(b, k, acikFirsatlar))
      .sort(adSirasi);
  },
  kurum: (b) =>
    depo.kurumlar
      .filter((k) => gorebilir(b, k.sahip_kodu))
      .map((k) => kurumSatiri(b, k))
      .sort(adSirasi),
  gorev: (b) =>
    gorunenGorevler(b)
      .sort(gorevSirasi)
      .map((g) => gorevSatiri(b, g)),
};

/** Satırda olmayan aranan alanlar: fırsatın kişisinin ve görevin bağlı kaydının telefonu ile e-postası. */
function iletisimEki(b: Baglam, liste: KayitListesi, satir: object) {
  const s = satir as Partial<Sema<'CrmFirsat'> & Sema<'CrmGorev'>>;
  const kod = liste === 'firsat' ? s.kisi_kodu : liste === 'gorev' ? s.kayit_kodu : null;
  if (!kod) return {};
  const kayit = [...depo.kisiler, ...depo.adaylar].find((k) => k.kod === kod);
  return kayit && gorebilir(b, kayit.sahip_kodu)
    ? { iletisim_telefonu: kayit.telefon, iletisim_epostasi: kayit.eposta }
    : {};
}

/** Kullanıcının gördüğü satırlar, listenin kendi sırasıyla. Arama metni boşsa bütün satırlar döner. */
export function listeSatirlari<K extends KayitListesi>(
  b: Baglam,
  liste: K,
  ara = '',
): ListeSatiri[K][] {
  const satirlar = SATIR_URETICILERI[liste](b);
  if (ara === '') return satirlar;
  return satirlar.filter((s) => satirUyar(ara, liste, { ...s, ...iletisimEki(b, liste, s) }));
}

const ARAMAYIN = (durum: 403 | 409) =>
  hata(
    durum,
    'aramayin',
    durum === 403
      ? 'Bu müşteri aranmak istemiyor. Kaydı yalnız yönetim yeniden açar.'
      : 'Bu müşteri aranmak istemiyor. Önce Arama durumunu değiştirin.',
  );

type Cevaplar = Sema<'CrmDurumCevaplari'>;
const EKSIK_CUMLELERI: Record<string, string> = {
  tarih: 'Günü seçin.',
  saat: 'Saati seçin.',
  neden: 'Nedeni seçin.',
};

/** Durumun sorduğu bilgileri okur ve denetler. Yanlış bilgide hata cümlesi döner. */
export function cevaplariOku(
  b: Baglam,
  sorular: readonly Sema<'CrmDurumSorusu'>[],
  gelen: unknown,
): Cevaplar | string {
  const girdiler = Object.entries((gelen ?? {}) as Record<string, unknown>)
    .map(([ad, d]): [string, unknown] => [ad, typeof d === 'string' ? d.trim() : d])
    .filter(([, d]) => d !== null && d !== undefined && d !== '');
  if (!girdiler.every(([ad]) => sorular.some((s) => s.alan === ad))) {
    return 'Bu durum gönderdiğiniz bilgiyi sormaz.';
  }
  if (!girdiler.every(([, d]) => typeof d === 'string')) return 'Bilgileri metin olarak gönderin.';
  const cevap = Object.fromEntries(girdiler) as Cevaplar;
  const eksik = sorular.find((s) => s.zorunlu && !cevap[s.alan]);
  if (eksik) return EKSIK_CUMLELERI[eksik.alan] ?? 'Bilgiyi yazın.';
  if (cevap.saat && !cevap.tarih) return 'Günü seçin.';
  if (cevap.tarih) {
    const gun = new Date(`${cevap.tarih}T00:00:00Z`);
    if (Number.isNaN(gun.getTime()) || gun.toISOString().slice(0, 10) !== cevap.tarih) {
      return 'Gün takvimde yok. Günü düzeltin.';
    }
    if (cevap.tarih < BUGUN) return 'Gün bugünden önce olamaz.';
  }
  if (cevap.saat && !/^([01]\d|2[0-3]):[0-5]\d$/.test(cevap.saat)) return 'Saati 14:30 gibi yazın.';
  if (cevap.konu && !konuBul(b.proje, cevap.konu)) return 'Konuyu listeden seçin.';
  if (cevap.neden && !nedenBul(b.proje, cevap.neden)) return 'Nedeni listeden seçin.';
  if (cevap.telefon && !/^\+\d[\d ]{8,18}$/.test(cevap.telefon)) {
    return 'Telefonu ülke koduyla yazın. Örnek: +90 555 000 00 00.';
  }
  return cevap;
}

/** Durumun açtığı görev: başlık ve gün. Durum görev açmıyorsa `null` döner. */
function durumGorevi(
  b: Baglam,
  grup: ElleGrup,
  durum: string,
  cevap: Cevaplar,
): { baslik: string; bitis_tarihi: string } | null {
  if (durum === 'acmadi') {
    return { baslik: 'Müşteriyi yeniden arayın.', bitis_tarihi: onerilenGunler().acmadi };
  }
  if (durum === 'gelmedi') return { baslik: 'Müşteriden yeni gün isteyin.', bitis_tarihi: BUGUN };
  if (!cevap.tarih) return null;
  let baslik = 'Müşteriyi yeniden arayın.';
  if (grup === 'tanisma') {
    baslik = kol(b.proje) === 'segika' ? 'Demoyu yapın.' : 'Kurulum görüşmesini yapın.';
  } else if (durum === 'denemede') baslik = 'Deneme bugün bitiyor. Müşteriyi arayın.';
  else if (durum === 'karar-bekliyor') baslik = 'Müşterinin kararını sorun.';
  return {
    baslik: cevap.saat ? `${baslik} Saat ${cevap.saat}.` : baslik,
    bitis_tarihi: cevap.tarih,
  };
}

/** Geçmişteki olayın altına yazılan cümleler. */
function durumOzeti(b: Baglam, cevap: Cevaplar): string | undefined {
  const cumleler = [
    cevap.tarih
      ? `Seçilen gün ${haftaGunluTarih(cevap.tarih)}${cevap.saat ? ` saat ${cevap.saat}` : ''}.`
      : '',
    cevap.konu ? `Müşterinin ilgisini “${konuBul(b.proje, cevap.konu)?.ad}” konusu çekti.` : '',
    cevap.neden ? `Müşterinin nedeni “${nedenBul(b.proje, cevap.neden)?.ad}” oldu.` : '',
    cevap.telefon ? 'Yeni numara yazıldı.' : '',
  ].filter(Boolean);
  return cumleler.join(' ') || undefined;
}

/** Önceki durumun açtığı görev kapanır. Kişinin kendi yazdığı göreve dokunulmaz. */
export function durumGorevleriniKapat(kod: string, kapandi: boolean) {
  const acikDurumGorevi = (g: GorevKaydi) =>
    g.durum_gorevi === true && g.durum === 'acik' && g.kayit_kodu === kod;
  if (kapandi) depo.gorevler = depo.gorevler.filter((g) => !acikDurumGorevi(g));
  for (const g of depo.gorevler.filter(acikDurumGorevi)) {
    g.durum = 'tamamlandi';
    g.tamamlanma_tarihi = BUGUN;
  }
}

/** Adayın bir grubunda yeni durum seçer. Kural sunucudaki `aday_durumu.py` dosyasıyla aynıdır. */
/** Listenin süzgecine uyan adaylar, listenin sırasıyla. Önceki ve sıradaki aday da bunu kullanır. */
export function suzulenAdaylar(b: Baglam, sorgu: URLSearchParams) {
  const durum = sorgu.get('durum');
  const adim = sorgu.get('adim');
  if (
    (durum !== null && !ADAY_DURUMLARI.has(durum)) ||
    (adim !== null && !ADAY_ADIMLARI.has(adim))
  ) {
    return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
  }
  const ara = aramaOku(sorgu);
  return suz(
    'aday',
    sorgu,
    listeSatirlari(b, 'aday', ara)
      .filter((a) => durum === null || a.durum === durum)
      .filter((a) => adim === null || a.adim === adim),
  );
}

/** Hiç aranmamış müşteri "yeniden" aranmaz. */
export const takipBasligi = (a: AdayKaydi) =>
  adayGruplari(a).arama === 'aranacak' ? ILK_ARAMA_BASLIGI : TAKIP_BASLIGI;
const TAKIP_BASLIGI = 'Müşteriyi yeniden arayın.';
/** Yeni adayın ilk aramasını hatırlatan görevin başlığı. */
const ILK_ARAMA_BASLIGI = 'Müşteriyi arayın.';
export const takipCumlesi = (gun: string | null | undefined) =>
  gun ? `Sonraki takip günü ${haftaGunluTarih(gun)}.` : null;

/** Görüşme sonucunun durumla birlikte yazılan bilgisi: not, takip günü ve görüşme türü. */
export interface SonucBilgisi {
  not: string | null;
  takip: string | null;
  tur: HareketKaydi['tur'] | null;
}

export function takipGoreviAc(a: AdayKaydi, baslik: string, bitis_tarihi: string) {
  depo.gorevler.push({
    kod: sonrakiKod(
      'GRV',
      depo.gorevler.map((g) => g.kod),
    ),
    baslik,
    bitis_tarihi,
    durum: 'acik',
    kayit_turu: 'aday',
    kayit_kodu: a.kod,
    hatirlatma: true,
    durum_gorevi: true,
    surum: '1',
  });
}

export function durumYaz(
  b: Baglam,
  a: AdayKaydi,
  govde: Record<string, unknown> | null,
  ek?: SonucBilgisi,
) {
  const grup = grupBul(b.proje, govde?.grup);
  if (grup?.otomatik) {
    return hata(400, 'durum-gecersiz', 'E-posta durumunu CRM kendisi değiştirir.');
  }
  const durum = grup ? durumBul(b.proje, grup.kod, govde?.durum) : null;
  if (!grup || !durum) {
    return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
  }
  const cevap = cevaplariOku(b, durum.sorular, govde?.cevaplar);
  if (typeof cevap === 'string') return hata(400, 'alan-gecersiz', cevap);
  const eski = adayGruplari(a);
  if (eski.arama === 'aramayin') {
    if (!b.personel) return ARAMAYIN(403);
    if (grup.kod !== 'arama') return ARAMAYIN(409);
  } else if (
    a.durum === 'donustu' &&
    grup.kod !== 'abonelik' &&
    !(grup.kod === 'arama' && durum.kod === 'aramayin')
  ) {
    return hata(
      409,
      'durum-uygun-degil',
      'Bu aday fırsata dönüştü. Yalnız Abonelik durumunu değiştirebilirsiniz.',
    );
  }
  const planlandi = grup.kod === 'tanisma' && durum.kod === 'planlandi';
  const { tarih, saat } = cevap;
  if (planlandi && tarih && saat) {
    if (saatGectiMi(tarih, saat)) {
      return hata(400, 'alan-gecersiz', 'Bu saat geçti. Daha sonraki bir saati seçin.');
    }
    if (saatDoluMu(depo.randevular, a, tarih, saat)) {
      return hata(409, 'saat-dolu', 'Bu saat az önce doldu. Başka bir saat seçin.');
    }
  }
  if (govde?.surum !== a.surum) return SURUM_ESKI();

  const elle = grup.kod as ElleGrup;
  if (elle === 'tanisma') {
    depo.randevular = depo.randevular.filter((r) => r.aday_kodu !== a.kod || r.tur);
    if (planlandi && tarih && saat) {
      depo.randevular.push({ aday_kodu: a.kod, sahip_kodu: a.sahip_kodu, tarih, saat });
    }
  }
  if (elle === 'arama') {
    depo.randevular = depo.randevular.filter((r) => r.aday_kodu !== a.kod || r.tur !== 'arama');
    if (tarih && saat) {
      depo.randevular.push({
        aday_kodu: a.kod,
        sahip_kodu: a.sahip_kodu,
        tarih,
        saat,
        tur: 'arama',
      });
    }
  }
  if (durum.kapatir) {
    // Kapanan kaydın ziyareti de yapılmaz.
    const ziyaretler = depo.randevular.filter((r) => r.aday_kodu === a.kod && r.gorev);
    depo.gorevler = depo.gorevler.filter((g) => !ziyaretler.some((r) => r.gorev === g.kod));
    depo.randevular = depo.randevular.filter((r) => r.aday_kodu !== a.kod);
  }
  a.gruplar = degistir(b.proje, eski, elle, durum.kod, cevap);
  const eskiTelefon = a.telefon;
  if (cevap.telefon) a.telefon = cevap.telefon;
  if (elle !== 'arama' || ['gorusuldu', 'aramayin', 'tekrar-aranacak'].includes(durum.kod)) {
    a.son_temas_tarihi = BUGUN;
  }
  if (a.durum !== 'donustu') a.durum = genelDurum(b.proje, a.gruplar as GrupBilgisi);
  durumGorevleriniKapat(a.kod, durum.kapatir);
  const gorev = durum.kapatir ? null : durumGorevi(b, elle, durum.kod, cevap);
  // Temsilcinin seçtiği gün, kendiliğinden bulunan günün yerine geçer.
  const gorevGunu = ek?.takip ?? gorev?.bitis_tarihi;
  if (gorevGunu) takipGoreviAc(a, gorev?.baslik ?? TAKIP_BASLIGI, gorevGunu);
  const ozet = [durumOzeti(b, cevap), takipCumlesi(ek?.takip)].filter(Boolean).join(' ');
  hareketEkle(b, 'aday', a.kod, a.sahip_kodu, {
    tur: ek?.tur ?? 'durum',
    ek: durum.ad,
    grup: grup.kod,
    sonuc: durum.kod,
    ...(ozet ? { ozet } : {}),
    ...(ek?.not ? { not_metni: ek.not, saat: yeniNotSaati() } : {}),
  });
  denetimYaz(
    b,
    'kayit-degisikligi',
    `“${a.ad}” adlı adayın ${grup.ad} durumunu “${durum.ad}” yaptı.`,
    a,
    [...durumFarklari(b.proje, eski, adayGruplari(a)), ...fark('Telefon', eskiTelefon, a.telefon)],
  );
  a.surum = sonrakiSurum(a.surum);
  return yanit(adayAyrintisi(b, a));
}

export const crmIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/sema/:form`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const form = String(params.form);
    const sema = formSemasi(form, secenekler(b));
    if (!sema) return HATALAR.kayitYok();
    return yanit({ tur: form, sema } satisfies Sema<'SemaBelgesi'>);
  }),

  http.get(`${API}/crm/sorumlular`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!b.personel) return HATALAR.yetkiYok();
    const sorumlular = [...ortakHaritasi.values()]
      .filter((o) => o.kod.startsWith(`${b.proje}-`))
      .map((o) => ({ kod: o.kod, ad: o.ad }))
      .sort((x, y) => x.ad.localeCompare(y.ad, 'tr'));
    return yanit({ sorumlular } satisfies Sema<'CrmSorumluListesi'>);
  }),

  http.get(`${API}/crm/adaylar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const gorunen = listeSatirlari(b, 'aday');
    const acik = gorunen.filter((a) => a.durum !== 'kayip' && a.durum !== 'donustu');
    // Önce süzülür ve aranır, sonra sıralanır, en son sayfa kesilir. Özet sayfaya bağlı değildir.
    const suzulen = suzulenAdaylar(b, sorgu);
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala('aday', suzulen, istek);
    return yanit({
      adaylar: sayfa.kayitlar,
      ozet: {
        toplam: acik.length,
        bugun_is: acik.filter((a) => a.siradaki_is_zamani === 'bugun').length,
        gecikmis_is: acik.filter((a) => a.siradaki_is_zamani === 'gecikti').length,
      },
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmAdayListesi'>);
  }),

  http.post(
    `${API}/crm/adaylar`,
    birKez('aday', async ({ request }) => {
      const b = yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const govde = await govdeOku(request);
      const sonuc = formuDogrula(b, 'aday', govde?.alanlar);
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      const alanlar = sonuc.alanlar;
      if (govde?.mukerrer_onayi !== true && benzerKayitlar(b, alanlar).length > 0) {
        return hata(409, 'mukerrer', 'Benzer bir kayıt var. Önce o kaydı inceleyin.');
      }
      const yeni = adayOlustur(b, alanlar);
      denetimYaz(b, 'kayit-ekleme', `“${yeni.ad}” adlı aday kaydını ekledi.`, yeni);
      return yanit(adayAyrintisi(b, yeni), 201);
    }),
  ),

  http.get(`${API}/crm/adaylar/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    return yanit(adayAyrintisi(b, a));
  }),

  http.patch(`${API}/crm/adaylar/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    if (govde?.alanlar !== undefined) {
      return adayDuzenle(b, a, govde) ?? yanit(adayAyrintisi(b, a));
    }
    const durum = govde?.durum;
    const sahip = govde?.sahip_kodu;
    if (durum === undefined && sahip === undefined) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    // Dönüşen aday yalnız dönüştürme ucuyla oluşur. Bu uçtan seçilemez.
    if (
      durum !== undefined &&
      (typeof durum !== 'string' || !ADAY_DURUMLARI.has(durum) || durum === 'donustu')
    ) {
      return hata(400, 'durum-gecersiz', 'Durum yeni, gorusuluyor, uygun ya da kayip olmalı.');
    }
    if (sahip !== undefined) {
      if (!izinler(b).sorumlu_atayabilir) return HATALAR.yetkiYok();
      if (typeof sahip !== 'string' || !ortakHaritasi.has(sahip) || !gorebilir(b, sahip)) {
        return hata(400, 'sorumlu-gecersiz', 'Sorumlu listedeki kişilerden biri olmalı.');
      }
    }
    const degisecek = typeof durum === 'string' && durum !== a.durum;
    if (degisecek && adayGruplari(a).arama === 'aramayin') return ARAMAYIN(409);
    if (govde?.surum !== a.surum) return SURUM_ESKI();
    let degisti = false;
    if (typeof durum === 'string' && durum !== a.durum) {
      const eskiDurum = ADAY_DURUM_ADLARI[a.durum];
      const eskiGruplar = adayGruplari(a);
      const { eposta_durumu, konu } = eskiGruplar;
      a.durum = durum as AdayKaydi['durum'];
      a.gruplar = { ...ESKI_DURUMDAN[a.durum], eposta_durumu, konu };
      durumGorevleriniKapat(a.kod, a.durum === 'kayip');
      hareketEkle(b, 'aday', a.kod, a.sahip_kodu, { tur: 'durum', ek: ADAY_DURUM_ADLARI[a.durum] });
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${a.ad}” adlı adayın durumunu “${ADAY_DURUM_ADLARI[a.durum]}” yaptı.`,
        a,
        [
          ...fark('Adayın durumu', eskiDurum, ADAY_DURUM_ADLARI[a.durum]),
          ...durumFarklari(b.proje, eskiGruplar, adayGruplari(a)),
        ],
      );
      degisti = true;
    }
    if (typeof sahip === 'string' && sahip !== a.sahip_kodu) {
      // Adayın kişileri de yeni sorumluya geçer.
      for (const bag of depo.kisiBaglari.filter((x) => x.tur === 'aday' && x.kayit === a.kod)) {
        const kisi = kisiBul(bag.kisi);
        if (kisi?.sahip_kodu === a.sahip_kodu) kisi.sahip_kodu = sahip;
      }
      const degisen = fark('Satış temsilcisi', ortakAdi(a.sahip_kodu), ortakAdi(sahip));
      a.sahip_kodu = sahip;
      hareketEkle(b, 'aday', a.kod, a.sahip_kodu, { tur: 'atama', ek: ortakAdi(sahip) });
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${a.ad}” adlı adayı ${ortakAdi(sahip)} adlı sorumluya atadı.`,
        a,
        degisen,
      );
      bildirimEkle(b, sahip, {
        tur: 'atama',
        cumle: `${b.oturum.kullanici.ad} “${a.ad}” adlı adayı size atadı.`,
        kayit_turu: 'aday',
        kayit_kodu: a.kod,
      });
      degisti = true;
    }
    if (degisti) a.surum = sonrakiSurum(a.surum);
    return yanit(adayAyrintisi(b, a));
  }),

  http.get(`${API}/crm/durum-gruplari`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const { gruplar, konular, nedenler } = katalog(b.proje);
    return yanit({
      gruplar,
      konular: konular.map(({ kod, ad, cumle }) => ({ kod, ad, cumle })),
      nedenler,
    } satisfies Sema<'CrmDurumKatalogu'>);
  }),

  http.post(`${API}/crm/adaylar/:kod/durum`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    return durumYaz(b, a, await govdeOku(request));
  }),

  http.post(`${API}/crm/adaylar/:kod/donustur`, async ({ params, request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const a = depo.adaylar.find((x) => x.kod === String(params.kod));
    if (!a || !gorebilir(b, a.sahip_kodu)) return HATALAR.kayitYok();
    if (a.durum === 'donustu' || a.durum === 'kayip' || adayGruplari(a).arama === 'aramayin') {
      return hata(409, 'durum-uygun-degil', 'Bu aday fırsata dönüştürülemez.');
    }
    const govde = await govdeOku(request);
    // Fırsat bir kuruma bağlıdır. Adayın kurumu yoksa form kurumu sorar.
    const form = a.kurum_adi ? 'donusum' : 'donusum-kurumsuz';
    const sonuc = formuDogrula(b, form, govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    if (govde?.surum !== a.surum) return SURUM_ESKI();
    a.kurum_adi ||= String(sonuc.alanlar.kurum_adi);

    // Aynı adlı kurum varsa o kurum kullanılır. Yoksa yeni kurum açılır.
    let kurum = depo.kurumlar.find(
      (k) => k.sahip_kodu === a.sahip_kodu && sade(k.ad) === sade(a.kurum_adi),
    );
    if (!kurum) {
      kurum = {
        kod: sonrakiKod(
          'KRM',
          depo.kurumlar.map((k) => k.kod),
        ),
        ad: a.kurum_adi,
        sektor: 'Belirtilmedi',
        // Yeni kurum adayın bölgesini alır. Var olan kurumun bölgesi değişmez.
        ...bolgeOku(a),
        sehir: a.sehir ?? 'Belirtilmedi',
        sahip_kodu: a.sahip_kodu,
      };
      depo.kurumlar.push(kurum);
    }
    const kisi: KisiKaydi = {
      kod: sonrakiKod(
        'KSI',
        depo.kisiler.map((k) => k.kod),
      ),
      ad: a.ad,
      unvan: a.unvan ?? null,
      kurum_kodu: kurum.kod,
      telefon: a.telefon,
      eposta: a.eposta,
      sahip_kodu: a.sahip_kodu,
    };
    depo.kisiler.push(kisi);
    const firsat: FirsatKaydi = {
      kod: sonrakiKod(
        'FRS',
        depo.firsatlar.map((f) => f.kod),
      ),
      ad: String(sonuc.alanlar.firsat_adi),
      kurum_kodu: kurum.kod,
      kisi_kodu: kisi.kod,
      tutar: Number(sonuc.alanlar.tutar),
      asama: 'gorusme',
      beklenen_kapanis: metin(sonuc.alanlar.beklenen_kapanis),
      sahip_kodu: a.sahip_kodu,
      kayit_tarihi: BUGUN,
      ihtiyac: a.ihtiyac,
      kayip_nedeni: null,
      surum: '1',
      aday_kodu: a.kod,
    };
    depo.firsatlar.push(firsat);
    // Kartvizitin fotoğrafı yeni kayıtlarda da açılır.
    kartlariBagla(depo.ekler, a.kod, {
      firsat: firsat.kod,
      kurum: kurum.kod,
      ana: kisi.kod,
    });
    for (const bag of depo.kisiBaglari.filter((x) => x.tur === 'aday' && x.kayit === a.kod)) {
      depo.kisiBaglari.push({ tur: 'firsat', kayit: firsat.kod, kisi: bag.kisi });
      const baglanan = kisiBul(bag.kisi);
      if (baglanan) baglanan.kurum_kodu ??= kurum.kod;
    }
    const eskiDurum = ADAY_DURUM_ADLARI[a.durum];
    a.durum = 'donustu';
    a.surum = sonrakiSurum(a.surum);
    hareketEkle(b, 'aday', a.kod, a.sahip_kodu, { tur: 'donusum' });
    denetimYaz(
      b,
      'kayit-degisikligi',
      `“${a.ad}” adlı adayı fırsata dönüştürdü.`,
      a,
      fark('Adayın durumu', eskiDurum, ADAY_DURUM_ADLARI.donustu),
    );
    hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, { tur: 'kayit' });
    return yanit(
      {
        firsat_kodu: firsat.kod,
        kisi_kodu: kisi.kod,
        kurum_kodu: kurum.kod,
      } satisfies Sema<'CrmDonusumSonucu'>,
      201,
    );
  }),

  http.get(`${API}/crm/firsatlar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const ara = aramaOku(sorgu);
    const gorunen = gorunenFirsatlar(b);
    const acik = gorunen.filter(acikMi);
    const kazanilan = gorunen.filter((f) => f.asama === 'kazanildi');
    // Özet bütün fırsatları sayar. Aşamalar aramaya ve filtreye uyan fırsatları sayar.
    const suzulen = suz('firsat', sorgu, listeSatirlari(b, 'firsat', ara));
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala('firsat', suzulen, istek);
    return yanit({
      asamalar: asamalar(b, suzulen),
      firsatlar: sayfa.kayitlar,
      ozet: {
        acik_sayisi: acik.length,
        acik_tutar: tutarToplami(b, acik),
        kazanilan_sayisi: kazanilan.length,
        kazanilan_tutar: tutarToplami(b, kazanilan),
      },
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmFirsatPanosu'>);
  }),

  http.post(`${API}/crm/firsatlar`, async ({ request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const sonuc = formuDogrula(b, 'firsat', govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const kurum = kurumBul(String(sonuc.alanlar.kurum_kodu));
    if (!kurum) return hata(400, 'kurum-gecersiz', 'Kurumu listeden seçin.');
    const yeni: FirsatKaydi = {
      kod: sonrakiKod(
        'FRS',
        depo.firsatlar.map((f) => f.kod),
      ),
      ad: String(sonuc.alanlar.ad),
      kurum_kodu: kurum.kod,
      kisi_kodu: metin(sonuc.alanlar.kisi_kodu),
      tutar: Number(sonuc.alanlar.tutar),
      asama: 'gorusme',
      beklenen_kapanis: metin(sonuc.alanlar.beklenen_kapanis),
      sahip_kodu: b.ortakKodu ?? metin(sonuc.alanlar.sahip_kodu) ?? kurum.sahip_kodu,
      kayit_tarihi: BUGUN,
      ihtiyac: metin(sonuc.alanlar.ihtiyac),
      kayip_nedeni: null,
      surum: '1',
      ozel: ozelDegerleriOku('firsat', sonuc.alanlar),
    };
    depo.firsatlar.push(yeni);
    hareketEkle(b, 'firsat', yeni.kod, yeni.sahip_kodu, { tur: 'kayit' });
    denetimYaz(b, 'kayit-ekleme', `“${yeni.ad}” adlı fırsat kaydını ekledi.`, yeni);
    return yanit(firsatAyrintisi(b, yeni), 201);
  }),

  http.get(`${API}/crm/firsatlar/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const f = depo.firsatlar.find((x) => x.kod === String(params.kod));
    if (!f || !gorebilir(b, f.sahip_kodu)) return HATALAR.kayitYok();
    return yanit(firsatAyrintisi(b, f));
  }),

  http.patch(`${API}/crm/firsatlar/:kod`, async ({ params, request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const f = depo.firsatlar.find((x) => x.kod === String(params.kod));
    if (!f || !gorebilir(b, f.sahip_kodu)) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    if (govde?.sahip_kodu !== undefined) {
      return devret(b, 'firsat', f, govde) ?? yanit(firsatAyrintisi(b, f));
    }
    const asama = govde?.asama === undefined ? null : ASAMALAR.find((a) => a.kod === govde.asama);
    if (asama === undefined) {
      return hata(400, 'asama-gecersiz', 'Aşama listedeki aşamalardan biri olmalı.');
    }
    const neden = govde?.kayip_nedeni;
    if (asama?.kod === 'kaybedildi' && (typeof neden !== 'string' || !kayipNedeniAdi.has(neden))) {
      return hata(400, 'kayip-nedeni-gerekli', 'Kayıp nedenini seçin.');
    }
    let alanlar: Alanlar | null = null;
    if (govde?.alanlar !== undefined) {
      const gelen = nesne(govde.alanlar);
      // Eski ekran fırsatın adını göndermez. O istekte ad, kurum ve kişi değişmez.
      const eskiEkran = !('ad' in gelen);
      const sonuc = formuDogrula(
        b,
        'firsat-duzenle',
        eskiEkran
          ? {
              ...doluAlanlar({
                ad: f.ad,
                kurum_kodu: gorunenAd(b, kurumBul(f.kurum_kodu)) ? f.kurum_kodu : null,
                kisi_kodu: gorunenAd(b, kisiBul(f.kisi_kodu)) ? f.kisi_kodu : null,
              }),
              ...gelen,
            }
          : gelen,
      );
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      alanlar = sonuc.alanlar;
    }
    if (asama === null && alanlar === null) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    if (govde?.surum !== f.surum) return SURUM_ESKI();
    let degisti = false;
    if (asama && asama.kod !== f.asama) {
      const eskiAsama = ASAMALAR.find((x) => x.kod === f.asama)?.ad;
      const eskiNeden = f.kayip_nedeni;
      f.asama = asama.kod;
      f.kayip_nedeni = asama.kod === 'kaybedildi' ? (neden as FirsatKaydi['kayip_nedeni']) : null;
      hareketEkle(b, 'firsat', f.kod, f.sahip_kodu, { tur: 'durum', ek: asama.ad, asama: true });
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${f.ad}” adlı fırsatı “${asama.ad}” aşamasına taşıdı.`,
        f,
        [
          ...fark('Aşama', eskiAsama, asama.ad),
          ...formFarklari(
            formAlanlari(b, 'kayip'),
            { kayip_nedeni: eskiNeden },
            { kayip_nedeni: f.kayip_nedeni },
          ),
        ],
      );
      degisti = true;
    }
    if (alanlar) {
      const kurum = bagiOku(alanlar.kurum_kodu, f.kurum_kodu, gorunenAd(b, kurumBul(f.kurum_kodu)));
      if (!kurum) return hata(400, 'alan-gecersiz', 'Kurum alanını doldurun.');
      if (kurum !== f.kurum_kodu) {
        if (f.asama === 'kazanildi') {
          return hata(
            409,
            'kurum-degismez',
            'Kazanılan satışın hakedişi bu kuruma yazıldığı için fırsatın kurumu değişmez.',
          );
        }
        if (depo.teklifler.some((x) => x.firsat_kodu === f.kod && x.durum !== 'taslak')) {
          return hata(
            409,
            'kurum-degismez',
            'Müşteriye giden teklifte bu kurumun adı yazdığı için fırsatın kurumu değişmez.',
          );
        }
      }
      const eski = firsatDegerleri(f);
      f.ad = String(alanlar.ad);
      f.kurum_kodu = kurum;
      f.kisi_kodu = bagiOku(alanlar.kisi_kodu, f.kisi_kodu, gorunenAd(b, kisiBul(f.kisi_kodu)));
      f.tutar = Number(alanlar.tutar);
      f.beklenen_kapanis = metin(alanlar.beklenen_kapanis);
      f.ihtiyac = metin(alanlar.ihtiyac);
      f.ozel = ozelDegerleriOku('firsat', alanlar, f.ozel);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${f.ad}” adlı fırsatın bilgilerini değiştirdi.`,
        f,
        formFarklari(formAlanlari(b, 'firsat-duzenle'), eski, firsatDegerleri(f)),
      );
      degisti = true;
    }
    if (degisti) f.surum = sonrakiSurum(f.surum);
    return yanit(firsatAyrintisi(b, f));
  }),

  http.get(`${API}/crm/kisiler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const ara = aramaOku(sorgu);
    const suzulen = suz('kisi', sorgu, listeSatirlari(b, 'kisi', ara));
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala('kisi', suzulen, istek);
    return yanit({
      kisiler: sayfa.kayitlar,
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmKisiListesi'>);
  }),

  http.get(`${API}/crm/kisiler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const k = kisiBul(String(params.kod));
    if (!k || !gorebilir(b, k.sahip_kodu)) return HATALAR.kayitYok();
    return yanit(kisiAyrintisi(b, k));
  }),

  http.patch(`${API}/crm/kisiler/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const k = kisiBul(String(params.kod));
    if (!k || !gorebilir(b, k.sahip_kodu)) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    if (govde?.sahip_kodu !== undefined) {
      return devret(b, 'kisi', k, govde) ?? yanit(kisiAyrintisi(b, k));
    }
    if (govde?.alanlar === undefined) return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    const sonuc = formuDogrula(b, 'kisi-duzenle', govde.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    if (govde.surum !== (k.surum ?? '1')) return SURUM_ESKI();
    const eski = kisiDegerleri(k);
    k.ad = String(sonuc.alanlar.ad);
    k.unvan = metin(sonuc.alanlar.unvan);
    k.telefon = metin(sonuc.alanlar.telefon);
    k.eposta = metin(sonuc.alanlar.eposta);
    // Kurum yalnız gönderilirse değişir. Boş değer kurumu kaldırır.
    if ('kurum_kodu' in nesne(govde.alanlar)) k.kurum_kodu = metin(sonuc.alanlar.kurum_kodu);
    k.ozel = ozelDegerleriOku('kisi', sonuc.alanlar, k.ozel);
    k.surum = sonrakiSurum(k.surum ?? '1');
    denetimYaz(
      b,
      'kayit-degisikligi',
      `“${k.ad}” adlı kişinin bilgilerini değiştirdi.`,
      k,
      formFarklari(formAlanlari(b, 'kisi-duzenle'), eski, kisiDegerleri(k)),
    );
    return yanit(kisiAyrintisi(b, k));
  }),

  http.get(`${API}/crm/kurumlar`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const ara = aramaOku(sorgu);
    const suzulen = suz('kurum', sorgu, listeSatirlari(b, 'kurum', ara));
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala('kurum', suzulen, istek);
    return yanit({
      kurumlar: sayfa.kayitlar,
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmKurumListesi'>);
  }),

  http.get(`${API}/crm/kurumlar/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const k = kurumBul(String(params.kod));
    if (!k || !gorebilir(b, k.sahip_kodu)) return HATALAR.kayitYok();
    return yanit(kurumAyrintisi(b, k));
  }),

  http.patch(`${API}/crm/kurumlar/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const k = kurumBul(String(params.kod));
    if (!k || !gorebilir(b, k.sahip_kodu)) return HATALAR.kayitYok();
    const govde = nesne(await request.json().catch(() => null));
    if (govde.sahip_kodu !== undefined) {
      return devret(b, 'kurum', k, govde) ?? yanit(kurumAyrintisi(b, k));
    }
    const ustVar = 'ust_kurum_kodu' in govde;
    if (!ustVar && govde.alanlar === undefined) {
      return hata(400, 'alan-eksik', 'Değişecek bilgiyi gönderin.');
    }
    const ustKodu = govde.ust_kurum_kodu;
    let ust: KurumKaydi | null | undefined = null;
    if (ustVar) {
      if (ustKodu !== null && typeof ustKodu !== 'string') {
        return hata(400, 'alan-gecersiz', 'Üst kurumu listeden seçin.');
      }
      if (ustKodu === k.kod) return hata(400, 'alan-gecersiz', 'Kurum kendisine bağlanamaz.');
      ust = ustKodu === null ? null : depo.kurumlar.find((x) => x.kod === ustKodu);
      if (ustKodu !== null && (!ust || !gorebilir(b, ust.sahip_kodu))) {
        return hata(400, 'alan-gecersiz', 'Üst kurumu listeden seçin.');
      }
    }
    let alanlar: Alanlar | null = null;
    if (govde.alanlar !== undefined) {
      const sonuc = formuDogrula(b, 'kurum-duzenle', govde.alanlar);
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      alanlar = sonuc.alanlar;
    }
    if (govde.surum !== (k.surum ?? '1')) return SURUM_ESKI();
    // Üst kurum bu kurumun altındaysa bağ döngü kurar.
    if (ust && ustZincirindeMi(ust.kod, k.kod)) {
      return hata(409, 'dongu', 'Bu seçim kurumları döngüye sokar. Başka bir üst kurum seçin.');
    }
    if (ustVar) {
      const degisen = formFarklari(
        formAlanlari(b, 'kurum-ust'),
        { ust_kurum_kodu: kurumBul(k.ust_kurum_kodu ?? null)?.ad },
        { ust_kurum_kodu: ust?.ad },
      );
      k.ust_kurum_kodu = ustKodu as string | null;
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${k.ad}” adlı kurumun üst kurumunu değiştirdi.`,
        k,
        degisen,
      );
    }
    if (alanlar) {
      const eski = kurumDegerleri(k);
      k.ad = String(alanlar.ad);
      k.sektor = String(alanlar.sektor);
      Object.assign(k, bolgeOku(alanlar));
      k.ozel = ozelDegerleriOku('kurum', alanlar, k.ozel);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${k.ad}” adlı kurumun bilgilerini değiştirdi.`,
        k,
        formFarklari(formAlanlari(b, 'kurum-duzenle'), eski, kurumDegerleri(k)),
      );
    }
    k.surum = sonrakiSurum(k.surum ?? '1');
    return yanit(kurumAyrintisi(b, k));
  }),

  http.get(`${API}/crm/gorevler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const durum = sorgu.get('durum');
    if (durum !== null && !GOREV_DURUMLARI.has(durum)) {
      return hata(400, 'durum-gecersiz', 'Durum acik ya da tamamlandi olmalı.');
    }
    const istek = sayfaOku(sorgu);
    if (istek instanceof HttpResponse) return istek;
    const ara = aramaOku(sorgu);
    const gorunen = gorunenGorevler(b);
    const acik = gorunen.filter((g) => g.durum === 'acik').map((g) => zaman(g.bitis_tarihi));
    // Görev, başlığıyla ve bağlı kaydın adıyla aranır. Özet aramaya ve sayfaya bağlı değildir.
    const suzulen = suz(
      'gorev',
      sorgu,
      listeSatirlari(b, 'gorev', ara).filter((g) => durum === null || g.durum === durum),
    );
    if (suzulen instanceof HttpResponse) return suzulen;
    const sayfa = sayfala('gorev', suzulen, istek);
    return yanit({
      gorevler: sayfa.kayitlar,
      ozet: {
        gecikti: acik.filter((z) => z === 'gecikti').length,
        bugun: acik.filter((z) => z === 'bugun').length,
        sonra: acik.filter((z) => z === 'sonra').length,
      },
      ...(sayfa.sayfalama ? { sayfalama: sayfa.sayfalama } : {}),
    } satisfies Sema<'CrmGorevListesi'>);
  }),

  http.post(`${API}/crm/gorevler`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const kayit = istekKaydi(b, govde);
    if (kayit instanceof HttpResponse) return kayit;
    const sonuc = formuDogrula(b, 'gorev', govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const yeni: GorevKaydi = {
      kod: sonrakiKod(
        'GRV',
        depo.gorevler.map((g) => g.kod),
      ),
      baslik: String(sonuc.alanlar.baslik),
      bitis_tarihi: String(sonuc.alanlar.bitis_tarihi),
      durum: 'acik',
      kayit_turu: kayit.tur,
      kayit_kodu: kayit.kod,
      hatirlatma: sonuc.alanlar.hatirlatma !== false,
      surum: '1',
      ekleyen: kullaniciKimligi(b),
    };
    depo.gorevler.push(yeni);
    denetimYaz(b, 'kayit-degisikligi', `“${kayit.ad}” kaydına görev ekledi.`, kayit);
    return yanit(gorevSatiri(b, yeni), 201);
  }),

  http.patch(`${API}/crm/gorevler/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const g = depo.gorevler.find((x) => x.kod === String(params.kod));
    const kayit = g ? kayitBul(g.kayit_turu, g.kayit_kodu) : null;
    if (!g || !kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const istek = gorevDegisimiOku(g, govde, (alanlar) => formuDogrula(b, 'gorev', alanlar));
    if (istek instanceof HttpResponse) return istek;
    if (govde?.surum !== g.surum) return SURUM_ESKI();
    const degisen = degisenler(g, istek);
    if (degisen instanceof HttpResponse) return degisen;
    const yaz = (yapilan: string, farklar: DenetimDegisikligi[]) =>
      denetimYaz(
        b,
        'kayit-degisikligi',
        `“${g.baslik}” ${yapilan}`,
        { kod: g.kayit_kodu, ad: kayit.ad },
        farklar,
      );
    const formu = formAlanlari(b, 'gorev');
    const hatirlatma = depo.bildirimler.find((x) => x.kaynak === `gorev:${g.kod}`);
    if (degisen.durum) {
      const durumAdi = (durum: GorevKaydi['durum']) =>
        durum === 'tamamlandi' ? 'Tamamlandı' : 'Açık';
      yaz(
        istek.durum === 'tamamlandi' ? 'görevini tamamladı.' : 'görevini yeniden açtı.',
        fark('Görevin durumu', durumAdi(g.durum), durumAdi(istek.durum)),
      );
      g.durum = istek.durum;
      // Sunucu tamamlanma gününü saklar. Yeniden açılan görevde gün silinir.
      g.tamamlanma_tarihi = g.durum === 'tamamlandi' ? BUGUN : null;
      // Tamamlanan görevin hatırlatması okundu olur.
      if (g.durum === 'tamamlandi' && hatirlatma) hatirlatma.okundu = true;
    }
    if (degisen.gun && istek.gun) {
      yaz(
        `görevinin gününü ${haftaGunluTarih(istek.gun)} yaptı.`,
        formFarklari(
          formu,
          { ...g, ...istek, bitis_tarihi: g.bitis_tarihi },
          { ...g, ...istek, bitis_tarihi: istek.gun },
        ),
      );
      g.bitis_tarihi = istek.gun;
      // Eski hatırlatma okundu olur. Görev yeni gününde yeniden hatırlatılır.
      if (hatirlatma) Object.assign(hatirlatma, { okundu: true, kaynak: null });
    }
    if (degisen.bilgi) {
      const yeni = {
        baslik: istek.baslik ?? g.baslik,
        hatirlatma: istek.hatirlatma ?? g.hatirlatma,
      };
      yaz('görevinin bilgilerini değiştirdi.', formFarklari(formu, { ...g }, { ...g, ...yeni }));
      Object.assign(g, yeni);
    }
    if (degisen.durum || degisen.gun || degisen.bilgi) g.surum = sonrakiSurum(g.surum);
    return yanit({
      ...gorevSatiri(b, g),
      siradaki_onerilir: g.durum === 'tamamlandi' && siradakiOnerilir(g),
    } satisfies Sema<'CrmGorev'>);
  }),

  http.post(`${API}/crm/hareketler`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const kayit = istekKaydi(b, govde);
    if (kayit instanceof HttpResponse) return kayit;
    const sonuc = formuDogrula(b, 'gorusme', govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const yeni = hareketEkle(b, kayit.tur, kayit.kod, kayit.sahip, {
      tur: sonuc.alanlar.tur as HareketKaydi['tur'],
      ozet: String(sonuc.alanlar.ozet),
    });
    if (kayit.tur === 'aday') {
      const aday = depo.adaylar.find((a) => a.kod === kayit.kod);
      if (aday) aday.son_temas_tarihi = BUGUN;
    }
    denetimYaz(b, 'kayit-degisikligi', `“${kayit.ad}” kaydına görüşme yazdı.`, kayit);
    return yanit(hareketSatiri(b, yeni), 201);
  }),

  http.post(
    `${API}/crm/notlar`,
    birKez('not', async ({ request }) => {
      const b = yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const govde = await govdeOku(request);
      const notMetni = typeof govde?.metin === 'string' ? govde.metin.trim() : '';
      const tur = govde?.kayit_turu;
      const kod = govde?.kayit_kodu;
      if (typeof tur !== 'string' || !KAYIT_TURLERI.has(tur) || typeof kod !== 'string') {
        return hata(400, 'kayit-gecersiz', 'Notun ekleneceği kaydı gönderin.');
      }
      if (notMetni.length === 0) return hata(400, 'not-bos', 'Notu yazın.');
      if (notMetni.length > NOT_EN_UZUN) {
        return hata(400, 'not-uzun', 'Not en çok 1000 karakter olabilir.');
      }
      const kayit = kayitBul(tur as KayitTuru, kod);
      if (!kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
      const yeni: NotKaydi = {
        kod: sonrakiKod(
          'NOT',
          depo.notlar.map((n) => n.kod),
        ),
        kayit_turu: tur as KayitTuru,
        kayit_kodu: kod,
        metin: notMetni,
        yazan_kodu: b.ortakKodu ?? kayit.sahip,
        ...yazanBilgisi(b),
        tarih: BUGUN,
        saat: yeniNotSaati(),
      };
      depo.notlar.push(yeni);
      denetimYaz(b, 'kayit-degisikligi', `“${kayit.ad}” kaydına not yazdı.`, { kod, ad: kayit.ad });
      return yanit(notSatiri(b, yeni), 201);
    }),
  ),
];
