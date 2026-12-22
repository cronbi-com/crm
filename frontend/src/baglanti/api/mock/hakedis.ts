import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayinSonGunu, odemeTarihi, tutarMetni } from './bicim';
import type { HakedisKaydi, Proje, Sema } from './tipler';
import {
  aylikOzetler,
  hakedisHaritasi,
  hakedisSatiri,
  kadrolu,
  meta,
  musteriHaritasi,
  oduller,
  ortakAyi,
  ortakAylari,
  ortakHaritasi,
  ortakSatirlari,
  projeAySatirlari,
  projesi,
  turler,
} from './veri';
import { ayKapanisiBul } from './yonetim';
import {
  API,
  aySorgusu,
  baglamAl,
  BU_AY,
  gorebilir,
  HATALAR,
  yanit,
  type Baglam,
} from './yardimci';

/**
 * Hakediş uçlarının örnek işleyicileri.
 *
 * Örnek API sunucu gibi davranır. Tutarları ve cümleleri burada üretir.
 * Ekranlar tutar hesaplamaz.
 */

// ---------------------------------------------------------------------------
// Geliştirme için ortak seçimi
// ---------------------------------------------------------------------------

/**
 * Ortak rolünde hangi ortağın görüneceğini `oturumOrtakSecimi.ts` seçer.
 * Seçim oturuma yazılır. Bu yüzden işleyici ortağı yalnız oturumdan okur.
 * Anahtar testler için buradan da verilir.
 */
export { ORNEK_ORTAK_ANAHTARI } from './oturumOrtakSecimi';

/** Ortak ya da ağ lideri için verisi gösterilecek ortağın kodu. Personelde `null` döner. */
export function etkinOrtakKodu(b: Baglam): string | null {
  if (b.personel) return null;
  return b.ortakKodu;
}

export function odemeBicimi(ortakKodu: string): Sema<'OdemeBicimi'> {
  const tur = ortakHaritasi.get(ortakKodu)?.tur;
  return turler.find((t) => t.kod === tur)?.odeme_bicimi ?? 'nakit';
}

// ---------------------------------------------------------------------------
// Tarih cümlesi
// ---------------------------------------------------------------------------

const AY_ADLARI = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];
const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** "2026-11-18" → "18 Kasım 2026 Çarşamba". */
function tarihCumlesi(gun: string): string {
  const [yil = 0, ay = 1, no = 1] = gun.split('-').map(Number);
  const d = new Date(Date.UTC(yil, ay - 1, no));
  return `${no} ${AY_ADLARI[ay - 1]} ${yil} ${GUN_ADLARI[d.getUTCDay()]}`;
}

// ---------------------------------------------------------------------------
// Ay durumu
// ---------------------------------------------------------------------------

/** Ödeme günü geçtiyse ay ödendi sayılır. Yoksa ay kapanışının durumu kullanılır. */
export function hakedisAyDurumu(proje: Proje, ay: string): Sema<'AyDurumu'> {
  if (odemeTarihi(ay) < meta.bugun) return 'odendi';
  const kapanis = ayKapanisiBul(proje, ay);
  if (!kapanis) return ay >= BU_AY ? 'acik' : 'odendi';
  switch (kapanis.durum) {
    case 'acik':
      return 'acik';
    case 'on_kapanis':
      return 'on_kapanis';
    case 'onayli':
    case 'odeme_talebi_acildi':
      return 'onayli';
  }
}

/** Bordro ayın son günü ödenir. */
function bordroAyDurumu(ay: string): Sema<'AyDurumu'> {
  return ayinSonGunu(ay) < meta.bugun ? 'odendi' : 'acik';
}

// ---------------------------------------------------------------------------
// Satırlar: normal satırlar ve örnek geri alma senaryosu
// ---------------------------------------------------------------------------

type HamKayit = Omit<HakedisKaydi, 'no' | 'satir_turu' | 'ilgili_satir'> & {
  satir_turu?: Sema<'SatirTuru'>;
  ilgili_id?: string;
};

function yuvarla(sayi: number): number {
  return Math.round(sayi * 100) / 100;
}

function tarihSirasi(a: HamKayit, b: HamKayit): number {
  return a.tarih === b.tarih ? a.id.localeCompare(b.id) : a.tarih.localeCompare(b.tarih);
}

/**
 * Örnek geri alma senaryosu.
 * Simülasyonda iade yoktur. Defterin ters kayıt kuralını göstermek için örnek API
 * her projede `cozum-05` ortağının bu ayki son satırını geri alır.
 * Tutar uydurulmaz. Ters kayıt eski satırın tutarının eksi işaretlisidir.
 */
