/**
 * CRM e-posta uçları: seçenekler, önizleme, gönderim, ayarlar ve bağlantı sınaması.
 *
 * Alıcıyı, metni, eki ve teklif belgesini burası hazırlar. Ön yüz yalnız gösterir.
 * Örnek sunucu e-postayı gerçekten göndermez. Gizli anahtarın değerini de saklamaz.
 * Gerçek sunucuda gönderimi Frappe'nin e-posta kuyruğu yapar. Sağlayıcı Mailgun'dur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih, kurussuzTutarMetni } from './bicim';
import {
  adayGruplari,
  crmDeposu,
  denetimYaz,
  FIRSATI_OKUR,
  hareketEkle,
  izinler,
  kayitBul,
  kurumBul,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
  yazanBaglami,
} from './crm';
import { konuBul } from './durumGruplari';
import {
  EN_COK_KART,
  KARTLAR,
  KITLELER,
  URUN_TANITIMLARI,
  type EpostaDurumu,
  type EpostaGonderimKaydi,
  type EpostaTaslagi,
  type ImzaAlani,
} from './crmEpostaVeri';
import {
  epostaHtml,
  epostaKonusu,
  epostaMetni,
  metinSiniri,
  type EpostaGirdisi,
} from './crmEpostaSablonu';
import { adresleriCoz, dosyalariBul, ekSatirlari, istemeyeniReddet } from './crmEpostaEkleri';
import { teklifIzi } from './crmEpostaGonderimleri';
import { gonderimYaniti } from './crmEpostaSonucu';
import { onayEkli, teklifBelgesi } from './crmTeklifBelgesi';
import { postaListesiniCoz } from './crmPostaSunucusu';
import { ayarBolumuMu, formSemasi, semaylaDogrula, type AyarBolumu } from './crmSema';
import { calisanBaglanti } from './crmRandevuBaglantisi';
import { baglantiyiAl, belgeyiEsitle, onayBilgisi, onaylananBelge } from './crmBaglantiKaydi';
import {
  baglantiSatiri,
  fiyatlariDogrula,
  gecerliBaglanti,
  SURESI_DOLDU,
  suresiDolduMu,
  teklifHesabi,
} from './crmTeklif';
import type { FirsatKaydi, TeklifKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Onizleme = Sema<'CrmEpostaOnizleme'>;
type Sonuc<T> = { tamam: true; deger: T } | { tamam: false; yanit: ReturnType<typeof hata> };

const BOS_SECENEK = { kurumlar: [], kisiler: [] };
const IMZA_ALANLARI: readonly ImzaAlani[] = ['ad', 'unvan', 'telefon', 'eposta'];
const GIZLI_ALANLAR = ['api_anahtari', 'webhook_anahtari'] as const;
const TEKLIF_GIRISI =
  'Görüşmemizde konuştuğumuz fiyat teklifini hazırladık.\nTeklifin ayrıntısı ekteki PDF dosyasındadır.';
/** Paketli teklifte müşterinin yapacağı iş vardır. Hazır metin bu işi de söyler. */
const PAKETLI_TEKLIF_GIRISI =
  'Görüşmemizde konuştuğumuz fiyat teklifini hazırladık.\nPaketinizi web sayfasında seçin. Bunun için “Paketinizi seçin” yazısına basın.\nTeklifin ayrıntısı ekteki PDF dosyasındadır.';
const TEKLIF_KAPANISI = 'Sorunuz olursa bu e-postayı yanıtlayabilirsiniz.';
export const ADRES_YOK = () =>
  hata(409, 'eposta-yok', 'Bu kaydın e-posta adresi yok. Önce e-posta adresini yazın.');
export const HAZIR_DEGIL = () =>
  hata(409, 'eposta-hazir-degil', 'E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.');

const DOVIZ = {
  USD: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'USD' }),
  EUR: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'EUR' }),
};
export const para = (deger: number, birim: Sema<'CrmParaBirimi'>) =>
  birim === 'TRY' ? kurussuzTutarMetni(deger) : DOVIZ[birim].format(deger);
const yuzde = (oran: number) => `%${String(Math.round(oran * 10_000) / 100).replace('.', ',')}`;

export /** İki gün arasındaki süreyi "20 gün" biçiminde yazar. Son gün yoksa ya da geçmişteyse `null` döner. */
function gunFarki(ilk: string, son: string | null): string | null {
  if (!son) return null;
  const gun = Math.round(
    (Date.parse(`${son}T00:00:00Z`) - Date.parse(`${ilk}T00:00:00Z`)) / 86_400_000,
  );
  return Number.isFinite(gun) && gun >= 0 ? `${gun} gün` : null;
}

export function hazirMi(e: EpostaDurumu): boolean {
  const a = e.alanlar;
  if (!a.gonderen_adresi) return false;
  return a.gonderim_yolu === 'mailgun-api'
    ? Boolean(a.alan_adi) && e.apiAnahtariVar
    : Boolean(a.eposta_hesabi);
}

const alanAdi = (adres: string) => adres.split('@')[1]?.toLowerCase() ?? '';

