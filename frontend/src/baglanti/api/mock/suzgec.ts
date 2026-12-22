/**
 * Süzgeç uçlarının örnek API işleyicisi.
 *
 * Kullanıcı düz bir cümle yazar. Örneğin "Geçen ay pasif olan çözüm ortakları" yazar.
 * Örnek sunucu cümleyi sabit kurallarla ekranın adres süzgecine çevirir. Model kullanılmaz.
 * Aynı cümle her zaman aynı süzgeci verir. Yanıt `uretim: ornek-kural` taşır.
 *
 * Kurallar kelime köklerine bakar. Örneğin "ayrıl" kökü "ayrılan" ve "ayrıldı" kelimelerini tutar.
 * Kurala uymayan anlamlı kelimeler "anlaşılmayan" listesine girer. Sunucu tahmin yürütmez.
 * Değerler örnek veriden gelir. Tür adları kural deposundaki türlerdir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Sema } from './tipler';
import { ayEkle, ayMetni } from './bicim';
import { govdeOku, nesneMi, turAdlari } from './kurallar';
import { projeOrtaklari } from './veri';
import {
  API,
  BU_AY,
  ONCEKI_AY,
  baglamAl,
  hata,
  personelBaglami,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';

export type SuzgecEkrani = Sema<'SuzgecEkrani'>;
type Parca = Sema<'SuzgecParcasi'>;

const EKRANLAR: readonly SuzgecEkrani[] = [
  'yonetim-ortaklar',
  'musteriler',
  'yonetim-odemeler',
  'yonetim-senaryolar',
];

export const CUMLE_EN_UZUN = 200;

/** Bir kural: kelime kökleri sırayla eşleşirse anahtar bu değeri alır. */
interface Kalip {
  kokler: readonly string[];
  anahtar: string;
  deger: string;
  /** Etiketteki değer yazısı. Örneğin "Pasif". */
  degerAdi: string;
  /** Açıklama cümlesindeki parça. Örneğin "durumu pasif olan". */
  ifade: string;
}

interface EkranKurali {
  /** Açıklama cümlesindeki liste adı. Örneğin "ortaklar". */
  isim: string;
  /** Anahtarların etiketteki adı. Örneğin `durum` için "Durum". */
  anahtarAdlari: Readonly<Record<string, string>>;
  /** Ad araması (`ara`) bu ekranda var mı? */
  araVar: boolean;
  /** Ekranın kendi listesini anlatan kelime kökleri. Bunlar anlaşılmayan sayılmaz. */
  isimKokleri: readonly string[];
  kaliplar: () => Kalip[];
}

/** Her ekranda anlamı olmayan bağlaç ve istek kelimeleri. Tam eşleşme ister. */
const DOLGU = new Set([
  'olan',
  'olanlar',
  'olanları',
  'olanların',
  've',
  'ile',
  'için',
  'bana',
  'tüm',
  'bütün',
  'hepsi',
  'hangi',
  'hangileri',
  'sadece',
  'yalnız',
  'yalnızca',
  'durumu',
  'durumdaki',
  'durumda',
  'türü',
  'türündeki',
  'türünde',
  'türdeki',
  'edilen',
  'edilmiş',
  'veren',
  'şu',
  'bu',
  'listesi',
  'ayı',
  'ayında',
  'ayındaki',
  'ayki',
]);

/** Ad aramasını anlatan kelimeler. Yalnız cümlede tırnaklı bir ad varsa dolgu sayılır. */
const AD_KELIMELERI = new Set(['adında', 'adı', 'isminde', 'ismi', 'geçen']);

/** Dolgu sayılan kelime kökleri. Örneğin "göster" kökü "gösterin" kelimesini tutar. */
const DOLGU_KOKLERI = ['göster', 'listele', 'getir', 'bulun', 'açın'];

function kucuk(metin: string): string {
  return metin.toLocaleLowerCase('tr');
}

function buyukBasla(metin: string): string {
  return metin.charAt(0).toLocaleUpperCase('tr') + metin.slice(1);
}

/** Kelimenin kökü: en az 4 harf, uzun kelimede son iki harf atılır. "Ortağı" → "orta". */
function kok(kelime: string): string {
  const k = kucuk(kelime);
  return k.length <= 4 ? k : k.slice(0, Math.max(4, k.length - 2));
}

