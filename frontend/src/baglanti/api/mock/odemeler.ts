import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { meta, odemeTalepleri, ortakHaritasi, vergiProfilleri } from './veri';
import { API, baglamAl, gorebilir, hata, yanit, type Baglam } from './yardimci';

type Dokum = NonNullable<Sema<'OdemeTalebi'>['dokum']>;
type BelgeDosyasi = NonNullable<Sema<'Belge'>['dosya']>;

/**
 * Örnek KDV oranı. Gerçek oranı sunucu vergi profilinden okur.
 * Gider pusulasında KDV yoktur.
 */
const KDV_ORANI = 0.2;

/**
 * Yüklenen belgeler bellekte tutulur. Anahtar ödeme talebinin numarasıdır.
 * Sayfa yenilenince silinir. Testler `yuklenenBelgeleriSifirla()` çağırır.
 */
export const yuklenenBelgeler = new Map<string, BelgeDosyasi>();

export function yuklenenBelgeleriSifirla(): void {
  yuklenenBelgeler.clear();
}

function kurus(sayi: number): number {
  return Math.round(sayi * 100) / 100;
}

/** Ortağın vergi profili. Profil yoksa şirket faturası sayılır. */
export function vergiProfiliBul(ortakKodu: string): Sema<'VergiProfili'> | undefined {
  const kod = ortakHaritasi.get(ortakKodu)?.vergi_profili_kodu;
  return vergiProfilleri.find((v) => v.kod === kod);
}

/**
 * Vergi dökümünü sunucu gibi hesaplar. Ön yüz bu hesabı yapmaz.
 * Şirket faturasında stopaj kesilmez. Diğer belgelerde oranı muhasebe belirler.
 * Oran belli değilse stopaj ve yatacak tutar boş döner.
 */
export function vergiDokumu(talep: Sema<'OdemeTalebi'>): Dokum | null {
  if (talep.odeme_bicimi !== 'nakit') return null;
  const profil = vergiProfiliBul(talep.ortak_kodu);
  const belge = profil?.belge_turu ?? 'fatura';
  const kdvOrani = belge === 'gider_pusulasi' ? null : KDV_ORANI;
  const kdv = kdvOrani === null ? null : kurus(talep.tutar * kdvOrani);
  const stopajOrani = belge === 'fatura' ? 0 : (profil?.stopaj_orani ?? null);
  const stopaj = stopajOrani === null ? null : kurus(talep.tutar * stopajOrani);
  const odenecek = stopaj === null ? null : kurus(talep.tutar + (kdv ?? 0) - stopaj);
  return {
    kdv_haric: talep.tutar,
    kdv_orani: kdvOrani,
    kdv,
    stopaj_orani: stopajOrani,
    stopaj,
    odenecek,
  };
}

/** Yüklenen belge talebin belge durumunu "geldi" yapar. */
function guncelTalep(talep: Sema<'OdemeTalebi'>): Sema<'OdemeTalebi'> {
  const yuklendi = yuklenenBelgeler.has(talep.no) && talep.belge_durumu === 'bekleniyor';
  return { ...talep, belge_durumu: yuklendi ? 'geldi' : talep.belge_durumu };
}

/** Görülebilen ödeme talepleri. Yeni ay öncedir. */
export function gorunenTalepler(b: Baglam): Sema<'OdemeTalebi'>[] {
  return odemeTalepleri
    .filter((t) => gorebilir(b, t.ortak_kodu))
    .map(guncelTalep)
    .sort((x, y) => (x.ay === y.ay ? x.no.localeCompare(y.no) : y.ay.localeCompare(x.ay)));
}

type OdemeOzeti = NonNullable<Sema<'OdemeTalebiListesi'>['ozet']>;

/**
 * Bu yılın ödeme özeti. Yıl örnek verinin bugününden gelir.
 * Toplamı sunucu hesaplar. Ön yüz bu toplamı yalnız gösterir.
 */
export function odemeOzeti(talepler: Sema<'OdemeTalebi'>[]): OdemeOzeti {
  const yil = Number(meta.bugun.slice(0, 4));
  const odenenler = talepler.filter(
    (t) => t.durum === 'odendi' && t.odeme_tarihi.startsWith(`${yil}-`),
  );
  const toplam = odenenler.reduce((t, o) => t + o.tutar, 0);
  return { yil, odenen_toplam: kurus(toplam), odenen_sayisi: odenenler.length };
}

/** Bir sayfadaki ödeme sayısı. Gerçek sunucu kendi sayfa boyunu seçer. */
export const ODEME_SAYFA_BOYU = 12;

type Talep = Sema<'OdemeTalebi'>;
type DurumOzeti = Sema<'OdemeDurumOzeti'>;
type OdemeListesi = 'bekleyen' | 'yapilan';

/** Bekleyen liste: ödeme günü yakın olan önce gelir. Sonra eski ay, sonra ad sırası. */
function bekleyenSirasi(a: Talep, b: Talep): number {
  if (a.odeme_tarihi !== b.odeme_tarihi) return a.odeme_tarihi.localeCompare(b.odeme_tarihi);
  if (a.ay !== b.ay) return a.ay.localeCompare(b.ay);
  return a.ortak_adi.localeCompare(b.ortak_adi, 'tr') || a.no.localeCompare(b.no);
}

