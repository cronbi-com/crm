/**
 * Yetkiler ucunun örnek API işleyicisi.
 *
 * Her rol bir ekranda yalnız izin verilen bölüm, blok ve alanları görür.
 * Anahtar üç katmanlıdır: `bugun.<bolum>`, `bugun.<bolum>.<blok>` ve
 * `bugun.<bolum>.<blok>.<alan>`. Alt anahtar yalnız üst anahtar da verildiyse geçerlidir.
 *
 * Tablo `docs/kararlar/0009-yetki-gorunurlugu.md` kararındaki tabloyla aynıdır.
 * Özet işleyicisi de bu tabloyu okur. Böylece sunucu izin verilmeyen veriyi göndermez.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Rol, Sema } from './tipler';
import { API, baglamAl, hata, yanit } from './yardimci';

type Ekran = Sema<'YetkiEkrani'>;

const CEVAP = ['bugun.cevap'] as const;
const KENDI_CEVABI = [...CEVAP, 'bugun.cevap.kendi'] as const;
const SIRKET_CEVABI = [...CEVAP, 'bugun.cevap.sirket'] as const;
const RAKAMLAR = ['bugun.rakamlar'] as const;
const KENDI_RAKAMLARI = [...RAKAMLAR, 'bugun.rakamlar.kendi'] as const;
const SIRKET_RAKAMLARI = [...RAKAMLAR, 'bugun.rakamlar.sirket'] as const;
const SEVIYE = ['bugun.seviye', 'bugun.seviye.durum'] as const;
const YAPILACAKLAR = ['bugun.yapilacaklar', 'bugun.yapilacaklar.liste'] as const;
const KARARLAR = ['bugun.kararlar', 'bugun.kararlar.liste', 'bugun.kararlar.liste.eylem'] as const;
const KAPANIS = ['bugun.kapanis', 'bugun.kapanis.durum'] as const;
const HAREKETLER = ['bugun.hareketler', 'bugun.hareketler.liste'] as const;
const OLAYLAR = ['bugun.olaylar', 'bugun.olaylar.liste'] as const;
const AG = ['bugun.ag', 'bugun.ag.kendi'] as const;
const YONETIM_BAGLANTILARI = ['bugun.baglantilar', 'bugun.baglantilar.yonetim'] as const;

/** Ortağın ve ağ liderinin ortak izinleri: kendi rakamları, seviye, işler ve olaylar. */
const ORTAK_IZINLERI = [
  ...KENDI_CEVABI,
  ...KENDI_RAKAMLARI,
  ...SEVIYE,
  ...YAPILACAKLAR,
  ...HAREKETLER,
  ...OLAYLAR,
] as const;

/** Muhasebe: para blokları ve ay kapanışı. Karar listesi ve karar düğmesi yoktur. */
const MUHASEBE_IZINLERI = [
  ...SIRKET_CEVABI,
  'bugun.cevap.sirket.odenecek',
  'bugun.cevap.sirket.katki-payi',
  'bugun.cevap.sirket.kapanis',
  ...SIRKET_RAKAMLARI,
  'bugun.rakamlar.sirket.tahsilat',
  'bugun.rakamlar.sirket.ortak-odemesi',
  'bugun.rakamlar.sirket.katki-payi',
  'bugun.rakamlar.odeme-dagilimi',
  'bugun.rakamlar.odeme-gunleri',
  ...KAPANIS,
  ...YONETIM_BAGLANTILARI,
  'bugun.baglantilar.yonetim.odemeler',
  'bugun.baglantilar.yonetim.vergi',
] as const;

/** Operasyon: kararlar, ay kapanışı, işler ve olaylar. Tutar ve katkı payı yoktur. */
const OPERASYON_IZINLERI = [
  ...SIRKET_CEVABI,
  'bugun.cevap.sirket.kararlar',
  'bugun.cevap.sirket.kapanis',
  ...SIRKET_RAKAMLARI,
  'bugun.rakamlar.sirket.kararlar',
  ...YAPILACAKLAR,
  ...KARARLAR,
  ...KAPANIS,
  ...OLAYLAR,
  ...YONETIM_BAGLANTILARI,
  'bugun.baglantilar.yonetim.ortaklar',
] as const;

/** Sahip her anahtarı görür. Verisi gelmeyen blok yine çizilmez. */
const SAHIP_IZINLERI = [
  ...new Set<string>([
    ...ORTAK_IZINLERI,
    ...MUHASEBE_IZINLERI,
    ...OPERASYON_IZINLERI,
    'bugun.cevap.sirket.kararlar',
    'bugun.rakamlar.sirket.kararlar',
    ...AG,
    'bugun.baglantilar.yonetim.ortaklar',
  ]),
];

export const BUGUN_IZINLERI: Readonly<Record<Rol, readonly string[]>> = {
  sahip: SAHIP_IZINLERI,
  muhasebe: MUHASEBE_IZINLERI,
  operasyon: OPERASYON_IZINLERI,
  // Bu anahtarlar hakediş özetinin bloklarıdır. Müşteri desteği hiçbirini görmez.
  destek: [],
  'ag-lideri': [...ORTAK_IZINLERI, ...AG],
  ortak: ORTAK_IZINLERI,
};

/** Rolün bu ekrandaki izinleri. Şimdilik yalnız "Bugün" ekranı vardır. */
export function ekranIzinleri(_ekran: Ekran, rol: Rol): readonly string[] {
  return BUGUN_IZINLERI[rol];
}

/**
 * Anahtar ve bütün üst anahtarları verildiyse doğrudur.
 * Örneğin `bugun.rakamlar.sirket.tahsilat` için `bugun.rakamlar` ve `bugun.rakamlar.sirket` gerekir.
 */
export function izinVar(rol: Rol, anahtar: string): boolean {
  const izinler = BUGUN_IZINLERI[rol];
  const parcalar = anahtar.split('.');
  for (let i = 2; i <= parcalar.length; i += 1) {
    if (!izinler.includes(parcalar.slice(0, i).join('.'))) return false;
  }
  return true;
}

const EKRANLAR: readonly Ekran[] = ['bugun'];

function ekranMi(deger: string | null): deger is Ekran {
  return EKRANLAR.some((e) => e === deger);
}

export const yetkilerIsleyicileri: HttpHandler[] = [
  http.get(`${API}/yetkiler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const ekran = new URL(request.url).searchParams.get('ekran');
    if (!ekranMi(ekran)) {
      return hata(400, 'ekran-gecersiz', 'Ekranın kimliğini yazın. Örneğin "bugun" yazın.');
    }
    const govde: Sema<'EkranYetkileri'> = { ekran, izinler: [...ekranIzinleri(ekran, b.rol)] };
    return yanit(govde);
  }),
];