function durumKalibi(kokler: string[], deger: string, degerAdi: string, ifade?: string): Kalip {
  return {
    kokler,
    anahtar: 'durum',
    deger,
    degerAdi,
    ifade: ifade ?? `durumu ${kucuk(degerAdi)} olan`,
  };
}

/** Kural deposundaki türlerden tür kalıpları. "Çözüm ortağı" → ["çözü", "orta"]. */
function turKaliplari(): Kalip[] {
  return Object.entries(turAdlari()).map(([kod, ad]) => ({
    kokler: ad.split(/\s+/).filter(Boolean).map(kok),
    anahtar: 'tur',
    deger: kod,
    degerAdi: ad,
    ifade: `türü ${kucuk(ad)} olan`,
  }));
}

const AY_KOKLERI = [
  'ocak',
  'şubat',
  'mart',
  'nisan',
  'mayıs',
  'haziran',
  'temmuz',
  'ağustos',
  'eylül',
  'ekim',
  'kasım',
  'aralık',
];

function ayKalibi(kokler: string[], ay: string): Kalip {
  return {
    kokler,
    anahtar: 'ay',
    deger: ay,
    degerAdi: ayMetni(ay),
    ifade: `${ayMetni(ay)} ayına ait`,
  };
}

/**
 * Ay kalıpları: "bu ay", "geçen ay" ve ay adları.
 * Yılsız ay adı içinde bulunulan aydan geriye doğru en yakın aydır.
 * Örneğin bu ay Kasım 2026 ise "ekim" Ekim 2026 olur, "aralık" Aralık 2025 olur.
 */
function ayKaliplari(): Kalip[] {
  const [buYil = 0] = BU_AY.split('-').map(Number);
  const kaliplar: Kalip[] = [
    ayKalibi(['bu', 'ay'], BU_AY),
    ayKalibi(['geçen', 'ay'], ONCEKI_AY),
    ayKalibi(['önceki', 'ay'], ONCEKI_AY),
    ayKalibi(['geçtiğimiz', 'ay'], ONCEKI_AY),
  ];
  AY_KOKLERI.forEach((ad, sira) => {
    const no = String(sira + 1).padStart(2, '0');
    for (const yil of [buYil - 1, buYil]) {
      kaliplar.push(ayKalibi([ad, String(yil)], `${yil}-${no}`));
    }
    let ay = `${buYil}-${no}`;
    if (ay > BU_AY) ay = ayEkle(ay, -12);
    kaliplar.push(ayKalibi([ad], ay));
  });
  return kaliplar;
}

function belgeKaliplari(): Kalip[] {
  const bekleniyor = { anahtar: 'belge', deger: 'bekleniyor', degerAdi: 'Fatura bekleniyor' };
  const geldi = { anahtar: 'belge', deger: 'geldi', degerAdi: 'Fatura geldi' };
  const gerekmiyor = { anahtar: 'belge', deger: 'gerekmiyor', degerAdi: 'Fatura gerekmiyor' };
  const kaliplar: Kalip[] = [];
  for (const ad of ['fatura', 'belge']) {
    for (const k of ['gelmey', 'gelmem', 'eksik', 'beklen']) {
      kaliplar.push({ ...bekleniyor, kokler: [ad, k], ifade: 'faturası beklenen' });
    }
    for (const k of ['gelen', 'gelmiş', 'geldi']) {
      kaliplar.push({ ...geldi, kokler: [ad, k], ifade: 'faturası gelen' });
    }
    for (const k of ['gerekmey', 'gerekmiy', 'istenmey']) {
      kaliplar.push({ ...gerekmiyor, kokler: [ad, k], ifade: 'fatura gerekmeyen' });
    }
  }
  kaliplar.push({ ...bekleniyor, kokler: ['faturasız'], ifade: 'faturası beklenen' });
  return kaliplar;
}

