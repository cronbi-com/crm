/**
 * CRM teklif uçları: teklif hesabı, teklif kaydı ve durumu. Ürün kataloğu `crmUrun.ts` dosyasındadır.
 *
 * İskontoyu, KDV'yi, kur çevrimini ve toplamları burası hesaplar. Ön yüz yalnız gösterir.
 * Kurlar örnek değerlerdir ve projeye özeldir. Teklif yalnız kendi projesinin ürününü kabul eder.
 * Yetki kuralı fırsatla aynıdır: ortak yalnız kendi fırsatının teklifini görür.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { haftaGunluTarih } from './bicim';
import {
  acikMi,
  bildirimEkle,
  crmDeposu,
  denetimYaz,
  FIRSATI_OKUR,
  gorunenAd,
  hareketEkle,
  izinliBaglam,
  kurumBul,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
  firsatYazanBaglami,
} from './crm';
import { kabuluSabitle } from './crmBaglantiKaydi';
import { fark } from './crmDenetimDegerleri';
import { gonderimSuruyor } from './crmEpostaGonderimleri';
import { gonderimYaniti } from './crmEpostaSonucu';
import { aramaOku, aramayaUyar, kodUyar } from './crmSayfalama';
import { kararBilgisi } from './crmTeklifKarari';
import {
  kalemiSabitle,
  type FirsatKaydi,
  type TeklifBaglantisiKaydi,
  type TeklifKalemiKaydi,
  type TeklifKaydi,
} from './crmVeri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type ParaBirimi = Sema<'CrmParaBirimi'>;

const TARIH = /^\d{4}-\d{2}-\d{2}$/;
export const DURUM_ADLARI: Record<Sema<'CrmTeklifDurumu'>, string> = {
  taslak: 'Taslak',
  gonderildi: 'Gönderildi',
  kabul: 'Kabul edildi',
  red: 'Reddedildi',
};

/** Teklifin durum sırası. Kabul ve ret son durumdur. */
const GECISLER: Record<Sema<'CrmTeklifDurumu'>, readonly Sema<'CrmTeklifDurumu'>[]> = {
  taslak: ['gonderildi'],
  gonderildi: ['kabul', 'red'],
  kabul: [],
  red: [],
};

export const FIRSAT_KAPALI = () =>
  hata(409, 'firsat-kapali', 'Bu fırsat kapandı. Kapalı fırsata teklif hazırlanmaz.');

/** Oranı on binde bire çevirir. Böylece hesap tam sayıyla yapılır. */
const onBinde = (oran: number) => Math.round(oran * 10_000);

const DOVIZ_SIMGELERI = { USD: '$', EUR: '€' };

