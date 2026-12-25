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
  hareketEkle,
  kayitBul,
  kurumBul,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
} from './crm';
import { konuBul } from './durumGruplari';
import {
  EN_COK_KART,
  KARTLAR,
  KITLELER,
  URUN_TANITIMLARI,
  type EpostaDurumu,
} from './crmEpostaVeri';
import { epostaHtml, epostaMetni, type EpostaGirdisi } from './crmEpostaSablonu';
import { teklifBelgesi } from './crmTeklifBelgesi';
import { formSemasi, semaylaDogrula } from './crmSema';
import { baglantiSatiri, gecerliBaglanti, hesapla } from './crmTeklif';
import type { TeklifKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Onizleme = Sema<'CrmEpostaOnizleme'>;
type Sonuc<T> = { tamam: true; deger: T } | { tamam: false; yanit: ReturnType<typeof hata> };

const BOS_SECENEK = { kurumlar: [], kisiler: [] };
const GIZLI_ALANLAR = ['api_anahtari', 'webhook_anahtari'] as const;
const TEKLIF_GIRISI =
  'Görüşmemizde konuştuğumuz fiyat teklifini hazırladık.\nTeklifin ayrıntısı ekteki PDF dosyasındadır.';
const TEKLIF_KAPANISI = 'Sorunuz olursa bu e-postayı yanıtlayabilirsiniz.';
const ADRES_YOK = () =>
  hata(409, 'eposta-yok', 'Bu kaydın e-posta adresi yok. Önce e-posta adresini yazın.');
export const HAZIR_DEGIL = () =>
  hata(409, 'eposta-hazir-degil', 'E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.');

const DOVIZ = {
  USD: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'USD' }),
  EUR: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'EUR' }),
};
const para = (deger: number, birim: Sema<'CrmParaBirimi'>) =>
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
    ? { gonderenSatiri: `${kullanici.ad} <${kullanici.eposta}>`, yanitAdresi: kullanici.eposta }
    : { gonderenSatiri: sabit, yanitAdresi: kullanici.eposta };
}

/**
 * E-postanın ve teklif belgesinin imzası. İmza oturumdaki kullanıcınındır.
 * Kullanıcı unvanını ya da telefonunu yazmadıysa ayarlardaki ortak değer kullanılır.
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
    ad: kullanici.ad,
    unvan: kendi?.unvan || (e.alanlar.imza_unvani ?? ''),
    telefon: kendi?.telefon || (e.alanlar.imza_telefonu ?? ''),
    eposta: kullanici.eposta,
  };
}

function ucNoktalari(e: EpostaDurumu): Sema<'CrmEpostaUcNoktasi'>[] {
  const taban = e.alanlar.api_tabani ?? '';
  const alan = e.alanlar.alan_adi ?? '';
  return [
    {
      ad: 'Frappe e-posta hesabı',
      yontem: 'SMTP',
      adres: e.alanlar.eposta_hesabi ?? '',
      aciklama: 'Frappe e-postayı bu hesabın SMTP bilgisiyle Mailgun üzerinden gönderir.',
    },
    {
      ad: 'Mailgun: e-posta gönderimi',
      yontem: 'POST',
      adres: `${taban}/v3/${alan}/messages`,
      aciklama: 'Gönderim yolu Mailgun API ise sunucu e-postayı bu adrese yollar.',
    },
    {
      ad: 'Mailgun: teslim olayları',
      yontem: 'GET',
      adres: `${taban}/v3/${alan}/events`,
      aciklama: 'Sunucu e-postanın teslim edilip edilmediğini bu adresten okur.',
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
function aliciBul(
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

/**
 * Teklif belgesinin HTML metnini kurar. E-posta eki ve web bağlantısı aynı belgeyi kullanır.
 * Belgeyi hazırlayan kişi oturumdaki kullanıcıdır. Alıcı yoksa belge "Sayın Yetkili" diye başlar.
 */