const KURALLAR: Readonly<Record<SuzgecEkrani, EkranKurali>> = {
  'yonetim-ortaklar': {
    isim: 'ortaklar',
    anahtarAdlari: { tur: 'Tür', durum: 'Durum', ara: 'Ad' },
    araVar: true,
    isimKokleri: ['ortak', 'ortağ'],
    kaliplar: () => [
      durumKalibi(['etkin', 'olmay'], 'pasif', 'Pasif'),
      durumKalibi(['pasif'], 'pasif', 'Pasif'),
      durumKalibi(['çalışmay'], 'pasif', 'Pasif'),
      durumKalibi(['durgun'], 'pasif', 'Pasif'),
      durumKalibi(['etkin'], 'etkin', 'Etkin'),
      durumKalibi(['aktif'], 'etkin', 'Etkin'),
      durumKalibi(['çalışan'], 'etkin', 'Etkin'),
      ...turKaliplari(),
    ],
  },
  musteriler: {
    isim: 'müşteriler',
    anahtarAdlari: { durum: 'Durum', ara: 'Ad' },
    araVar: true,
    isimKokleri: ['müşteri'],
    kaliplar: () => [
      durumKalibi(['devam', 'eden'], 'aktif', 'Aktif'),
      durumKalibi(['aktif'], 'aktif', 'Aktif'),
      durumKalibi(['etkin'], 'aktif', 'Aktif'),
      durumKalibi(['ayrıl'], 'ayrildi', 'Ayrıldı', 'ayrılmış'),
      durumKalibi(['giden'], 'ayrildi', 'Ayrıldı', 'ayrılmış'),
      durumKalibi(['bırakan'], 'ayrildi', 'Ayrıldı', 'ayrılmış'),
      durumKalibi(['iade'], 'iade', 'İade', 'iade edilmiş'),
    ],
  },
  'yonetim-odemeler': {
    isim: 'ödeme talepleri',
    anahtarAdlari: { ay: 'Ay', durum: 'Durum', belge: 'Belge' },
    araVar: false,
    isimKokleri: ['ödeme', 'talep'],
    kaliplar: () => [
      ...ayKaliplari(),
      ...belgeKaliplari(),
      durumKalibi(['onay', 'bekley'], 'bekliyor', 'Onay bekliyor', 'onay bekleyen'),
      durumKalibi(['bekletil'], 'bekletildi', 'Bekletildi', 'bekletilmiş'),
      durumKalibi(['bekley'], 'bekliyor', 'Onay bekliyor', 'onay bekleyen'),
      durumKalibi(['bekliyor'], 'bekliyor', 'Onay bekliyor', 'onay bekleyen'),
      durumKalibi(['onaylan'], 'onaylandi', 'Onaylandı', 'onaylanmış'),
      durumKalibi(['ödenen'], 'odendi', 'Ödendi', 'ödenmiş'),
      durumKalibi(['ödendi'], 'odendi', 'Ödendi', 'ödenmiş'),
      durumKalibi(['ödenmiş'], 'odendi', 'Ödendi', 'ödenmiş'),
    ],
  },
  'yonetim-senaryolar': {
    isim: 'senaryolar',
    anahtarAdlari: { tur: 'Tür', durum: 'Durum' },
    araVar: false,
    isimKokleri: ['senaryo'],
    kaliplar: () => [
      durumKalibi(['sırada'], 'sirada', 'Sırada', 'sırada bekleyen'),
      durumKalibi(['bekley'], 'sirada', 'Sırada', 'sırada bekleyen'),
      durumKalibi(['devam', 'eden'], 'calisiyor', 'Çalışıyor', 'hâlâ çalışan'),
      durumKalibi(['çalış'], 'calisiyor', 'Çalışıyor', 'hâlâ çalışan'),
      durumKalibi(['süren'], 'calisiyor', 'Çalışıyor', 'hâlâ çalışan'),
      durumKalibi(['tamamlan'], 'tamamlandi', 'Tamamlandı', 'tamamlanmış'),
      durumKalibi(['biten'], 'tamamlandi', 'Tamamlandı', 'tamamlanmış'),
      durumKalibi(['bitmiş'], 'tamamlandi', 'Tamamlandı', 'tamamlanmış'),
      durumKalibi(['sonuçlan'], 'tamamlandi', 'Tamamlandı', 'tamamlanmış'),
      durumKalibi(['hata'], 'hata', 'Hata verdi', 'hata vermiş'),
      durumKalibi(['başarısız'], 'hata', 'Hata verdi', 'hata vermiş'),
      ...turKaliplari(),
    ],
  },
};

interface Kelime {
  metin: string;
  kucuk: string;
  kullanildi: boolean;
}