/** Paketin KDV hariç fiyatı: "24.000 TL + KDV" gibi. Kuruş yalnız varsa yazılır. */
function fiyatMetni(tutar: number, birim: ParaBirimi, kdvVar: boolean): string {
  const sayi = tutar.toLocaleString('tr-TR', {
    minimumFractionDigits: birim === 'TRY' && Number.isInteger(tutar) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const metin = birim === 'TRY' ? `${sayi} TL` : `${DOVIZ_SIMGELERI[birim]}${sayi}`;
  return kdvVar ? `${metin} + KDV` : metin;
}

const yuzdeMetni = (oran: number) => `%${String(onBinde(oran) / 100).replace('.', ',')}`;

/**
 * Kalemlerin ve teklifin tutarlarını hesaplar. Her tutar kuruşa yuvarlanır.
 * Seçenekli teklifin toplamları boştur. Paketler birbirinin seçeneğidir, toplanırsa yanlış tutar çıkar.
 */
export function hesapla(
  kalemler: readonly TeklifKalemiKaydi[],
  paraBirimi: ParaBirimi,
  sunum: Sema<'CrmTeklifSunumu'> = 'toplam',
): Sema<'CrmTeklifOnizleme'> {
  const secenekli = sunum === 'secenek';
  // Kur tablosu projeye özeldir. Teklif kendi projesinin kuruyla çevrilir.
  const kur = crmDeposu().kurlar[paraBirimi];
  // Hesap kuruş cinsinden tam sayıyla yapılır. Böylece yarım kuruş her zaman yukarı yuvarlanır.
  // Ürünün adı, fiyatı ve özellikleri kaleme kopyalanmıştır. Hesap bu kopyayla yapılır.
  const kuruslar = kalemler.map((k) => {
    const birim = Math.round(((k.birim_fiyat ?? 0) / kur) * 100);
    const ara = birim * k.miktar;
    const iskonto = Math.round((ara * onBinde(k.iskonto_orani)) / 10_000);
    const kdvOrani = k.kdv_orani ?? 0;
    const kdv = Math.round(((ara - iskonto) * onBinde(kdvOrani)) / 10_000);
    return { k, birim, ara, iskonto, kdvOrani, kdv, toplam: ara - iskonto + kdv };
  });
  const lira = (deger: number) => deger / 100;
  const topla = (alan: 'ara' | 'iskonto' | 'kdv' | 'toplam') =>
    secenekli ? null : lira(kuruslar.reduce((toplam, satir) => toplam + satir[alan], 0));
  const paketAlanlari = (s: (typeof kuruslar)[number], i: number) => {
    const haric = lira(s.ara - s.iskonto);
    return {
      sira: i + 1,
      haric_tutar: haric,
      fiyat_metni: fiyatMetni(haric, paraBirimi, onBinde(s.kdvOrani) > 0),
      notlar: [
        ...(s.k.kapsam ? [s.k.kapsam] : []),
        ...(s.k.miktar > 1 ? [`${s.k.miktar} adet`] : []),
        ...(s.iskonto ? [`Fiyattan ${yuzdeMetni(s.k.iskonto_orani)} iskonto düşüldü.`] : []),
      ],
    };
  };
  return {
    sunum,
    para_birimi: paraBirimi,
    kalemler: kuruslar.map((s, i): Sema<'CrmTeklifKalemi'> => ({
      urun_kodu: s.k.urun_kodu,
      urun_adi: s.k.urun_adi ?? s.k.urun_kodu,
      ozellikler: [...(s.k.ozellikler ?? [])],
      miktar: s.k.miktar,
      birim_fiyat: lira(s.birim),
      iskonto_orani: s.k.iskonto_orani,
      ara_toplam: lira(s.ara),
      iskonto_tutari: lira(s.iskonto),
      kdv_orani: s.kdvOrani,
      kdv_tutari: lira(s.kdv),
      toplam: lira(s.toplam),
      ...(s.k.kapsam ? { kapsam: s.k.kapsam } : {}),
      ...(secenekli ? paketAlanlari(s, i) : {}),
    })),
    ara_toplam: topla('ara'),
    iskonto_tutari: topla('iskonto'),
    kdv_tutari: topla('kdv'),
    genel_toplam: topla('toplam'),
  };
}

/** Teklifin kaydındaki kalemlerin ve sunumun hesabı. */
export const teklifHesabi = (t: TeklifKaydi) => hesapla(t.kalemler, t.para_birimi, t.sunum);

/** Kabul edilen paketin sırası. Tek toplamlı teklifte seçim yoktur. Geçersiz seçimde yanıt döner. */
export function paketiDogrula(t: TeklifKaydi, gelen: unknown): number | null | Response {
  if (t.sunum !== 'secenek') return null;
  return typeof gelen === 'number' &&
    Number.isInteger(gelen) &&
    gelen >= 1 &&
    gelen <= t.kalemler.length
    ? gelen
    : hata(400, 'paket-secin', 'Bir paket seçin.');
}

/** KDV hariç tutarı 0 olan paketlerin adları. Tek toplamlı teklifte 0 tutarlı kalem serbesttir, liste boş döner. */
export function fiyatsizPaketler(teklif: TeklifKaydi): string[] {
  const hesap = teklifHesabi(teklif);
  if (hesap.sunum !== 'secenek') return [];
  return [...new Set(hesap.kalemler.filter((k) => k.haric_tutar === 0).map((k) => k.urun_adi))];
}

/** Tutarı 0 olan paket müşteriye gitmez. Gönderen ve paylaşan her yol bu kuralı çağırır. */
export function fiyatlariDogrula(teklif: TeklifKaydi): ReturnType<typeof hata> | null {
  const adlar = fiyatsizPaketler(teklif);
  if (adlar.length === 0) return null;
  return hata(
    409,
    'fiyat-yok',
    `Fiyatı 0 TL olan paket var: ${adlar.map((ad) => `“${ad}”`).join(', ')}. Önce ürünün fiyatını yazın ya da iskontoyu düşürün. Sonra teklifi düzenleyin ve yeniden kaydedin. Fiyatı siz yazamıyorsanız yöneticinize haber verin.`,
  );
}

/** Teklifin geçerlilik günü geçti mi? Önizleme, gönderim ve bağlantı aynı kuralı kullanır. */
export const suresiDolduMu = (t: TeklifKaydi): boolean =>
  t.gecerlilik_tarihi !== null && t.gecerlilik_tarihi < meta.bugun;

export const SURESI_DOLDU = (t: TeklifKaydi) =>
  hata(
    409,
    'teklif-suresi-doldu',
    `Teklifin geçerlilik günü geçti. ${
      t.durum === 'taslak'
        ? 'Teklifi düzenleyin ve yeni bir gün yazın.'
        : 'Teklifi kopyalayın ve kopyaya yeni bir gün yazın.'
    }`,
  );

/** Denetim kaydına ve bildirime eklenen cümle. */
export function secimCumlesi(t: TeklifKaydi): string {
  const secilen = t.secilen_paket ? t.kalemler[t.secilen_paket - 1] : undefined;
  if (!secilen) return '';
  const kapsam = secilen.kapsam ? ` Kapsamı: ${secilen.kapsam.replace(/\.+$/, '')}.` : '';
  return ` Seçilen paket: ${secilen.urun_adi}.${kapsam}`;
}

/** Teklifin denetim satırında yazan durumu ve seçilen paketi. */
export const kararDegerleri = (t: TeklifKaydi) => ({
  durum: DURUM_ADLARI[t.durum],
  paket: t.secilen_paket ? t.kalemler[t.secilen_paket - 1]?.urun_adi : null,
});
export const kararFarklari = (
  eski: ReturnType<typeof kararDegerleri>,
  yeni: ReturnType<typeof kararDegerleri>,
) => [
  ...fark('Teklifin durumu', eski.durum, yeni.durum),
  ...fark('Seçilen paket', eski.paket, yeni.paket),
];

type Dogrulama =
  | {
      gecerli: true;
      sunum: Sema<'CrmTeklifSunumu'>;
      kapakYazisi: string | null;
      kosullar: string | null;
      paraBirimi: ParaBirimi;
      gecerlilik: string | null;
      kalemler: TeklifKalemiKaydi[];
    }
  | { gecerli: false; mesaj: string };

function nesne(deger: unknown): Record<string, unknown> {
  return typeof deger === 'object' && deger !== null ? (deger as Record<string, unknown>) : {};
}

/** Çok satırlı metni temizler. Boş satırlar atılır. Metin uzunsa ya da metin değilse hata cümlesi döner. */
function metinOku(
  deger: unknown,
  ad: string,
  sinir: number,
): { metin: string | null } | { mesaj: string } {
  if (deger !== undefined && deger !== null && typeof deger !== 'string') {
    return { mesaj: `${ad} metin olmalı.` };
  }
  const temiz = (deger ?? '')
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
    .join('\n');
  if (temiz.length > sinir) return { mesaj: `${ad} en çok ${sinir} karakter olabilir.` };
  return { metin: temiz || null };
}

/** Kapak yazısı belgede sabit yükseklikli bir alandadır. Bu sınır yazının taşmasını önler. */
const KAPAK_EN_COK_PARAGRAF = 5;

/** Teklif formunun değerlerini doğrular. Kalem listesi iç içe olduğu için ayrı doğrulanır. */
export function dogrula(alanlar: unknown): Dogrulama {
  const a = nesne(alanlar);
  const paraBirimi = a.para_birimi;
  if (paraBirimi !== 'TRY' && paraBirimi !== 'USD' && paraBirimi !== 'EUR') {
    return { gecerli: false, mesaj: 'Para birimini seçin.' };
  }
  const gecerlilik = a.gecerlilik_tarihi;
  const gecerlilikVar = gecerlilik !== undefined && gecerlilik !== null && gecerlilik !== '';
  if (gecerlilikVar && (typeof gecerlilik !== 'string' || !TARIH.test(gecerlilik))) {
    return { gecerli: false, mesaj: 'Geçerlilik gününü düzeltin.' };
  }
  const sunum = a.sunum ?? 'toplam';
  if (sunum !== 'toplam' && sunum !== 'secenek') {
    return { gecerli: false, mesaj: 'Teklifin nasıl sunulacağını listeden seçin.' };
  }
  const kapak = metinOku(a.kapak_yazisi, 'Kapak yazısı', 600);
  if ('mesaj' in kapak) return { gecerli: false, mesaj: kapak.mesaj };
  if ((kapak.metin ?? '').split('\n').length > KAPAK_EN_COK_PARAGRAF) {
    return {
      gecerli: false,
      mesaj: `Kapak yazısı en çok ${KAPAK_EN_COK_PARAGRAF} paragraf olabilir.`,
    };
  }
  const kosullar = metinOku(a.kosullar, 'Koşullar', 1000);
  if ('mesaj' in kosullar) return { gecerli: false, mesaj: kosullar.mesaj };
  if (!Array.isArray(a.kalemler) || a.kalemler.length === 0) {
    return { gecerli: false, mesaj: 'En az bir kalem ekleyin.' };
  }
  const kalemler: TeklifKalemiKaydi[] = [];
  for (const ham of a.kalemler as unknown[]) {
    const k = nesne(ham);
    // Kapalı ürün yeni teklifte seçilemez. Başka projenin ürünü katalogda yoktur ve seçilemez.
    const urun = crmDeposu().urunler.find((u) => u.kod === k.urun_kodu && u.etkin);
    if (!urun) return { gecerli: false, mesaj: 'Her kalemde ürünü listeden seçin.' };
    if (typeof k.miktar !== 'number' || !Number.isInteger(k.miktar) || k.miktar < 1) {
      return { gecerli: false, mesaj: 'Miktar en az 1 olmalı.' };
    }
    const iskonto = k.iskonto_yuzdesi ?? 0;
    if (typeof iskonto !== 'number' || !Number.isFinite(iskonto) || iskonto < 0 || iskonto > 100) {
      return { gecerli: false, mesaj: 'İskonto yüzdesi 0 ile 100 arasında olmalı.' };
    }
    const kapsam = metinOku(k.kapsam, 'Kapsam', 80);
    if ('mesaj' in kapsam) return { gecerli: false, mesaj: kapsam.mesaj };
    kalemler.push(
      kalemiSabitle(
        {
          urun_kodu: urun.kod,
          miktar: k.miktar,
          iskonto_orani: iskonto / 100,
          kapsam: kapsam.metin,
        },
        urun,
      ),
    );
  }
  return {
    gecerli: true,
    sunum,
    kapakYazisi: kapak.metin,
    kosullar: kosullar.metin,
    paraBirimi,
    gecerlilik: gecerlilikVar && typeof gecerlilik === 'string' ? gecerlilik : null,
    kalemler,
  };
}

/** Doğrulanan formun teklife yazılan alanları. Yeni teklif ve düzenleme aynı alanları yazar. */
export const teklifAlanlari = (s: Extract<Dogrulama, { gecerli: true }>) => ({
  sunum: s.sunum,
  para_birimi: s.paraBirimi,
  gecerlilik_tarihi: s.gecerlilik,
  kapak_yazisi: s.kapakYazisi,
  kosullar: s.kosullar,
  kalemler: s.kalemler,
});

/** Açık sayfanın ön yüzdeki yolu. Adreste yalnız belirteç vardır. */
export const baglantiYolu = (belirtec: string) => `/teklif/${belirtec}`;

/** Örnek sunucunun açık site adresi. Gerçek sunucu bu adresi kendi ayarından okur. */
export function siteAdresi(): string {
  const kok = typeof location === 'undefined' ? 'http://localhost' : location.origin;
  return `${kok}${import.meta.env.BASE_URL.replace(/\/$/, '')}`;
}

/** Bağlantının hangi güne kadar çalıştığını söyleyen cümle. */
export function baglantiCumlesi(bitis: string): string {
  return `Bu bağlantı ${haftaGunluTarih(bitis)} gününe kadar çalışır. O gün de çalışır.`;
}

/** Teklifin geçerli bağlantısı. İptal edilen ve süresi dolan bağlantı geçerli değildir. */
export function gecerliBaglanti(teklifKodu: string): TeklifBaglantisiKaydi | undefined {
  return crmDeposu().teklifBaglantilari.find(
    (k) => k.teklif_kodu === teklifKodu && !k.iptal && k.bitis_tarihi >= meta.bugun,
  );
}

export function baglantiSatiri(k: TeklifBaglantisiKaydi): Sema<'CrmTeklifBaglantisi'> {
  const yol = baglantiYolu(k.belirtec);
  return {
    belirtec: k.belirtec,
    adres: `${siteAdresi()}${yol}`,
    yol,
    bitis_tarihi: k.bitis_tarihi,
    cumle: baglantiCumlesi(k.bitis_tarihi),
    acilma_cumlesi: k.ilk_acilma
      ? `Müşteri sayfayı ilk kez ${haftaGunluTarih(k.ilk_acilma)} günü açtı.`
      : null,
  };
}

export function gorunenFirsat(b: Baglam, kod: unknown): FirsatKaydi | null {
  const firsat = crmDeposu().firsatlar.find((f) => f.kod === kod);
  return firsat && gorebilir(b, firsat.sahip_kodu) ? firsat : null;
}

/** Düzenleme ve kopyalama formunun ilk değerleri. Kapanan ürün ve geçmiş gün boş gelir. */
function formDegerleri(t: TeklifKaydi): Record<string, unknown> {
  const acik = new Set(
    crmDeposu()
      .urunler.filter((u) => u.etkin)
      .map((u) => u.kod),
  );
  return {
    sunum: t.sunum ?? 'toplam',
    ...(t.kapak_yazisi ? { kapak_yazisi: t.kapak_yazisi } : {}),
    ...(t.kosullar ? { kosullar: t.kosullar } : {}),
    para_birimi: t.para_birimi,
    gecerlilik_tarihi:
      t.gecerlilik_tarihi !== null && t.gecerlilik_tarihi >= meta.bugun
        ? t.gecerlilik_tarihi
        : null,
    kalemler: t.kalemler.map((k) => ({
      ...(acik.has(k.urun_kodu) ? { urun_kodu: k.urun_kodu } : {}),
      ...(k.kapsam ? { kapsam: k.kapsam } : {}),
      miktar: k.miktar,
      iskonto_yuzdesi: onBinde(k.iskonto_orani) / 100,
    })),
  };
}

/** Müşterinin seçtiği paketin hesabı. Tek toplamlı teklifte ve seçim yokken boştur. */
export const secilenPaket = (t: TeklifKaydi) =>
  teklifHesabi(t).kalemler.find((k) => k.sira !== undefined && k.sira === t.secilen_paket);

/**
 * Kabul edilen teklifin fırsata önerdiği tutar. Tutar KDV hariç liradır.
 * Seçenekli teklifte yalnız seçilen paketin tutarı önerilir. Seçim yoksa öneri de yoktur.
 */
export function firsatOnerisi(
  t: TeklifKaydi,
  firsat: FirsatKaydi,
): Sema<'CrmTeklif'>['firsat_onerisi'] {
  if (t.durum !== 'kabul' || !acikMi(firsat)) return null;
  const hesap = teklifHesabi(t);
  const haric =
    hesap.sunum === 'secenek'
      ? secilenPaket(t)?.haric_tutar
      : (hesap.ara_toplam ?? 0) - (hesap.iskonto_tutari ?? 0);
  if (haric === undefined) return null;
  return {
    firsat_surumu: firsat.surum,
    firsat_tutari: firsat.tutar,
    yeni_tutar: Math.round(haric * crmDeposu().kurlar[t.para_birimi] * 100) / 100,
    doviz:
      t.para_birimi === 'TRY'
        ? null
        : {
            para_birimi: t.para_birimi,
            tutar: Math.round(haric * 100) / 100,
            kur: crmDeposu().kurlar[t.para_birimi],
          },
  };
}

export function teklifSatiri(b: Baglam, t: TeklifKaydi, firsat: FirsatKaydi): Sema<'CrmTeklif'> {
  const baglanti = gecerliBaglanti(t.kod);
  const { eposta } = crmDeposu();
  const gonderim = eposta.gonderimler.findLast((g) => g.teklif === t.kod);
  return {
    kod: t.kod,
    firsat_kodu: t.firsat_kodu,
    firsat_adi: firsat.ad,
    kurum_adi: gorunenAd(b, kurumBul(firsat.kurum_kodu)) ?? '',
    durum: t.durum,
    durum_adi: DURUM_ADLARI[t.durum],
    sonraki_durumlar: [...GECISLER[t.durum]],
    olusturma_tarihi: t.olusturma_tarihi,
    gecerlilik_tarihi: t.gecerlilik_tarihi,
    ...teklifHesabi(t),
    secilen_paket: t.secilen_paket ?? null,
    kapak_yazisi: t.kapak_yazisi ?? null,
    kosullar: t.kosullar ?? null,
    baglanti: baglanti ? baglantiSatiri(baglanti) : null,
    firsat_acik: acikMi(firsat),
    kaynak_teklif: gorunenTeklifKodu(b, t.kaynak_teklif),
    form_degerleri: formDegerleri(t),
    firsat_onerisi: firsatOnerisi(t, firsat),
    eposta_gonderimi: gonderim ? gonderimYaniti(gonderim, eposta) : null,
    ...kararBilgisi(b, t, firsat),
    surum: t.surum,
  };
}

const BASLANGIC_SINIRI = 20;

/** Teklifi kullanıcı görebiliyorsa kodu. Göremiyorsa numarası da verilmez. */
function gorunenTeklifKodu(b: Baglam, kod: unknown): string | null {
  const teklif = crmDeposu().teklifler.find((x) => x.kod === kod);
  return teklif && gorunenFirsat(b, teklif.firsat_kodu) ? teklif.kod : null;
}

async function govdeOku(request: Request): Promise<Record<string, unknown> | null> {
  const govde: unknown = await request.json().catch(() => null);
  return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
}

export const crmTeklifIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/teklifler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const firsatKodu = new URL(request.url).searchParams.get('firsat');
    const teklifler = crmDeposu()
      .teklifler.filter((t) => firsatKodu === null || t.firsat_kodu === firsatKodu)
      .flatMap((t) => {
        const firsat = gorunenFirsat(b, t.firsat_kodu);
        return firsat ? [teklifSatiri(b, t, firsat)] : [];
      })
      .sort(
        (x, y) =>
          y.olusturma_tarihi.localeCompare(x.olusturma_tarihi) || y.kod.localeCompare(x.kod),
      );
    return yanit({ teklifler } satisfies Sema<'CrmTeklifListesi'>);
  }),

  // Yeni teklife başlangıç olabilecek teklifler. Hafif uçtur: bağlantı ve geçmiş taşımaz.
  http.get(`${API}/crm/teklif-baslangiclari`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const aranan = aramaOku(new URL(request.url).searchParams);
    const bulunan = crmDeposu()
      .teklifler.flatMap((t) => {
        const firsat = gorunenFirsat(b, t.firsat_kodu);
        if (!firsat) return [];
        const kurum = gorunenAd(b, kurumBul(firsat.kurum_kodu)) ?? '';
        if (!aramayaUyar(aranan, `${kurum} ${firsat.ad}`) && !kodUyar(aranan, t.kod)) return [];
        const hesap = teklifHesabi(t);
        return [
          {
            kod: t.kod,
            kurum_adi: kurum,
            olusturma_tarihi: t.olusturma_tarihi,
            sunum: hesap.sunum,
            para_birimi: hesap.para_birimi,
            genel_toplam: hesap.genel_toplam,
            paket_sayisi: hesap.sunum === 'secenek' ? hesap.kalemler.length : 0,
            form_degerleri: formDegerleri(t),
          },
        ];
      })
      .sort(
        (x, y) =>
          y.olusturma_tarihi.localeCompare(x.olusturma_tarihi) || y.kod.localeCompare(x.kod),
      );
    return yanit({
      teklifler: bulunan.slice(0, BASLANGIC_SINIRI),
      devami_var: bulunan.length > BASLANGIC_SINIRI,
    } satisfies Sema<'CrmTeklifBaslangiclari'>);
  }),

  http.post(`${API}/crm/teklifler/onizle`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const firsat = gorunenFirsat(b, govde?.firsat_kodu);
    if (!firsat) return HATALAR.kayitYok();
    if (!acikMi(firsat)) return FIRSAT_KAPALI();
    const sonuc = dogrula(govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    return yanit(hesapla(sonuc.kalemler, sonuc.paraBirimi, sonuc.sunum));
  }),

  http.post(`${API}/crm/teklifler`, async ({ request }) => {
    const b = firsatYazanBaglami();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const firsat = gorunenFirsat(b, govde?.firsat_kodu);
    if (!firsat) return HATALAR.kayitYok();
    if (!acikMi(firsat)) return FIRSAT_KAPALI();
    const depo = crmDeposu();
    const kaynak = govde?.kaynak_teklif ?? null;
    // Kaynak başka bir müşterinin teklifi olabilir. Kullanıcı yalnız görebildiği teklifi kullanır.
    if (kaynak !== null && !gorunenTeklifKodu(b, kaynak)) return HATALAR.kayitYok();
    const kaynakKodu = kaynak === null ? null : String(kaynak);
    const sonuc = dogrula(govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const yeni: TeklifKaydi = {
      kod: sonrakiKod(
        'TKL',
        depo.teklifler.map((t) => t.kod),
      ),
      firsat_kodu: firsat.kod,
      durum: 'taslak',
      olusturma_tarihi: meta.bugun,
      ...teklifAlanlari(sonuc),
      kaynak_teklif: kaynakKodu,
      surum: '1',
    };
    depo.teklifler.push(yeni);
    hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, { tur: 'teklif' });
    denetimYaz(
      b,
      'kayit-ekleme',
      kaynakKodu
        ? `${yeni.kod} numaralı teklifi ${kaynakKodu} numaralı tekliften hazırladı.`
        : `${yeni.kod} numaralı teklifi hazırladı.`,
      { kod: yeni.kod, ad: `${yeni.kod} numaralı teklif` },
    );
    return yanit(teklifSatiri(b, yeni, firsat), 201);
  }),

  http.get(`${API}/crm/teklifler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    return yanit(teklifSatiri(b, teklif, firsat));
  }),

  http.patch(`${API}/crm/teklifler/:kod`, async ({ params, request }) => {
    const b = izinliBaglam('teklif_durumu_degistirebilir', FIRSATI_OKUR);
    if (b instanceof HttpResponse) return b;
    const teklif = crmDeposu().teklifler.find((t) => t.kod === String(params.kod));
    const firsat = teklif ? gorunenFirsat(b, teklif.firsat_kodu) : null;
    if (!teklif || !firsat) return HATALAR.kayitYok();
    const govde = await govdeOku(request);
    const durum = govde?.durum;
    if (typeof durum !== 'string' || !Object.hasOwn(DURUM_ADLARI, durum)) {
      return hata(400, 'durum-gecersiz', 'Durum listedeki durumlardan biri olmalı.');
    }
    const yeniDurum = durum as TeklifKaydi['durum'];
    if (govde?.surum !== teklif.surum) return SURUM_ESKI();
    if (yeniDurum !== teklif.durum) {
      if (!GECISLER[teklif.durum].includes(yeniDurum)) {
        return hata(409, 'gecis-yok', 'Teklif bu duruma geçemez.');
      }
      const fiyatHatasi = yeniDurum === 'gonderildi' ? fiyatlariDogrula(teklif) : null;
      if (fiyatHatasi) return fiyatHatasi;
      const suren = teklif.durum === 'taslak' ? gonderimSuruyor(teklif.kod) : null;
      if (suren) return suren;
      const paket = yeniDurum === 'kabul' ? paketiDogrula(teklif, govde.paket) : null;
      if (paket instanceof Response) return paket;
      if (yeniDurum === 'kabul') kabuluSabitle(b, teklif, firsat);
      const eski = kararDegerleri(teklif);
      teklif.durum = yeniDurum;
      teklif.secilen_paket = paket;
      teklif.surum = sonrakiSurum(teklif.surum);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `${teklif.kod} numaralı teklifin durumunu “${DURUM_ADLARI[yeniDurum]}” yaptı.${secimCumlesi(teklif)}`,
        { kod: teklif.kod, ad: `${teklif.kod} numaralı teklif` },
        kararFarklari(eski, kararDegerleri(teklif)),
      );
      if (yeniDurum === 'kabul' || yeniDurum === 'red') {
        hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, {
          tur: 'teklif',
          karar: { teklif: teklif.kod, durum: DURUM_ADLARI[yeniDurum] },
        });
        bildirimEkle(b, firsat.sahip_kodu, {
          tur: 'teklif',
          cumle: `${teklif.kod} numaralı teklif ${yeniDurum === 'kabul' ? 'kabul edildi' : 'reddedildi'}.${secimCumlesi(teklif)}`,
          kayit_turu: 'teklif',
          kayit_kodu: teklif.kod,
        });
      }
    }
    return yanit(teklifSatiri(b, teklif, firsat));
  }),
];