export function teklifBelgesiniKur(
  b: Baglam,
  teklif: TeklifKaydi,
  alici: { ad: string; firma: string },
): string {
  const e = crmDeposu().eposta;
  const hesap = hesapla(teklif.kalemler, teklif.para_birimi);
  const yaz = (deger: number) => para(deger, teklif.para_birimi);
  const iskontoVar = hesap.iskonto_tutari > 0;
  return teklifBelgesi({
    kod: teklif.kod,
    tarih: `${haftaGunluTarih(teklif.olusturma_tarihi)} günü`,
    alici,
    kalemler: hesap.kalemler.map((k) => ({
      ad: k.urun_adi,
      miktar: k.miktar,
      birim: yaz(k.birim_fiyat),
      iskonto: yuzde(k.iskonto_orani),
      kdv: yuzde(k.kdv_orani),
      toplam: yaz(k.toplam),
      ozellikler: k.ozellikler,
    })),
    toplamlar: [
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
    kosullar: (e.alanlar.teklif_kosullari ?? '').split(/\n+/).filter(Boolean),
    gonderen: imzaBul(b, e),
    firma: {
      ad: e.alanlar.firma_adi ?? '',
      adres: (e.alanlar.firma_adresi ?? '').split(/\n+/).filter(Boolean),
      telefon: e.alanlar.firma_telefonu ?? '',
      site: e.alanlar.firma_sitesi ?? '',
    },
  });
}

interface Hazirlanan {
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

/** Önizlemeyi ve gönderimi aynı yoldan hazırlar. Böylece gönderilen e-posta önizlemeyle aynı olur. */
function hazirla(b: Baglam, govde: Record<string, unknown> | null): Sonuc<Hazirlanan> {
  const red = (mesaj: string): Sonuc<Hazirlanan> => ({
    tamam: false,
    yanit: hata(400, 'alan-gecersiz', mesaj),
  });
  const tur = govde?.tur;
  if (tur !== 'tanitim' && tur !== 'teklif') return red('E-postanın türünü seçin.');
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
  const gonderen = imzaBul(b, e);
  const ortak = {
    alici: { ad: alici.deger.ad, unvan: alici.deger.unvan, firma: alici.deger.firma },
    gonderen,
    ...gonderenBilgisi(b, e),
  };

  if (tur === 'tanitim') {
    if (gruplar?.arama === 'aramayin') {
      return {
        tamam: false,
        yanit: hata(
          409,
          'aramayin',
          'Bu müşteri aranmak istemiyor. Tanıtım e-postası gönderilmez.',
        ),
      };
    }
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
      talep: alanlar.talep === true,
      giris: metin(alanlar.giris) || kitle.giris,
      kapanis: metin(alanlar.kapanis) || kitle.kapanis,
      kartlar: kartlar.length > 0 ? kartlar : konuKartlari(b, gruplar?.konu, kitle.kartlar),
      urunler: urunler.length > 0 ? urunler : kitle.urunler,
      gonderen,
    };
    return {
      tamam: true,
      deger: {
        sahip: alici.deger.sahip,
        teklifKodu: null,
        onizleme: {
          konu: girdi.konu,
          alici_adi: alici.deger.ad,
          alici_adresi: alici.deger.adres,
          gonderen: ortak.gonderenSatiri,
          yanit_adresi: ortak.yanitAdresi,
          html: epostaHtml(girdi),
          duz_metin: epostaMetni(girdi),
          ekler: [],
          belge_html: null,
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
  const hesap = hesapla(teklif.kalemler, teklif.para_birimi);
  const yaz = (deger: number) => para(deger, teklif.para_birimi);
  const gecerlilik = gecerlilikCumlesi(teklif);
  const baglanti = gecerliBaglanti(teklif.kod);
  const girdi: EpostaGirdisi = {
    alici: ortak.alici,
    konu: metin(alanlar.konu) || `Fiyat teklifiniz (${teklif.kod})`,
    talep: false,
    giris: metin(alanlar.giris) || TEKLIF_GIRISI,
    kapanis: metin(alanlar.kapanis) || TEKLIF_KAPANISI,
    kartlar: [],
    urunler: [],
    teklif: {
      satirlar: hesap.kalemler.map((k) => `${k.urun_adi}, ${k.miktar} adet: ${yaz(k.toplam)}`),
      toplam: `Genel toplam: ${yaz(hesap.genel_toplam)}`,
      gecerlilik,
      // Teklifin geçerli web bağlantısı varsa e-posta bağlantıyı da taşır.
      baglanti: baglanti ? baglantiSatiri(baglanti).adres : null,
    },
    gonderen,
  };
  const belge = teklifBelgesiniKur(b, teklif, { ad: alici.deger.ad, firma: alici.deger.firma });
  return {
    tamam: true,
    deger: {
      sahip: alici.deger.sahip,
      teklifKodu: teklif.kod,
      onizleme: {
        konu: girdi.konu,
        alici_adi: alici.deger.ad,
        alici_adresi: alici.deger.adres,
        gonderen: ortak.gonderenSatiri,
        yanit_adresi: ortak.yanitAdresi,
        html: epostaHtml(girdi),
        duz_metin: epostaMetni(girdi),
        ekler: [
          {
            ad: `Teklif-${teklif.kod}.pdf`,
            tur: 'application/pdf',
            aciklama: 'Teklif belgesi PDF olarak eklenir.',
          },
        ],
        belge_html: belge,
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
    const sonuc = hazirla(b, govde);
    if (!sonuc.tamam) return sonuc.yanit;
    const depo = crmDeposu();
    if (!hazirMi(depo.eposta)) return HAZIR_DEGIL();
    const anahtar = request.headers.get('Idempotency-Key');
    const onceki = anahtar ? depo.eposta.gonderimler.find((g) => g.anahtar === anahtar) : undefined;
    const cevap = (g: (typeof depo.eposta.gonderimler)[number]) =>
      yanit(
        {
          kod: g.kod,
          durum: g.durum,
          cumle: g.cumle,
          zaman: g.zaman,
        } satisfies Sema<'CrmEpostaGonderimi'>,
        202,
      );
    if (onceki) return cevap(onceki);
    const yeni = {
      kod: sonrakiKod(
        'EPG',
        depo.eposta.gonderimler.map((g) => g.kod),
      ),
      durum: 'kuyrukta' as const,
      cumle: 'E-postayı gönderim kuyruğuna aldık. Örnek sunucu e-postayı gerçekten göndermez.',
      zaman: `${meta.bugun}T09:00:00+03:00`,
      anahtar,
    };
    depo.eposta.gonderimler.push(yeni);
    const kayitTuru = govde?.kayit_turu === 'aday' ? 'aday' : 'firsat';
    const kayitKodu = String(govde?.kayit_kodu);
    hareketEkle(b, kayitTuru, kayitKodu, sonuc.deger.sahip, {
      tur: 'eposta',
      ozet: sonuc.deger.onizleme.konu,
    });
    const aday = depo.adaylar.find((a) => kayitTuru === 'aday' && a.kod === kayitKodu);
    if (aday && govde?.tur === 'tanitim') {
      aday.gruplar = { ...adayGruplari(aday), eposta_durumu: 'gonderildi' };
    }
    const kayitAdi = kayitBul(kayitTuru, kayitKodu)?.ad ?? kayitKodu;
    denetimYaz(b, 'eposta', `“${kayitAdi}” kaydına e-posta gönderdi.`, {
      kod: kayitKodu,
      ad: kayitAdi,
    });
    const teklif = depo.teklifler.find((t) => t.kod === sonuc.deger.teklifKodu);
    if (teklif?.durum === 'taslak') {
      teklif.durum = 'gonderildi';
      teklif.surum = sonrakiSurum(teklif.surum);
    }
    return cevap(yeni);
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
    const sonuc = semaylaDogrula(formSemasi('eposta-imza', BOS_SECENEK), gelen);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const e = crmDeposu().eposta;
    // Kullanıcı yalnız kendi imzasını değiştirir. Anahtar oturumdaki e-posta adresidir.
    e.imzalar[b.oturum.kullanici.eposta] = {
      unvan: metin(sonuc.alanlar.unvan),
      telefon: metin(sonuc.alanlar.telefon),
    };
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
    const sonuc = semaylaDogrula(formSemasi('eposta-ayarlari', BOS_SECENEK), gelen);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    if (govde?.surum !== e.surum) return SURUM_ESKI();
    // Gizli anahtarın değeri saklanmaz. Boş gelen anahtar kayıtlı anahtarı değiştirmez.
    if (metin(sonuc.alanlar.api_anahtari)) e.apiAnahtariVar = true;
    if (metin(sonuc.alanlar.webhook_anahtari)) e.webhookAnahtariVar = true;
    e.alanlar = Object.fromEntries(
      Object.entries(sonuc.alanlar)
        .filter(([ad]) => !(GIZLI_ALANLAR as readonly string[]).includes(ad))
        .map(([ad, deger]) => [ad, String(deger)]),
    );
    e.surum = sonrakiSurum(e.surum);
    denetimYaz(b, 'ayar', 'e-posta ayarlarını değiştirdi.');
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
            ad: 'Frappe e-posta hesabı',
            durum: 'gecti',
            cumle: `"${e.alanlar.eposta_hesabi}" hesabı kayıtlı. Örnek sunucu hesabı gerçekten denemez.`,
          }
        : {
            kod: 'hesap',
            ad: 'Frappe e-posta hesabı',
            durum: e.alanlar.gonderim_yolu === 'mailgun-api' ? 'atlandi' : 'kaldi',
            cumle: 'Frappe e-posta hesabının adını yazın.',
          },
      e.apiAnahtariVar
        ? {
            kod: 'mailgun-api',
            ad: 'Mailgun API',
            durum: 'gecti',
            cumle: 'API anahtarı kayıtlı. Örnek sunucu Mailgun’a gerçekten bağlanmaz.',
          }
        : {
            kod: 'mailgun-api',
            ad: 'Mailgun API',
            durum: e.alanlar.gonderim_yolu === 'mailgun-api' ? 'kaldi' : 'atlandi',
            cumle: 'API anahtarı yazılmadı. Gönderim Frappe e-posta hesabıyla yapılır.',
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
    return hata(501, 'pdf-yok', 'Örnek sunucu PDF üretmez. PDF gerçek sunucuda hazırlanır.');
  }),
];