/** Tırnak içindeki metni ayırır. Tırnak "..." ya da “...” olabilir. */
function tirnaklariAyir(cumle: string): { tirnaklar: string[]; kalan: string } {
  const tirnaklar: string[] = [];
  const kalan = cumle.replace(/["“”]([^"“”]+)["“”]/g, (_tum, ic: string) => {
    const temiz = ic.trim();
    if (temiz) tirnaklar.push(temiz);
    return ' ';
  });
  return { tirnaklar, kalan };
}

function kelimeler(metin: string): Kelime[] {
  return metin
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((m) => ({ metin: m, kucuk: kucuk(m), kullanildi: false }));
}

function eslesir(liste: Kelime[], bas: number, kokler: readonly string[]): boolean {
  if (bas + kokler.length > liste.length) return false;
  return kokler.every((k, i) => {
    const kelime = liste[bas + i];
    return kelime !== undefined && !kelime.kullanildi && kelime.kucuk.startsWith(k);
  });
}

function dolguMu(kelime: Kelime, kural: EkranKurali): boolean {
  return (
    DOLGU.has(kelime.kucuk) ||
    DOLGU_KOKLERI.some((k) => kelime.kucuk.startsWith(k)) ||
    kural.isimKokleri.some((k) => kelime.kucuk.startsWith(k))
  );
}

/** Kullanılmayan anlamlı kelimeleri yan yana olanları birleştirerek döner. */
function anlasilmayanlar(liste: Kelime[], kural: EkranKurali): string[] {
  const sonuc: string[] = [];
  let parca: string[] = [];
  for (const kelime of liste) {
    if (!kelime.kullanildi && !dolguMu(kelime, kural)) {
      parca.push(kelime.metin);
      continue;
    }
    if (parca.length > 0) sonuc.push(parca.join(' '));
    parca = [];
  }
  if (parca.length > 0) sonuc.push(parca.join(' '));
  return sonuc;
}

function etiket(kural: EkranKurali, anahtar: string, degerAdi: string): string {
  return `${kural.anahtarAdlari[anahtar] ?? anahtar}: ${degerAdi}`;
}

/** Cümleyi süzgece çevirir. Aynı cümle her zaman aynı sonucu verir. */
export function cumleyiCoz(ekran: SuzgecEkrani, cumle: string): Sema<'SuzgecCozumu'> {
  const kural = KURALLAR[ekran];
  const { tirnaklar, kalan } = tirnaklariAyir(cumle);
  const liste = kelimeler(kalan);
  const bulunan: { sira: number; parca: Parca; ifade: string }[] = [];
  const anlasilmayan: string[] = [];
  const dolu = new Set<string>();

  // Uzun kalıp önce denenir. Böylece "etkin olmayan" kalıbı "etkin" kalıbından önce gelir.
  const kaliplar = [...kural.kaliplar()].sort((a, b) => b.kokler.length - a.kokler.length);
  for (const kalip of kaliplar) {
    for (let i = 0; i < liste.length; i += 1) {
      if (!eslesir(liste, i, kalip.kokler)) continue;
      const parcalar = liste.slice(i, i + kalip.kokler.length);
      parcalar.forEach((k) => (k.kullanildi = true));
      if (dolu.has(kalip.anahtar)) {
        // Aynı anahtara ikinci değer verilmez. İkinci parça anlaşılmayan sayılır.
        anlasilmayan.push(parcalar.map((k) => k.metin).join(' '));
        continue;
      }
      dolu.add(kalip.anahtar);
      bulunan.push({
        sira: i,
        ifade: kalip.ifade,
        parca: {
          anahtar: kalip.anahtar,
          deger: kalip.deger,
          etiket: etiket(kural, kalip.anahtar, kalip.degerAdi),
        },
      });
    }
  }
  bulunan.sort((a, b) => a.sira - b.sira);

  const ilkTirnak = tirnaklar[0];
  if (kural.araVar && ilkTirnak !== undefined) {
    // "Adında "Ali" geçen" kalıbındaki kelimeler ad aramasının parçasıdır. "Geçen ay" değildir.
    liste.forEach((k, i) => {
      const sonraki = liste[i + 1]?.kucuk ?? '';
      if (AD_KELIMELERI.has(k.kucuk) && !(k.kucuk === 'geçen' && sonraki.startsWith('ay'))) {
        k.kullanildi = true;
      }
    });
    bulunan.push({
      sira: Number.MAX_SAFE_INTEGER,
      ifade: `adında “${ilkTirnak}” geçen`,
      parca: { anahtar: 'ara', deger: ilkTirnak, etiket: etiket(kural, 'ara', ilkTirnak) },
    });
    anlasilmayan.push(...tirnaklar.slice(1).map((t) => `“${t}”`));
  } else {
    anlasilmayan.push(...tirnaklar.map((t) => `“${t}”`));
  }
  anlasilmayan.unshift(...anlasilmayanlar(liste, kural));

  const parcalar = bulunan.map((b) => b.parca);
  const aciklama =
    parcalar.length > 0
      ? `${buyukBasla(bulunan.map((b) => b.ifade).join(', '))} ${kural.isim} gösteriliyor.`
      : 'Bu cümleden bir süzgeç çıkaramadık. Önerilen cümlelerden birini deneyin.';

  return {
    ekran,
    arama: Object.fromEntries(parcalar.map((p) => [p.anahtar, p.deger])),
    parcalar,
    aciklama,
    anlasilmayan,
    uretim: 'ornek-kural',
  };
}