function geriAlmaKaydi(ortakKodu: string): HamKayit | null {
  if (!ortakKodu.endsWith('-cozum-05')) return null;
  const aday = (ortakSatirlari.get(ortakKodu) ?? [])
    .filter((s) => s.ay === BU_AY && s.tarih < meta.bugun)
    .sort(tarihSirasi)
    .at(-1);
  if (!aday) return null;
  const musteri = musteriHaritasi.get(aday.musteri_kodu)?.ad ?? aday.musteri_kodu;
  const iadeKimligi = `${aday.odeme_kimligi}-IADE`;
  return {
    id: `${aday.id}-GA`,
    ortak_kodu: aday.ortak_kodu,
    ay: BU_AY,
    tarih: meta.bugun,
    musteri_kodu: aday.musteri_kodu,
    odeme_kimligi: iadeKimligi,
    katki: aday.katki,
    donem: aday.donem,
    kota_seviyesi: aday.kota_seviyesi,
    kisi_aylik_ciro: aday.kisi_aylik_ciro,
    odeme_tutari: -aday.odeme_tutari,
    oran: aday.oran,
    hakedis: -aday.hakedis,
    satir_turu: 'geri_alma',
    ilgili_id: aday.id,
    iz: [
      {
        blok: 'olay',
        girdi: { odeme_kimligi: iadeKimligi, tarih: meta.bugun },
        sonuc: { tutar: -aday.odeme_tutari },
        aciklama: `${musteri} ${tarihCumlesi(meta.bugun)} günü ${tutarMetni(aday.odeme_tutari)} ödemesini geri aldı.`,
      },
      {
        blok: 'geri-alma',
        girdi: { ilgili_satir: aday.id, hakedis: aday.hakedis },
        sonuc: { hakedis: -aday.hakedis },
        aciklama: `Bu ödemeden ${tutarMetni(aday.hakedis)} hakediş kazandınız. Müşteri ödemeyi geri aldı. Bu yüzden hakedişi de geri aldık.`,
      },
      {
        blok: 'sonuc',
        girdi: { hakedis: aday.hakedis },
        sonuc: { hakedis: -aday.hakedis },
        aciklama: `Hakedişinizden ${tutarMetni(aday.hakedis)} çıkarılır. Eski satır silinmez.`,
      },
    ],
  };
}

const geriAlmalar = new Map<string, HamKayit>();
for (const kod of ortakHaritasi.keys()) {
  const kayit = geriAlmaKaydi(kod);
  if (kayit) geriAlmalar.set(kayit.id, kayit);
}

/** Örnek geri alma satırı. Rapor ucu geri alma satırını bununla bulur. */
export function geriAlmaBul(id: string): HamKayit | undefined {
  return geriAlmalar.get(id);
}

function ekKayitlar(ortakKodu: string, ay: string): HamKayit[] {
  return [...geriAlmalar.values()].filter((k) => k.ortak_kodu === ortakKodu && k.ay === ay);
}

/** Ortağın bir aydaki bütün kayıtları, sıra numarasıyla. Numara ortak ve ay içinde verilir. */
function ortakAyKayitlari(ortakKodu: string, ay: string): Array<{ kayit: HamKayit; no: number }> {
  const hepsi: HamKayit[] = [
    ...(ortakSatirlari.get(ortakKodu) ?? []).filter((s) => s.ay === ay),
    ...ekKayitlar(ortakKodu, ay),
  ];
  return hepsi.sort(tarihSirasi).map((kayit, i) => ({ kayit, no: i + 1 }));
}

function satirNumarasi(kayit: HamKayit): number {
  return ortakAyKayitlari(kayit.ortak_kodu, kayit.ay).find((x) => x.kayit.id === kayit.id)?.no ?? 1;
}

function kayitBul(id: string): HamKayit | undefined {
  return hakedisHaritasi.get(id) ?? geriAlmalar.get(id);
}

/** Kaydı sözleşmedeki satıra çevirir. */
function satirKur(kayit: HamKayit, no: number): Sema<'HakedisSatiri'> {
  const { satir_turu, ilgili_id, ...temel } = kayit;
  const ilgili = ilgili_id ? kayitBul(ilgili_id) : undefined;
  return {
    ...hakedisSatiri({ ...temel, no, satir_turu: 'hakedis', ilgili_satir: null }),
    no,
    satir_turu: satir_turu ?? 'hakedis',
    ilgili_satir: ilgili ? { id: ilgili.id, ay: ilgili.ay, no: satirNumarasi(ilgili) } : null,
  };
}

function ortakAySatirlari(ortakKodu: string, ay: string): Sema<'HakedisSatiri'>[] {
  return ortakAyKayitlari(ortakKodu, ay).map(({ kayit, no }) => satirKur(kayit, no));
}