/** Yapılan liste: yeni ödeme günü önce gelir. Sonra yeni ay, sonra ad sırası. */
function yapilanSirasi(a: Talep, b: Talep): number {
  if (a.odeme_tarihi !== b.odeme_tarihi) return b.odeme_tarihi.localeCompare(a.odeme_tarihi);
  if (a.ay !== b.ay) return b.ay.localeCompare(a.ay);
  return a.ortak_adi.localeCompare(b.ortak_adi, 'tr') || a.no.localeCompare(b.no);
}

function dokumlu(talep: Talep): Talep {
  return { ...talep, dokum: vergiDokumu(talep) };
}

function hakedisToplami(talepler: Talep[]): number {
  return kurus(talepler.reduce((t, o) => t + o.tutar, 0));
}

/**
 * Bekleyen ve yapılan ödemelerin özeti. Sunucu gibi hesaplar. Ön yüz yalnız gösterir.
 * Özet listeye ve sayfaya bağlı değildir.
 */
export function odemeDurumOzeti(b: Baglam, talepler: Talep[]): DurumOzeti {
  const bekleyenler = talepler.filter((t) => t.durum !== 'odendi').sort(bekleyenSirasi);
  const cokOrtakli = b.personel || new Set(talepler.map((t) => t.ortak_kodu)).size > 1;
  const ilk = bekleyenler[0];
  const belgeBekleyen = bekleyenler.find((t) => t.belge_durumu === 'bekleniyor');
  return {
    bekleyen_sayisi: bekleyenler.length,
    bekleyen_toplam: hakedisToplami(bekleyenler),
    siradaki_odeme_tarihi: ilk?.odeme_tarihi ?? null,
    siradaki: ilk ? dokumlu(ilk) : null,
    belge_bekleyen_ay: cokOrtakli ? null : (belgeBekleyen?.ay ?? null),
    yapilan_sayisi: talepler.length - bekleyenler.length,
    cok_ortakli: cokOrtakli,
  };
}

/**
 * Listenin sayaç cümlesi. Backend aynı kuralı uygular (`hakedis/odeme_listesi.py`).
 * Liste boşsa, tek ödeme varsa ve hepsi görünüyorsa cümle ayrı yazılır.
 */
export function sayacCumlesi(toplam: number, gorunen: number): string {
  const sayi = (n: number) => n.toLocaleString('tr-TR');
  if (toplam === 0) return 'Gösterilecek ödeme yok.';
  if (toplam === 1) return '1 ödeme görünüyor.';
  if (gorunen >= toplam) return `${sayi(toplam)} ödemenin hepsi görünüyor.`;
  return `${sayi(toplam)} ödemenin ${sayi(gorunen)} tanesi görünüyor.`;
}

/**
 * İstenen listenin bir sayfası. Gün başlıkları sayfadaki satırların günleridir.
 * Günün sayısı ve toplamı o günün listedeki bütün ödemelerini kapsar.
 */
function listeSayfasi(
  talepler: Talep[],
  liste: OdemeListesi,
  sayfa: number,
): Omit<Sema<'OdemeTalebiListesi'>, 'ozet' | 'durum_ozeti' | 'devreden_bakiye'> {
  const hepsi =
    liste === 'bekleyen'
      ? talepler.filter((t) => t.durum !== 'odendi').sort(bekleyenSirasi)
      : talepler.filter((t) => t.durum === 'odendi').sort(yapilanSirasi);
  const toplam = hepsi.length;
  const satirlar = hepsi.slice((sayfa - 1) * ODEME_SAYFA_BOYU, sayfa * ODEME_SAYFA_BOYU);
  const gorunen = Math.min(toplam, sayfa * ODEME_SAYFA_BOYU);
  const gunler = [...new Set(satirlar.map((t) => t.odeme_tarihi))].map((gun) => {
    const gununOdemeleri = hepsi.filter((t) => t.odeme_tarihi === gun);
    return {
      odeme_tarihi: gun,
      sayi: gununOdemeleri.length,
      toplam: hakedisToplami(gununOdemeleri),
    };
  });
  return {
    odeme_talepleri: satirlar.map(dokumlu),
    gunler,
    toplam,
    gorunen,
    sayfa,
    sayfa_sayisi: Math.max(1, Math.ceil(toplam / ODEME_SAYFA_BOYU)),
    cumle: sayacCumlesi(toplam, gorunen),
  };
}

function listeMi(deger: string): deger is OdemeListesi {
  return deger === 'bekleyen' || deger === 'yapilan';
}

export const odemelerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/odemeler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const liste = sorgu.get('durum');
    const sayfaMetni = sorgu.get('sayfa');
    if (liste !== null && !listeMi(liste)) {
      return hata(400, 'durum-gecersiz', 'Liste bekleyen ya da yapilan olmalı.');
    }
    const sayfa = sayfaMetni === null ? 1 : Number(sayfaMetni);
    if (!Number.isInteger(sayfa) || sayfa < 1) {
      return hata(400, 'sayfa-gecersiz', 'Sayfa 1 ya da daha büyük bir tam sayı olmalı.');
    }
    const talepler = gorunenTalepler(b);
    const ortak = {
      ozet: odemeOzeti(talepler),
      durum_ozeti: odemeDurumOzeti(b, talepler),
      // Örnek veride iade yüzünden devreden eksi bakiye yoktur.
      devreden_bakiye: 0,
    };
    if (liste === null) {
      return yanit({
        ...ortak,
        odeme_talepleri: talepler.map(dokumlu),
      } satisfies Sema<'OdemeTalebiListesi'>);
    }
    return yanit({
      ...ortak,
      ...listeSayfasi(talepler, liste, sayfa),
    } satisfies Sema<'OdemeTalebiListesi'>);
  }),
];