/** Ekranın örnek cümleleri. Her cümle `cumleyiCoz` ile çözülür. */
export function ornekCumleler(ekran: SuzgecEkrani, b: Baglam): string[] {
  const turler = Object.values(turAdlari());
  const ilkTur = kucuk(turler[0] ?? 'çözüm ortağı');
  const ikinciTur = kucuk(turler[1] ?? turler[0] ?? 'çözüm ortağı');
  switch (ekran) {
    case 'yonetim-ortaklar': {
      const ad = projeOrtaklari(b.proje)[0]?.ad.split(/\s+/)[0];
      return [
        `${buyukBasla(ilkTur)} olan pasif ortaklar`,
        `${buyukBasla(ikinciTur)} olan etkin ortaklar`,
        ...(ad ? [`Adında "${ad}" geçen ortaklar`] : []),
        'Etkin olmayan ortaklar',
      ];
    }
    case 'musteriler':
      return ['Aktif müşteriler', 'Ayrılan müşteriler', 'İade edilen müşteriler'];
    case 'yonetim-odemeler':
      return [
        'Onay bekleyen ödeme talepleri',
        'Geçen ay faturası gelmeyen talepler',
        'Bu ay ödenen talepler',
      ];
    case 'yonetim-senaryolar':
      return [
        'Tamamlanan senaryolar',
        'Hata veren senaryolar',
        `${buyukBasla(ilkTur)} türündeki senaryolar`,
      ];
  }
}

function ekranMi(deger: unknown): deger is SuzgecEkrani {
  return EKRANLAR.some((e) => e === deger);
}

/** Yönetim ekranlarını yalnız yönetim ekibi kullanır. Müşteriler ekranını ortak da kullanır. */
function ekranBaglami(ekran: SuzgecEkrani): Baglam | OrnekYanit {
  return ekran === 'musteriler' ? baglamAl() : personelBaglami();
}

const EKRAN_HATASI = 'Ekranın kimliğini yazın. Örneğin "yonetim-ortaklar" yazın.';

export const suzgecIsleyicileri: HttpHandler[] = [
  http.post(`${API}/suzgec/cozumle`, async ({ request }) => {
    const govde = await govdeOku(request);
    if (!nesneMi(govde) || !ekranMi(govde.ekran)) {
      return hata(400, 'ekran-gecersiz', EKRAN_HATASI);
    }
    const b = ekranBaglami(govde.ekran);
    if (b instanceof HttpResponse) return b;
    const cumle = typeof govde.cumle === 'string' ? govde.cumle.trim() : '';
    if (cumle.length === 0 || cumle.length > CUMLE_EN_UZUN) {
      return hata(400, 'cumle-gecersiz', 'En fazla 200 harflik bir cümle yazın.');
    }
    return yanit(cumleyiCoz(govde.ekran, cumle) satisfies Sema<'SuzgecCozumu'>);
  }),
  http.get(`${API}/suzgec/oneriler`, ({ request }) => {
    const ekran = new URL(request.url).searchParams.get('ekran');
    if (!ekranMi(ekran)) return hata(400, 'ekran-gecersiz', EKRAN_HATASI);
    const b = ekranBaglami(ekran);
    if (b instanceof HttpResponse) return b;
    const govde: Sema<'SuzgecOneriListesi'> = {
      ekran,
      oneriler: ornekCumleler(ekran, b).map((cumle) => ({ cumle })),
    };
    return yanit(govde);
  }),
];