/** Bir projenin bir aydaki satırları. Her satır kendi ortağının numarasını taşır. */
function projeAySatirlariKur(proje: Proje, ay: string): Sema<'HakedisSatiri'>[] {
  const kodlar = new Set((projeAySatirlari.get(`${proje}|${ay}`) ?? []).map((s) => s.ortak_kodu));
  for (const k of geriAlmalar.values()) {
    if (k.ay === ay && projesi(k.ortak_kodu) === proje) kodlar.add(k.ortak_kodu);
  }
  return [...kodlar]
    .flatMap((kod) => ortakAySatirlari(kod, ay))
    .sort((a, b) =>
      a.tarih === b.tarih ? a.id.localeCompare(b.id) : a.tarih.localeCompare(b.tarih),
    );
}

/** Örnek geri almaların bir ortak ve aydaki toplamı. Normal satırların toplamı dosyadadır. */
export function ekToplam(ortakKodu: string, ay: string): number {
  return yuvarla(ekKayitlar(ortakKodu, ay).reduce((t, k) => t + k.hakedis, 0));
}

/** Örnek geri almaların bir proje ve aydaki toplamı. */
export function projeEkToplami(proje: Proje, ay: string): number {
  return yuvarla(
    [...geriAlmalar.values()]
      .filter((k) => k.ay === ay && projesi(k.ortak_kodu) === proje)
      .reduce((t, k) => t + k.hakedis, 0),
  );
}

/** Ortağın en yeni kayıtları. Bugün ekranı son üç hareketi buradan alır. */
export function sonHareketler(ortakKodu: string, adet: number): Sema<'HakedisHareketi'>[] {
  const hepsi: HamKayit[] = [
    ...(ortakSatirlari.get(ortakKodu) ?? []),
    ...[...geriAlmalar.values()].filter((k) => k.ortak_kodu === ortakKodu),
  ];
  return hepsi
    .sort(tarihSirasi)
    .reverse()
    .slice(0, adet)
    .map((k) => ({
      id: k.id,
      ay: k.ay,
      no: satirNumarasi(k),
      satir_turu: k.satir_turu ?? 'hakedis',
      tarih: k.tarih,
      musteri_adi: musteriHaritasi.get(k.musteri_kodu)?.ad ?? null,
      katki: k.katki,
      hakedis: k.hakedis,
    }));
}

// ---------------------------------------------------------------------------
// Ay özetleri
// ---------------------------------------------------------------------------

function personelAyi(b: Baglam, ay: string): Sema<'Ay'> {
  const kayit = aylikOzetler.projeler.find((p) => p.proje === b.proje && p.ay === ay);
  return {
    ay,
    toplam_hakedis: yuvarla((kayit?.ortaklara_odenecek ?? 0) + projeEkToplami(b.proje, ay)),
    satir_sayisi: projeAySatirlariKur(b.proje, ay).length,
    odeme_tarihi: odemeTarihi(ay),
    durum: hakedisAyDurumu(b.proje, ay),
    odeme_bicimi: 'nakit',
    tahsilat: null,
    kota_seviyesi: null,
    oran: null,
    maas: null,
    ucretsiz_ay: null,
  };
}

/** Bir ortağın bir ayı. Ödeme biçimine göre alanlar dolar. */
export function ortakAyiOzeti(ortakKodu: string, ay: string): Sema<'Ay'> {
  const bicim = odemeBicimi(ortakKodu);
  const proje = projesi(ortakKodu);
  if (bicim === 'bordro') {
    const k = kadrolu.find((x) => x.ortak_kodu === ortakKodu && x.ay === ay);
    return {
      ay,
      toplam_hakedis: k?.prim ?? 0,
      satir_sayisi: 0,
      odeme_tarihi: ayinSonGunu(ay),
      durum: bordroAyDurumu(ay),
      odeme_bicimi: bicim,
      tahsilat: null,
      kota_seviyesi: null,
      oran: null,
      maas: k?.maas ?? null,
      ucretsiz_ay: null,
    };
  }
  if (bicim === 'ucretsiz_kullanim') {
    const aydaki = oduller.filter((o) => o.ortak_kodu === ortakKodu && o.tarih.startsWith(ay));
    return {
      ay,
      toplam_hakedis: 0,
      satir_sayisi: 0,
      odeme_tarihi: odemeTarihi(ay),
      durum: hakedisAyDurumu(proje, ay),
      odeme_bicimi: bicim,
      tahsilat: null,
      kota_seviyesi: null,
      oran: null,
      maas: null,
      ucretsiz_ay: aydaki
        .filter((o) => o.durum === 'kazandi')
        .reduce((t, o) => t + o.tavsiye_eden_ucretsiz_ay, 0),
    };
  }
  const kayit = ortakAyi(ortakKodu, ay);
  return {
    ay,
    toplam_hakedis: yuvarla((kayit?.toplam_hakedis ?? 0) + ekToplam(ortakKodu, ay)),
    satir_sayisi: ortakAyKayitlari(ortakKodu, ay).length,
    odeme_tarihi: odemeTarihi(ay),
    durum: hakedisAyDurumu(proje, ay),
    odeme_bicimi: bicim,
    tahsilat: kayit?.tahsilat ?? null,
    kota_seviyesi: kayit?.kota_seviyesi ?? null,
    oran: kayit?.oran ?? null,
    maas: null,
    ucretsiz_ay: null,
  };
}