/** Gönderen satırındaki ad. Satırı bozan işaretler atılır. */
const baslikAdi = (ad: string) =>
  ad
    .replace(/[^\p{L}\p{N}_ .'’-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Gönderen satırını ve yanıt adresini belirler.
 * Kullanıcının adresi gönderen alan adındaysa e-posta kullanıcı adına gider.
 * Alan adı farklıysa e-posta sabit adresten gider ve yanıt kullanıcıya döner.
 * Böylece Mailgun doğrulanmamış alan adından gönderim yapmaz.
 */
function gonderenBilgisi(
  b: Baglam,
  e: EpostaDurumu,
): { gonderenSatiri: string; yanitAdresi: string } {
  const sabitAdres = e.alanlar.gonderen_adresi ?? '';
  const sabit = `${e.alanlar.gonderen_adi ?? ''} <${sabitAdres}>`;
  if (e.alanlar.gonderen_kisi === 'sabit') {
    return { gonderenSatiri: sabit, yanitAdresi: e.alanlar.yanit_adresi || sabitAdres };
  }
  const kullanici = b.oturum.kullanici;
  return alanAdi(kullanici.eposta) !== '' && alanAdi(kullanici.eposta) === alanAdi(sabitAdres)
    ? {
        gonderenSatiri: `${baslikAdi(imzaBul(b, e).ad)} <${kullanici.eposta}>`,
        yanitAdresi: kullanici.eposta,
      }
    : { gonderenSatiri: sabit, yanitAdresi: kullanici.eposta };
}

/**
 * E-postanın ve teklif belgesinin imzası. İmza oturumdaki kullanıcınındır.
 * Kullanıcı adını ya da e-postasını yazmadıysa hesabındaki değer kullanılır.
 * Unvanını ya da telefonunu yazmadıysa ayarlardaki ortak değer kullanılır.
 */
function imzaBul(
  b: Baglam,
  e: EpostaDurumu,
): { ad: string; unvan: string; telefon: string; eposta: string } {
  const kullanici = b.oturum.kullanici;
  const kendi = Object.hasOwn(e.imzalar, kullanici.eposta)
    ? e.imzalar[kullanici.eposta]
    : undefined;
  return {
    ad: kendi?.ad || kullanici.ad,
    unvan: kendi?.unvan || (e.alanlar.imza_unvani ?? ''),
    telefon: kendi?.telefon || (e.alanlar.imza_telefonu ?? ''),
    eposta: kendi?.eposta || kullanici.eposta,
  };
}

/** Bölümün denetim kaydındaki cümlesi. */
const BOLUM_CUMLELERI: Record<AyarBolumu, string> = {
  'eposta-gonderimi': 'e-posta ayarlarını değiştirdi.',
  'teklif-kosullari': 'teklif koşullarını değiştirdi.',
  'yardim-kisileri': 'yardım ekranındaki kişileri değiştirdi.',
};

function ucNoktalari(e: EpostaDurumu): Sema<'CrmEpostaUcNoktasi'>[] {
  const taban = e.alanlar.api_tabani ?? '';
  const alan = e.alanlar.alan_adi ?? '';
  return [
    {
      ad: 'Kayıtlı e-posta hesabı',
      yontem: 'SMTP',
      adres: e.alanlar.eposta_hesabi ?? '',
      aciklama: 'Sistem e-postayı bu teklifHesabi gönderir.',
    },
    {
      ad: 'Mailgun: e-posta gönderimi',
      yontem: 'POST',
      adres: `${taban}/v3/${alan}/messages`,
      aciklama: 'Gönderim yolu “Doğrudan Mailgun ile” ise sistem e-postayı bu adrese yollar.',
    },
    {
      ad: 'Mailgun: teslim olayları',
      yontem: 'GET',
      adres: `${taban}/v3/${alan}/events`,
      aciklama: 'Sistem e-postanın teslim edilip edilmediğini bu adresten okur.',
    },
    {
      ad: 'Mailgun: alan adı durumu',
      yontem: 'GET',
      adres: `${taban}/v4/domains/${alan}`,
      aciklama: 'Bağlantı sınaması alan adının doğrulandığını bu adresten denetler.',
    },
    {
      ad: 'Mailgun bildirim adresi',
      yontem: 'POST',
      adres: '/api/method/sales_partner_core.eposta.mailgun_olayi',
      aciklama: 'Mailgun teslim sonucunu bu adrese bildirir. Adresi Mailgun paneline yazın.',
    },
  ];
}

function ayarYaniti(e: EpostaDurumu): Sema<'CrmEpostaAyarlari'> {
  const hazir = hazirMi(e);
  return {
    alanlar: { ...e.alanlar },
    api_anahtari_var: e.apiAnahtariVar,
    webhook_anahtari_var: e.webhookAnahtariVar,
    hazir,
    durum_cumlesi: hazir
      ? 'E-posta gönderimi hazır.'
      : 'E-posta gönderimi hazır değil. Eksik alanları doldurun.',
    uc_noktalari: ucNoktalari(e),
    surum: e.surum,
  };
}

function metin(deger: unknown): string {
  return typeof deger === 'string' ? deger.trim() : '';
}

function kodListesi(deger: unknown, gecerli: readonly string[]): string[] | null {
  if (deger === undefined || deger === null) return [];
  if (!Array.isArray(deger)) return null;
  const kodlar = deger as unknown[];
  return kodlar.every((k): k is string => typeof k === 'string' && gecerli.includes(k))
    ? (kodlar as string[])
    : null;
}

/** Alıcıyı kayıttan bulur. Kayıt görünmüyorsa 404, adresi yoksa 409 döner. */
export function aliciBul(
  b: Baglam,
  tur: unknown,
  kod: unknown,
): Sonuc<{ ad: string; unvan: string; firma: string; adres: string; sahip: string }> {
  const depo = crmDeposu();
  if (tur === 'aday') {
    const aday = depo.adaylar.find((a) => a.kod === kod);
    if (!aday || !gorebilir(b, aday.sahip_kodu)) return { tamam: false, yanit: HATALAR.kayitYok() };
    if (!aday.eposta) return { tamam: false, yanit: ADRES_YOK() };
    return {
      tamam: true,
      deger: {
        ad: aday.ad,
        unvan: '',
        firma: aday.kurum_adi ?? '',
        adres: aday.eposta,
        sahip: aday.sahip_kodu,
      },
    };
  }
  if (tur === 'firsat') {
    const firsat = depo.firsatlar.find((f) => f.kod === kod);
    if (!firsat || !gorebilir(b, firsat.sahip_kodu))
      return { tamam: false, yanit: HATALAR.kayitYok() };
    const kisi = depo.kisiler.find((k) => k.kod === firsat.kisi_kodu);
    if (!kisi?.eposta) return { tamam: false, yanit: ADRES_YOK() };
    return {
      tamam: true,
      deger: {
        ad: kisi.ad,
        unvan: kisi.unvan ?? '',
        firma: kurumBul(firsat.kurum_kodu)?.ad ?? '',
        adres: kisi.eposta,
        sahip: firsat.sahip_kodu,
      },
    };
  }
  return {
    tamam: false,
    yanit: hata(400, 'kayit-turu-gecersiz', 'E-posta adaya ya da fırsata gönderilir.'),
  };
}

const gecerlilikCumlesi = (teklif: TeklifKaydi) =>
  teklif.gecerlilik_tarihi
    ? `Teklif ${haftaGunluTarih(teklif.gecerlilik_tarihi)} gününe kadar geçerlidir.`
    : null;

/** Seçenekli teklifin paketleri. Belge ve e-posta aynı metinleri yazar. */
const paketler = (kalemler: Sema<'CrmTeklifOnizleme'>['kalemler']) =>
  kalemler.map((k) => ({
    ad: k.urun_adi,
    fiyat: k.fiyat_metni ?? '',
    notlar: k.notlar ?? [],
    ozellikler: k.ozellikler,
  }));

/** Müşterinin web bağlantısında göreceği belge. Alıcı fırsatın kişisidir. */
export function baglantiBelgesi(b: Baglam, teklif: TeklifKaydi, firsat: FirsatKaydi): string {
  const kisi = crmDeposu().kisiler.find((k) => k.kod === firsat.kisi_kodu);
  return teklifBelgesiniKur(b, teklif, {
    ad: kisi?.ad ?? '',
    firma: kurumBul(firsat.kurum_kodu)?.ad ?? '',
  });
}

/**
 * Teklif belgesinin HTML metnini kurar. E-posta eki ve web bağlantısı aynı belgeyi kullanır.
 * Belgeyi hazırlayan kişi oturumdaki kullanıcıdır. Alıcı yoksa belge "Sayın Yetkili" diye başlar.
 */
export function teklifBelgesiniKur(
  b: Baglam,
  teklif: TeklifKaydi,
  alici: { ad: string; firma: string },
  gonderen = imzaBul(b, crmDeposu().eposta),
): string {
  const e = crmDeposu().eposta;
  const hesap = teklifHesabi(teklif);
  const secenekli = hesap.sunum === 'secenek';
  const yaz = (deger: number | null) => para(deger ?? 0, teklif.para_birimi);
  const iskontoVar = (hesap.iskonto_tutari ?? 0) > 0;
  return teklifBelgesi({
    kod: teklif.kod,
    tarih: `${haftaGunluTarih(teklif.olusturma_tarihi)} günü`,
    alici,
    kalemler: (secenekli ? [] : hesap.kalemler).map((k) => ({
      ad: k.urun_adi,
      miktar: k.miktar,
      birim: yaz(k.birim_fiyat),
      iskonto: yuzde(k.iskonto_orani),
      kdv: yuzde(k.kdv_orani),
      toplam: yaz(k.toplam),
      ozellikler: k.ozellikler,
      ...(k.kapsam ? { kapsam: k.kapsam } : {}),
    })),
    // Seçenekli teklifte hesap tablosunun yerine paketler çizilir. Toplam yazılmaz.
    paketler: secenekli ? paketler(hesap.kalemler) : [],
    toplamlar: secenekli
      ? []
      : [
          ['Ara toplam', yaz(hesap.ara_toplam)],
          // İskonto yoksa belgede iskonto satırı ve sütunu olmaz.
          ...(iskontoVar ? [['İskonto', yaz(hesap.iskonto_tutari)] as [string, string]] : []),
          ['KDV', yaz(hesap.kdv_tutari)],
          ['Genel toplam', yaz(hesap.genel_toplam)],
        ],
    iskontoVar,
    gecerlilik: gecerlilikCumlesi(teklif),
    gecerlilikSuresi: gunFarki(teklif.olusturma_tarihi, teklif.gecerlilik_tarihi),
    gecerlilikGunu: teklif.gecerlilik_tarihi
      ? `${haftaGunluTarih(teklif.gecerlilik_tarihi)} günü`
      : null,
    // Teklife özel metin boşsa projenin ortak metni kullanılır.
    giris: teklif.kapak_yazisi ? teklif.kapak_yazisi.split('\n') : null,
    kosullar: (teklif.kosullar ?? e.alanlar.teklif_kosullari ?? '').split(/\n+/).filter(Boolean),
    gonderen,
    firma: {
      ad: e.alanlar.firma_adi ?? '',
      adres: (e.alanlar.firma_adresi ?? '').split(/\n+/).filter(Boolean),
      telefon: e.alanlar.firma_telefonu ?? '',
      site: e.alanlar.firma_sitesi ?? '',
    },
  });
}

const TURLER: readonly unknown[] = ['tanitim', 'teklif', 'kisa'];

interface Hazirlanan {
  /** CC, BCC ve dosya kodları. Aynı anahtarla gelen isteğin aynı e-posta olup olmadığını gösterir. */
  kopyalar: { cc: string[]; bcc: string[]; ekler: string[] };
  onizleme: Onizleme;
  sahip: string;
  teklifKodu: string | null;
}

/** Müşterinin ilgisini çeken konunun kartı başa gelir. Konu yoksa kitlenin kartları aynen kalır. */
function konuKartlari(
  b: Baglam,
  konu: string | null | undefined,
  kartlar: readonly string[],
): string[] {
  const kart = konuBul(b.proje, konu)?.kart;
  if (!kart || !KARTLAR.some((k) => k.kod === kart)) return [...kartlar];
  return [kart, ...kartlar.filter((k) => k !== kart)].slice(0, EN_COK_KART);
}

/** Yalnız bu e-postada kullanılan imza satırları. Kullanıcının kayıtlı imzası değişmez. */
const epostayaOzelImza = (metinler: Record<string, string>) =>
  Object.fromEntries(
    IMZA_ALANLARI.map((ad) => [ad, metin(metinler[`imza:${ad}`])]).filter(([, yazi]) => yazi),
  ) as Partial<ReturnType<typeof imzaBul>>;

/** Kullanıcının değiştirdiği metinler. Biçimi bozuksa ya da metin uzunsa hata cümlesi döner. */
function metinleriCoz(gelen: unknown): { metinler: Record<string, string> } | { mesaj: string } {
  const bozuk = { mesaj: 'Değiştirdiğiniz metinler okunamadı. Sayfayı yeniden açın.' };
  if (gelen === undefined || gelen === null) return { metinler: {} };
  if (typeof gelen !== 'object' || Array.isArray(gelen)) return bozuk;
  const metinler: Record<string, string> = {};
  for (const [anahtar, deger] of Object.entries(gelen)) {
    if (!/^[a-z0-9:_-]{1,140}$/.test(anahtar) || typeof deger !== 'string') return bozuk;
    const sinir = metinSiniri(anahtar);
    if (deger.length > sinir) {
      return {
        mesaj: `Bu metin en çok ${sinir} karakter olabilir. Metni kısaltın: “${deger.slice(0, 40)}…”`,
      };
    }
    metinler[anahtar] = deger;
  }
  const imza = semaylaDogrula(formSemasi('eposta-imza', BOS_SECENEK), epostayaOzelImza(metinler));
  if (!imza.gecerli) return { mesaj: imza.mesaj };
  return Object.keys(metinler).length > 200 ? bozuk : { metinler };
}

/** Kullanıcı adayın randevu bağlantısını e-postada istedi mi? Hatalı istekte hata cümlesi döner. */
function randevuIstegi(govde: Record<string, unknown> | null): boolean | { mesaj: string } {
  const istek = govde?.randevu_baglantisi ?? false;
  if (typeof istek !== 'boolean') {
    return { mesaj: 'Randevu bağlantısı seçimi okunamadı. Sayfayı yeniden açın.' };
  }
  if (istek && govde?.kayit_turu !== 'aday') {
    return { mesaj: 'Randevu bağlantısı yalnız adayın e-postasına eklenir.' };
  }
  return istek;
}

/** Konu satırı ve konunun `metinler` içindeki anahtarı. */
const konuSatiri = (g: EpostaGirdisi) => {
  const { anahtar, yazi } = epostaKonusu(g);
  return { konu: yazi, konu_anahtari: anahtar };
};

/** Taslağın anahtarı. Taslak kullanıcıya, kayda ve teklife özeldir. Görülmeyen kayıt hata verir. */
function taslakAnahtari(
  b: Baglam,
  hedef: Record<string, unknown>,
): string | ReturnType<typeof hata> {
  const { tur, kayit_turu: kayitTuru, kayit_kodu: kod, teklif_kodu: teklifKodu } = hedef;
  if (!TURLER.includes(tur) || (kayitTuru !== 'aday' && kayitTuru !== 'firsat')) {
    return hata(400, 'alan-gecersiz', 'E-postanın türünü seçin.');
  }
  const kayit = typeof kod === 'string' ? kayitBul(kayitTuru, kod) : undefined;
  if (!kayit || !gorebilir(b, kayit.sahip)) return HATALAR.kayitYok();
  if (tur === 'teklif') {
    const teklif = crmDeposu().teklifler.find((t) => t.kod === teklifKodu);
    if (!teklif || teklif.firsat_kodu !== kod) return HATALAR.kayitYok();
  }
  const teklifEki = tur === 'teklif' ? teklifKodu : null;
  return JSON.stringify([b.oturum.kullanici.eposta, tur, kayitTuru, kod, teklifEki]);
}

/** Taslağı kaydeder. Değer `null` ise taslağı siler. */
function taslagiYaz(anahtar: string, taslak: EpostaTaslagi | null): void {
  const { eposta } = crmDeposu();
  const oteki = Object.entries(eposta.taslaklar).filter(([ad]) => ad !== anahtar);
  eposta.taslaklar = Object.fromEntries(taslak ? [...oteki, [anahtar, taslak]] : oteki);
}

/** Önizlemeyi ve gönderimi aynı yoldan hazırlar. Böylece gönderilen e-posta önizlemeyle aynı olur. */
function hazirla(
  b: Baglam,
  govde: Record<string, unknown> | null,
  /** Bağlantı yalnız e-posta giderken oluşur. Önizleme bağlantı oluşturmaz. */
  gidiyor = false,
): Sonuc<Hazirlanan> {
  const icerik = icerigiHazirla(b, govde, gidiyor);
  if (!icerik.tamam || !govde) return icerik;
  const { onizleme } = icerik.deger;
  const adresler = adresleriCoz(govde, onizleme.alici_adresi);
  if ('yanit' in adresler) return { tamam: false, yanit: adresler.yanit };
  const istemeyen = istemeyeniReddet([...adresler.cc, ...adresler.bcc]);
  if (istemeyen) return { tamam: false, yanit: istemeyen.yanit };
  const dosyalar = dosyalariBul(b, govde.kayit_turu, govde.kayit_kodu, govde.ekler);
  if ('yanit' in dosyalar) return { tamam: false, yanit: dosyalar.yanit };
  return {
    tamam: true,
    deger: {
      ...icerik.deger,
      kopyalar: { ...adresler, ekler: dosyalar.map((ek) => ek.kod) },
      onizleme: { ...onizleme, ekler: [...onizleme.ekler, ...ekSatirlari(dosyalar)] },
    },
  };
}

const KOPYASIZ: Hazirlanan['kopyalar'] = { cc: [], bcc: [], ekler: [] };

/** E-postanın konusu, gövdesi ve teklif belgesi. CC, BCC ve dosyalar burada yoktur. */
function icerigiHazirla(
  b: Baglam,
  govde: Record<string, unknown> | null,
  gidiyor: boolean,
): Sonuc<Hazirlanan> {
  const red = (mesaj: string): Sonuc<Hazirlanan> => ({
    tamam: false,
    yanit: hata(400, 'alan-gecersiz', mesaj),
  });
  const tur = govde?.tur;
  if (!TURLER.includes(tur)) return red('E-postanın türünü seçin.');
  if (tur === 'teklif' && govde?.kayit_turu !== 'firsat') return red('Teklif fırsata gönderilir.');
  const alici = aliciBul(b, govde?.kayit_turu, govde?.kayit_kodu);
  if (!alici.tamam) return alici;
  const adayKaydi =
    govde?.kayit_turu === 'aday'
      ? crmDeposu().adaylar.find((a) => a.kod === govde.kayit_kodu)
      : undefined;
  const gruplar = adayKaydi ? adayGruplari(adayKaydi) : null;
  const e = crmDeposu().eposta;
  const alanlar =
    typeof govde?.alanlar === 'object' && govde.alanlar !== null
      ? (govde.alanlar as Record<string, unknown>)
      : {};
  const coz = metinleriCoz(govde?.metinler);
  if ('mesaj' in coz) return red(coz.mesaj);
  const { metinler } = coz;
  const randevuIstendi = randevuIstegi(govde);
  if (typeof randevuIstendi === 'object') return red(randevuIstendi.mesaj);
  const randevu = randevuIstendi && adayKaydi ? (calisanBaglanti(adayKaydi)?.adres ?? null) : null;
  // Teklif belgesi hesabın imzasını taşır. Teklifte özel imza yok sayılır.
  const gonderen = { ...imzaBul(b, e), ...(tur === 'teklif' ? {} : epostayaOzelImza(metinler)) };
  const ortak = {
    alici: { ad: alici.deger.ad, unvan: alici.deger.unvan, firma: alici.deger.firma },
    gonderen,
    ...gonderenBilgisi(b, e),
  };

  if (tur !== 'teklif' && gruplar?.arama === 'aramayin') {
    const gitmeyen = tur === 'tanitim' ? 'Tanıtım e-postası' : 'E-posta';
    return {
      tamam: false,
      yanit: hata(409, 'aramayin', `Bu müşteri aranmak istemiyor. ${gitmeyen} gönderilmez.`),
    };
  }

  if (tur === 'kisa') {
    const girdi: EpostaGirdisi = {
      alici: ortak.alici,
      konu: '',
      kisa: true,
      talep: false,
      giris: '',
      kapanis: '',
      kartlar: [],
      urunler: [],
      gonderen,
      metinler,
      randevu_secimi: randevu,
    };
    return {
      tamam: true,
      deger: {
        sahip: alici.deger.sahip,
        teklifKodu: null,
        kopyalar: KOPYASIZ,
        onizleme: {
          ...konuSatiri(girdi),
          alici_adi: alici.deger.ad,
          alici_adresi: alici.deger.adres,
          marka: 'Segika',
          gonderen: ortak.gonderenSatiri,
          yanit_adresi: ortak.yanitAdresi,
          html: epostaHtml(girdi),
          duzenleme_html: epostaHtml({ ...girdi, duzenleme: true }),
          duz_metin: epostaMetni(girdi),
          ekler: [],
          belge_html: null,
          randevu_baglantisi: randevu,
          kaynak_izi: JSON.stringify([ortak.alici, alici.deger.adres, ortak.yanitAdresi, randevu]),
        },
      },
    };
  }

  if (tur === 'tanitim') {
    const dogrulama = semaylaDogrula(formSemasi('eposta', BOS_SECENEK), alanlar);
    if (!dogrulama.gecerli) return red(dogrulama.mesaj);
    const kitle = KITLELER.find((k) => k.kod === alanlar.kitle);
    if (!kitle) return red('Alıcı kitlesini seçin.');
    const kartlar = kodListesi(
      alanlar.kartlar,
      KARTLAR.map((k) => k.kod),
    );
    const urunler = kodListesi(
      alanlar.urunler,
      URUN_TANITIMLARI.map((u) => u.kod),
    );
    if (!kartlar || !urunler) return red('Kartları ve ürünleri listeden seçin.');
    if (kartlar.length > EN_COK_KART) return red(`En çok ${EN_COK_KART} kart seçin.`);
    const girdi: EpostaGirdisi = {
      alici: ortak.alici,
      konu: metin(alanlar.konu) || kitle.konu,
      kitle: kitle.kod,
      talep: alanlar.talep === true,
      giris: metin(alanlar.giris) || kitle.giris,
      kapanis: metin(alanlar.kapanis) || kitle.kapanis,
      kartlar: kartlar.length > 0 ? kartlar : konuKartlari(b, gruplar?.konu, kitle.kartlar),
      urunler: urunler.length > 0 ? urunler : kitle.urunler,
      gonderen,
      metinler,
      randevu_secimi: randevu,
    };
    return {
      tamam: true,
      deger: {
        sahip: alici.deger.sahip,
        teklifKodu: null,
        kopyalar: KOPYASIZ,
        onizleme: {
          ...konuSatiri(girdi),
          alici_adi: alici.deger.ad,
          alici_adresi: alici.deger.adres,
          marka: 'Segika',
          gonderen: ortak.gonderenSatiri,
          yanit_adresi: ortak.yanitAdresi,
          html: epostaHtml(girdi),
          duzenleme_html: epostaHtml({ ...girdi, duzenleme: true }),
          duz_metin: epostaMetni(girdi),
          ekler: [],
          belge_html: null,
          randevu_baglantisi: randevu,
          kaynak_izi: JSON.stringify([ortak.alici, alici.deger.adres, ortak.yanitAdresi, randevu]),
        },
      },
    };
  }

  if (typeof govde?.teklif_kodu !== 'string') return red('Gönderilecek teklifi seçin.');
  const teklif = crmDeposu().teklifler.find((t) => t.kod === govde.teklif_kodu);
  if (!teklif || teklif.firsat_kodu !== govde.kayit_kodu) {
    return { tamam: false, yanit: HATALAR.kayitYok() };
  }
  const dogrulama = semaylaDogrula(formSemasi('eposta-teklif', BOS_SECENEK), alanlar);
  if (!dogrulama.gecerli) return red(dogrulama.mesaj);
  const hesap = teklifHesabi(teklif);
  const secenekli = hesap.sunum === 'secenek';
  const yaz = (deger: number) => para(deger, teklif.para_birimi);
  const gecerlilik = gecerlilikCumlesi(teklif);
  const bekliyor = teklif.durum === 'taslak' || teklif.durum === 'gonderildi';
  const paketSecilecek = secenekli && bekliyor;
  // Ekteki PDF fiyatı yazılmamış paketi 0 tutarla gösterirdi.
  const fiyatHatasi = fiyatlariDogrula(teklif);
  if (fiyatHatasi) return { tamam: false, yanit: fiyatHatasi };
  let baglanti = gecerliBaglanti(teklif.kod);
  const firsat = crmDeposu().firsatlar.find((f) => f.kod === teklif.firsat_kodu);
  const suresiGecti = suresiDolduMu(teklif);
  // Paketli teklifte müşteri paket seçemezdi. Satışçı ne yapacağını önizlemede okur.
  if (bekliyor && !baglanti && suresiGecti && secenekli) {
    return { tamam: false, yanit: SURESI_DOLDU(teklif) };
  }
  // Önizleme ve gönderim aynı kuralı kullanır. Günü geçen tek toplamlı teklif bağlantısız gider.
  const baglantiGerekir = bekliyor && !baglanti && !suresiGecti;
  if (gidiyor && baglantiGerekir && firsat) {
    const kayit = baglantiyiAl(b, teklif, () => baglantiBelgesi(b, teklif, firsat));
    if (kayit instanceof Response) return { tamam: false, yanit: kayit };
    baglanti = kayit;
  }
  const baglantiOlusacak = !gidiyor && baglantiGerekir;
  const girdi: EpostaGirdisi = {
    alici: ortak.alici,
    konu: metin(alanlar.konu) || `Fiyat teklifiniz (${teklif.kod})`,
    talep: false,
    giris: metin(alanlar.giris) || (paketSecilecek ? PAKETLI_TEKLIF_GIRISI : TEKLIF_GIRISI),
    kapanis: metin(alanlar.kapanis) || TEKLIF_KAPANISI,
    kartlar: [],
    urunler: [],
    teklif: {
      ...(secenekli ? { paketler: paketler(hesap.kalemler) } : {}),
      satirlar: secenekli
        ? []
        : hesap.kalemler.map((k) => `${k.urun_adi}, ${k.miktar} adet: ${yaz(k.toplam)}`),
      toplam: secenekli ? '' : `Genel toplam: ${yaz(hesap.genel_toplam ?? 0)}`,
      gecerlilik,
      // Paket seçecek müşteri doğrudan seçim adımına gider. Belge o adımda da açılır.
      baglanti: baglanti
        ? `${baglantiSatiri(baglanti).adres}${paketSecilecek ? '/onay' : ''}`
        : null,
      baglanti_olusacak: baglantiOlusacak,
      baglanti_yazisi: paketSecilecek ? 'Paketinizi seçin' : null,
    },
    gonderen,
    metinler,
  };
  // Kabul edilen teklifte onayın günü ve seçilen paket ayrı bir sayfada yazar. Saklanan belge değişmez.
  const belge = onayEkli(
    onaylananBelge(teklif) ??
      teklifBelgesiniKur(b, teklif, { ad: alici.deger.ad, firma: alici.deger.firma }, gonderen),
    onayBilgisi(teklif),
  );
  return {
    tamam: true,
    deger: {
      sahip: alici.deger.sahip,
      teklifKodu: teklif.kod,
      kopyalar: KOPYASIZ,
      onizleme: {
        ...konuSatiri(girdi),
        alici_adi: alici.deger.ad,
        alici_adresi: alici.deger.adres,
        marka: 'Segika',
        gonderen: ortak.gonderenSatiri,
        yanit_adresi: ortak.yanitAdresi,
        html: epostaHtml(girdi),
        duzenleme_html: epostaHtml({ ...girdi, duzenleme: true }),
        duz_metin: epostaMetni(girdi),
        ekler: [
          {
            ad: `Teklif-${teklif.kod}.pdf`,
            tur: 'application/pdf',
            aciklama: 'Teklif belgesi PDF olarak eklenir.',
          },
        ],
        belge_html: belge,
        randevu_baglantisi: null,
        baglanti_notu: baglantiOlusacak
          ? 'Müşterinin açacağı bağlantı e-posta giderken oluşur.'
          : null,
        // Bağlantı e-posta giderken oluşur. Bu yüzden önizlemenin eskidiğini göstermez.
        kaynak_izi: JSON.stringify([
          ortak.alici,
          alici.deger.adres,
          ortak.yanitAdresi,
          { ...girdi.teklif, baglanti: null, baglanti_olusacak: false },
          teklif.surum,
          // Ortak koşullar ve firma bilgileri belgededir. Biri değişirse kullanıcı ekteki PDF'i yeniden görür.
          belge,
        ]),
      },
    },
  };
}

async function govdeOku(request: Request): Promise<Record<string, unknown> | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
}

/** Ayarları yalnız işletme sahibi görür ve değiştirir. */
function sahipBaglami(): Baglam | ReturnType<typeof hata> {
  const b = baglamAl();
  if (b instanceof HttpResponse) return b;
  return b.rol === 'sahip' ? b : HATALAR.yetkiYok();
}

export const crmEpostaIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/eposta/secenekler`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const hazir = hazirMi(crmDeposu().eposta);
    return yanit({
      kitleler: KITLELER.map((k) => ({ ...k, kartlar: [...k.kartlar], urunler: [...k.urunler] })),
      kartlar: KARTLAR.map((k) => ({ kod: k.kod, baslik: k.baslik, metin: k.metin })),
      urunler: URUN_TANITIMLARI.map((u) => ({ kod: u.kod, ad: u.ad, ozet: u.ozet })),
      en_cok_kart: EN_COK_KART,
      gonderim_hazir: hazir,
      gonderim_cumlesi: hazir
        ? 'E-posta gönderimi hazır.'
        : 'E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.',
    } satisfies Sema<'CrmEpostaSecenekleri'>);
  }),

  http.post(`${API}/crm/eposta/onizle`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sonuc = hazirla(b, await govdeOku(request));
    return sonuc.tamam ? yanit(sonuc.deger.onizleme) : sonuc.yanit;
  }),

  http.post(`${API}/crm/eposta/gonder`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    // Teklifi göndermek teklifin durumunu değiştirir. Fırsatı yazamayan rol teklifi gönderemez.
    if (govde?.tur === 'teklif' && !izinler(b).firsat_yazabilir) return FIRSATI_OKUR();
    const sonuc = hazirla(b, govde);
    if (!sonuc.tamam) return sonuc.yanit;
    if (govde?.tur === 'kisa') {
      const yazilan = metinleriCoz(govde.metinler);
      const yazilar = 'metinler' in yazilan ? yazilan.metinler : {};
      if (!yazilar['kisa:konu']?.trim()) return hata(400, 'alan-gecersiz', 'Konuyu yazın.');
      if (!yazilar['kisa:govde']?.trim()) {
        return hata(400, 'alan-gecersiz', 'E-postanın metnini yazın.');
      }
    }
    const depo = crmDeposu();
    if (!hazirMi(depo.eposta)) return HAZIR_DEGIL();
    const anahtar = request.headers.get('Idempotency-Key');
    const onceki = anahtar ? depo.eposta.gonderimler.find((g) => g.anahtar === anahtar) : undefined;
    const icerikYaz = ({ onizleme: o, kopyalar }: Hazirlanan) =>
      JSON.stringify([o.alici_adresi, o.konu, o.duz_metin, kopyalar]);
    const cevap = (g: EpostaGonderimKaydi) => yanit(gonderimYaniti(g, depo.eposta), 202);
    const { onizleme } = sonuc.deger;
    if (onceki) {
      if (onceki.icerik === icerikYaz(sonuc.deger)) return cevap(onceki);
      return hata(
        409,
        'onceki-gonderildi',
        'Bu e-postanın önceki hâli gitti. Yeni hâli gitmedi. Yeni hâli de göndermek için yeniden gönderin.',
      );
    }
    if (govde?.kaynak_izi !== undefined && govde.kaynak_izi !== onizleme.kaynak_izi) {
      return hata(
        409,
        'onizleme-eski',
        'Önizleme siz bakarken değişti. E-posta gitmedi. Yeni önizlemeye bakın ve yeniden gönderin.',
      );
    }
    const kayitTuru = govde?.kayit_turu === 'aday' ? 'aday' : 'firsat';
    const kayitKodu = String(govde?.kayit_kodu);
    // Denetimler geçti. Teklifin bağlantısı şimdi oluşur ve giden metne yazılır.
    const giden = hazirla(b, govde, true);
    if (!giden.tamam) return giden.yanit;
    const icerik = icerikYaz(giden.deger);
    const { teklifKodu } = sonuc.deger;
    const yeni: EpostaGonderimKaydi = {
      kod: sonrakiKod(
        'EPG',
        depo.eposta.gonderimler.map((g) => g.kod),
      ),
      durum: 'kuyrukta',
      an: Date.now(),
      tur: govde?.tur as EpostaGonderimKaydi['tur'],
      kayit_turu: kayitTuru,
      kayit_kodu: kayitKodu,
      alici_adresi: onizleme.alici_adresi,
      teklif: teklifKodu,
      teklif_izi: teklifIzi(teklifKodu),
      zaman: `${meta.bugun}T09:00:00+03:00`,
      anahtar,
      icerik,
    };
    depo.eposta.gonderimler.push(yeni);
    const gidenTeklif = depo.teklifler.find((t) => t.kod === teklifKodu);
    if (gidenTeklif && giden.deger.onizleme.belge_html) {
      belgeyiEsitle(gidenTeklif, giden.deger.onizleme.belge_html);
      yeni.belge_html = giden.deger.onizleme.belge_html;
    }
    const taslak = taslakAnahtari(b, govde ?? {});
    if (typeof taslak === 'string') taslagiYaz(taslak, null);
    // Adayın durumu ve teklifin durumu e-posta gidince değişir: `crmEpostaGonderimleri.ts`.
    hareketEkle(b, kayitTuru, kayitKodu, sonuc.deger.sahip, {
      tur: 'eposta',
      ozet: sonuc.deger.onizleme.konu,
      gonderim: yeni.kod,
    });
    const kayitAdi = kayitBul(kayitTuru, kayitKodu)?.ad ?? kayitKodu;
    denetimYaz(b, 'eposta', `“${kayitAdi}” kaydına gidecek e-postayı gönderim sırasına aldı.`, {
      kod: kayitKodu,
      ad: kayitAdi,
    });
    return cevap(yeni);
  }),

  http.get(`${API}/crm/eposta/taslak`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const anahtar = taslakAnahtari(b, Object.fromEntries(new URL(request.url).searchParams));
    if (typeof anahtar !== 'string') return anahtar;
    const taslak = crmDeposu().eposta.taslaklar[anahtar] ?? { alanlar: {}, metinler: {} };
    const ekler = (taslak.ekler ?? []).filter((kod) =>
      crmDeposu().ekler.some((e) => e.kod === kod),
    );
    return yanit({
      ...taslak,
      ekler: ekler.length > 0 ? ekler : undefined,
    } satisfies Sema<'CrmEpostaTaslagi'>);
  }),

  http.put(`${API}/crm/eposta/taslak`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = (await govdeOku(request)) ?? {};
    const anahtar = taslakAnahtari(b, govde);
    if (typeof anahtar !== 'string') return anahtar;
    const coz = metinleriCoz(govde.metinler);
    if ('mesaj' in coz) return hata(400, 'alan-gecersiz', coz.mesaj);
    let alanlar: Record<string, unknown> = {};
    if (govde.tur === 'tanitim' && typeof govde.alanlar === 'object' && govde.alanlar !== null) {
      const sema = formSemasi('eposta', BOS_SECENEK);
      const sonuc = semaylaDogrula(
        sema && { ...sema, required: [] },
        govde.alanlar as Record<string, unknown>,
      );
      if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
      alanlar = sonuc.alanlar;
    }
    const randevu = randevuIstegi(govde);
    if (typeof randevu === 'object') return hata(400, 'alan-gecersiz', randevu.mesaj);
    const adresler = adresleriCoz(govde);
    if ('yanit' in adresler) return adresler.yanit;
    const dosyalar = dosyalariBul(b, govde.kayit_turu, govde.kayit_kodu, govde.ekler);
    if ('yanit' in dosyalar) return dosyalar.yanit;
    const taslak: EpostaTaslagi = {
      alanlar,
      metinler: coz.metinler,
      ...(adresler.cc.length > 0 ? { cc: adresler.cc } : {}),
      ...(adresler.bcc.length > 0 ? { bcc: adresler.bcc } : {}),
      ...(dosyalar.length > 0 ? { ekler: dosyalar.map((ek) => ek.kod) } : {}),
      ...(randevu ? { randevu_baglantisi: true } : {}),
    };
    const dolu = Object.keys(alanlar).length + Object.keys(coz.metinler).length > 0;
    taslagiYaz(anahtar, dolu || Object.keys(taslak).length > 2 ? taslak : null);
    return yanit(taslak satisfies Sema<'CrmEpostaTaslagi'>);
  }),

  http.get(`${API}/crm/eposta/imza`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(imzaBul(b, crmDeposu().eposta) satisfies Sema<'CrmEpostaImzasi'>);
  }),

  http.put(`${API}/crm/eposta/imza`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const gelen =
      typeof govde?.alanlar === 'object' && govde.alanlar !== null
        ? (govde.alanlar as Record<string, unknown>)
        : {};
    // Boş metin alanı siler. Şema boş e-posta adresini kabul etmez, bu yüzden yalnız dolu alanlar denetlenir.
    const dolu = Object.fromEntries(Object.entries(gelen).filter(([, deger]) => deger !== ''));
    const sonuc = semaylaDogrula(formSemasi('eposta-imza', BOS_SECENEK), dolu);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const e = crmDeposu().eposta;
    const kisi = b.oturum.kullanici.eposta;
    const degisen = Object.fromEntries(
      IMZA_ALANLARI.filter((ad) => ad in gelen).map((ad) => [ad, metin(sonuc.alanlar[ad])]),
    );
    // Kullanıcı yalnız kendi imzasını değiştirir. Anahtar oturumdaki e-posta adresidir.
    e.imzalar[kisi] = { ...(Object.hasOwn(e.imzalar, kisi) ? e.imzalar[kisi] : {}), ...degisen };
    return yanit(imzaBul(b, e) satisfies Sema<'CrmEpostaImzasi'>);
  }),

  http.get(`${API}/crm/eposta/ayarlar`, () => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    return yanit(ayarYaniti(crmDeposu().eposta));
  }),

  http.put(`${API}/crm/eposta/ayarlar`, async ({ request }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const e = crmDeposu().eposta;
    const gelen =
      typeof govde?.alanlar === 'object' && govde.alanlar !== null
        ? (govde.alanlar as Record<string, unknown>)
        : {};
    const bolum = govde?.bolum;
    if (bolum !== undefined && !ayarBolumuMu(bolum)) {
      return hata(400, 'bolum-gecersiz', 'Bu ayar bölümü tanınmıyor.');
    }
    const sema = formSemasi(bolum ?? 'eposta-ayarlari', BOS_SECENEK);
    const sonuc = semaylaDogrula(sema, gelen);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    if (govde?.surum !== e.surum) return SURUM_ESKI();
    if (sema && 'posta_sunuculari' in (sema.properties ?? {})) {
      const liste = postaListesiniCoz(metin(sonuc.alanlar.posta_sunuculari));
      if (liste.hata) return hata(400, 'alan-gecersiz', liste.hata);
    }
    // Gizli anahtarın değeri saklanmaz. Boş gelen anahtar kayıtlı anahtarı değiştirmez.
    if (metin(sonuc.alanlar.api_anahtari)) e.apiAnahtariVar = true;
    if (metin(sonuc.alanlar.webhook_anahtari)) e.webhookAnahtariVar = true;
    // Yalnız formun alanları değişir. Öteki bölümlerin alanları yerinde kalır.
    const kalan = Object.entries(e.alanlar).filter(([ad]) => !(ad in (sema?.properties ?? {})));
    e.alanlar = Object.fromEntries([
      ...kalan,
      ...Object.entries(sonuc.alanlar)
        .filter(([ad]) => !(GIZLI_ALANLAR as readonly string[]).includes(ad))
        .map(([ad, deger]) => [ad, String(deger)]),
    ]);
    e.surum = sonrakiSurum(e.surum);
    denetimYaz(b, 'ayar', BOLUM_CUMLELERI[bolum ?? 'eposta-gonderimi']);
    return yanit(ayarYaniti(e));
  }),

  http.post(`${API}/crm/eposta/ayarlar/sina`, () => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const e = crmDeposu().eposta;
    const adimlar: Sema<'CrmEpostaSinamaAdimi'>[] = [
      e.alanlar.gonderen_adresi
        ? {
            kod: 'gonderen',
            ad: 'Gönderen adresi',
            durum: 'gecti',
            cumle: `Gönderen adresi ${e.alanlar.gonderen_adresi} olarak yazılmış.`,
          }
        : {
            kod: 'gonderen',
            ad: 'Gönderen adresi',
            durum: 'kaldi',
            cumle: 'Gönderen adresini yazın.',
          },
      e.alanlar.eposta_hesabi
        ? {
            kod: 'hesap',
            ad: 'Kayıtlı e-posta hesabı',
            durum: 'gecti',
            cumle: `"${e.alanlar.eposta_hesabi}" hesabı kayıtlı. Örnek sunucu hesabı gerçekten denemez.`,
          }
        : {
            kod: 'hesap',
            ad: 'Kayıtlı e-posta hesabı',
            durum: e.alanlar.gonderim_yolu === 'mailgun-api' ? 'atlandi' : 'kaldi',
            cumle: 'Kayıtlı e-posta hesabının adını yazın.',
          },
      e.apiAnahtariVar
        ? {
            kod: 'mailgun-api',
            ad: 'Mailgun bağlantısı',
            durum: 'gecti',
            cumle: 'Gönderim anahtarı kayıtlı. Örnek sunucu Mailgun’a gerçekten bağlanmaz.',
          }
        : {
            kod: 'mailgun-api',
            ad: 'Mailgun bağlantısı',
            durum: e.alanlar.gonderim_yolu === 'mailgun-api' ? 'kaldi' : 'atlandi',
            cumle: 'Gönderim anahtarı yazılmadı. Gönderim kayıtlı e-posta hesabıyla yapılır.',
          },
    ];
    const basarili = adimlar.every((adim) => adim.durum !== 'kaldi');
    return yanit({
      basarili,
      cumle: basarili
        ? 'Bağlantı sınaması geçti.'
        : 'Bağlantı sınaması kaldı. Kalan adımı düzeltin.',
      adimlar,
    } satisfies Sema<'CrmEpostaSinama'>);
  }),

  http.get(`${API}/crm/teklifler/:kod/pdf`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const teklif = depo.teklifler.find((t) => t.kod === String(params.kod));
    const firsat = depo.firsatlar.find((f) => f.kod === teklif?.firsat_kodu);
    if (!teklif || !firsat || !gorebilir(b, firsat.sahip_kodu)) return HATALAR.kayitYok();
    const fiyatHatasi = fiyatlariDogrula(teklif);
    if (fiyatHatasi) return fiyatHatasi;
    return hata(501, 'pdf-yok', 'Örnek sunucu PDF üretmez. PDF gerçek sunucuda hazırlanır.');
  }),
];
