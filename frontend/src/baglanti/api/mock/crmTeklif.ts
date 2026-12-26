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
import { gonderimSuruyor } from './crmEpostaGonderimleri';
import { gonderimYaniti } from './crmEpostaSonucu';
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

/** Kalemlerin ve teklifin tutarlarını hesaplar. Her tutar kuruşa yuvarlanır. */
export function hesapla(
  kalemler: readonly TeklifKalemiKaydi[],
  paraBirimi: ParaBirimi,
): Sema<'CrmTeklifOnizleme'> {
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
    lira(kuruslar.reduce((toplam, satir) => toplam + satir[alan], 0));
  return {
    para_birimi: paraBirimi,
    kalemler: kuruslar.map((s): Sema<'CrmTeklifKalemi'> => ({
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
    })),
    ara_toplam: topla('ara'),
    iskonto_tutari: topla('iskonto'),
    kdv_tutari: topla('kdv'),
    genel_toplam: topla('toplam'),
  };
}

type Dogrulama =
  | {
      gecerli: true;
      paraBirimi: ParaBirimi;
      gecerlilik: string | null;
      kalemler: TeklifKalemiKaydi[];
    }
  | { gecerli: false; mesaj: string };

function nesne(deger: unknown): Record<string, unknown> {
  return typeof deger === 'object' && deger !== null ? (deger as Record<string, unknown>) : {};
}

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
    kalemler.push(
      kalemiSabitle({ urun_kodu: urun.kod, miktar: k.miktar, iskonto_orani: iskonto / 100 }, urun),
    );
  }
  return {
    gecerli: true,
    paraBirimi,
    gecerlilik: gecerlilikVar && typeof gecerlilik === 'string' ? gecerlilik : null,
    kalemler,
  };
}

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
    para_birimi: t.para_birimi,
    gecerlilik_tarihi:
      t.gecerlilik_tarihi !== null && t.gecerlilik_tarihi >= meta.bugun
        ? t.gecerlilik_tarihi
        : null,
    kalemler: t.kalemler.map((k) => ({
      ...(acik.has(k.urun_kodu) ? { urun_kodu: k.urun_kodu } : {}),
      miktar: k.miktar,
      iskonto_yuzdesi: onBinde(k.iskonto_orani) / 100,
    })),
  };
}

/** Kabul edilen teklifin fırsata önerdiği tutar. Tutar KDV hariç liradır. */
export function firsatOnerisi(
  t: TeklifKaydi,
  firsat: FirsatKaydi,
): Sema<'CrmTeklif'>['firsat_onerisi'] {
  if (t.durum !== 'kabul' || !acikMi(firsat)) return null;
  const hesap = hesapla(t.kalemler, t.para_birimi);
  const haric = hesap.ara_toplam - hesap.iskonto_tutari;
  return {
    firsat_surumu: firsat.surum,
    firsat_tutari: firsat.tutar,
    yeni_tutar: Math.round(haric * crmDeposu().kurlar[t.para_birimi] * 100) / 100,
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
    ...hesapla(t.kalemler, t.para_birimi),
    baglanti: baglanti ? baglantiSatiri(baglanti) : null,
    firsat_acik: acikMi(firsat),
    kaynak_teklif: t.kaynak_teklif ?? null,
    form_degerleri: formDegerleri(t),
    firsat_onerisi: firsatOnerisi(t, firsat),
    eposta_gonderimi: gonderim ? gonderimYaniti(gonderim, eposta) : null,
    ...kararBilgisi(b, t, firsat),
    surum: t.surum,
  };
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

  http.post(`${API}/crm/teklifler/onizle`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = await govdeOku(request);
    const firsat = gorunenFirsat(b, govde?.firsat_kodu);
    if (!firsat) return HATALAR.kayitYok();
    if (!acikMi(firsat)) return FIRSAT_KAPALI();
    const sonuc = dogrula(govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    return yanit(hesapla(sonuc.kalemler, sonuc.paraBirimi));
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
    // Kaynak teklif aynı fırsatın teklifi olmalıdır. Fırsatı görebilen kullanıcı teklifi de görür.
    if (
      kaynak !== null &&
      !depo.teklifler.some((x) => x.kod === kaynak && x.firsat_kodu === firsat.kod)
    ) {
      return HATALAR.kayitYok();
    }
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
      para_birimi: sonuc.paraBirimi,
      olusturma_tarihi: meta.bugun,
      gecerlilik_tarihi: sonuc.gecerlilik,
      kalemler: sonuc.kalemler,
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
      const suren = teklif.durum === 'taslak' ? gonderimSuruyor(teklif.kod) : null;
      if (suren) return suren;
      teklif.durum = yeniDurum;
      teklif.surum = sonrakiSurum(teklif.surum);
      denetimYaz(
        b,
        'kayit-degisikligi',
        `${teklif.kod} numaralı teklifin durumunu “${DURUM_ADLARI[yeniDurum]}” yaptı.`,
        { kod: teklif.kod, ad: `${teklif.kod} numaralı teklif` },
      );
      if (yeniDurum === 'kabul' || yeniDurum === 'red') {
        hareketEkle(b, 'firsat', firsat.kod, firsat.sahip_kodu, {
          tur: 'teklif',
          karar: { teklif: teklif.kod, durum: DURUM_ADLARI[yeniDurum] },
        });
        bildirimEkle(b, firsat.sahip_kodu, {
          tur: 'teklif',
          cumle: `${teklif.kod} numaralı teklif ${yeniDurum === 'kabul' ? 'kabul edildi' : 'reddedildi'}.`,
          kayit_turu: 'teklif',
          kayit_kodu: teklif.kod,
        });
      }
    }
    return yanit(teklifSatiri(b, teklif, firsat));
  }),
];