function ortakAyKodlari(ortakKodu: string): string[] {
  const bicim = odemeBicimi(ortakKodu);
  if (bicim === 'bordro') {
    return kadrolu.filter((k) => k.ortak_kodu === ortakKodu).map((k) => k.ay);
  }
  if (bicim === 'ucretsiz_kullanim') {
    const aylar = oduller.filter((o) => o.ortak_kodu === ortakKodu).map((o) => o.tarih.slice(0, 7));
    return [...new Set(aylar)];
  }
  return (ortakAylari.get(ortakKodu) ?? []).map((a) => a.ay);
}

export const hakedisIsleyicileri: HttpHandler[] = [
  http.get(`${API}/hakedis/aylar`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kod = etkinOrtakKodu(b);
    const aylar = kod
      ? ortakAyKodlari(kod).map((ay) => ortakAyiOzeti(kod, ay))
      : aylikOzetler.projeler.filter((p) => p.proje === b.proje).map((p) => personelAyi(b, p.ay));
    aylar.sort((x, y) => y.ay.localeCompare(x.ay));
    return yanit({ aylar } satisfies Sema<'AyListesi'>);
  }),

  http.get(`${API}/hakedis/prim`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const ay = new URL(request.url).searchParams.get('ay');
    const kod = etkinOrtakKodu(b);
    const satirlar = kadrolu.filter(
      (k) =>
        (kod ? k.ortak_kodu === kod : gorebilir(b, k.ortak_kodu)) && (ay === null || k.ay === ay),
    );
    return yanit({ satirlar } satisfies Sema<'KadroluListesi'>);
  }),

  http.get(`${API}/hakedis/oduller`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kod = etkinOrtakKodu(b);
    // Ortak ödülün nakit karşılığını görmez. Bu alanı yalnız yönetim ekibi alır.
    return yanit({
      oduller: oduller
        .filter((x) => (kod ? x.ortak_kodu === kod : gorebilir(b, x.ortak_kodu)))
        .map((x) => (kod ? { ...x, deger: null } : x)),
    } satisfies Sema<'OdulListesi'>);
  }),

  http.get(`${API}/hakedis/:id/aciklama`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kayit = kayitBul(String(params.id));
    const kod = etkinOrtakKodu(b);
    const izinli = kayit && (kod ? kayit.ortak_kodu === kod : gorebilir(b, kayit.ortak_kodu));
    // Başkasının satırı için 404 döner. Böylece kaydın varlığı da sızmaz.
    if (!kayit || !izinli) return HATALAR.kayitYok();
    const satir = satirKur(kayit, satirNumarasi(kayit));
    return yanit({
      satir,
      ozet_cumlesi: satir.iz.at(-1)?.aciklama ?? '',
      iz: satir.iz,
    } satisfies Sema<'HakedisAciklamasi'>);
  }),

  http.get(`${API}/hakedis`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const adres = new URL(request.url);
    const ay = aySorgusu(adres);
    if (!ay) return HATALAR.ayGecersiz();
    const kod = etkinOrtakKodu(b);
    let satirlar: Sema<'HakedisSatiri'>[];
    let ayOzeti: Sema<'Ay'>;
    let ortakBilgisi: Sema<'AyOrtagi'> | null = null;
    if (kod) {
      // Ortağın süzgeci yok sayılır. Ortak yalnız kendi satırlarını alır.
      satirlar = ortakAySatirlari(kod, ay);
      ayOzeti = ortakAyiOzeti(kod, ay);
      ortakBilgisi = { kod, ad: ortakHaritasi.get(kod)?.ad ?? kod };
    } else {
      const ortak = adres.searchParams.get('ortak');
      if (ortak && ortakHaritasi.has(ortak) && projesi(ortak) === b.proje) {
        satirlar = ortakAySatirlari(ortak, ay);
        ayOzeti = ortakAyiOzeti(ortak, ay);
        ortakBilgisi = { kod: ortak, ad: ortakHaritasi.get(ortak)?.ad ?? ortak };
      } else {
        satirlar = projeAySatirlariKur(b.proje, ay);
        ayOzeti = personelAyi(b, ay);
      }
    }
    return yanit({ ay: ayOzeti, ortak: ortakBilgisi, satirlar } satisfies Sema<'HakedisAyi'>);
  }),
];
