/**
 * Tek semantik token kaynağı.
 *
 * Bu dosya antd temasını ve CSS değişkenlerini besler.
 * Denetim betikleri (kontrast, hareket) bu dosyayı Node ile doğrudan okur.
 * Bu yüzden bu dosya başka dosya içe aktarmaz ve yalnız silinebilir TypeScript sözdizimi kullanır.
 *
 * Kurallar:
 * - Gövde metni çiftleri en az 7:1 kontrast verir.
 * - Büyük başlık en az 4,5:1, kontrol kenarı en az 3:1 verir.
 * - Marka sarısı açık zeminde yalnız dolgu olur, asla metin olmaz.
 */

export type MarkaKimligi = 'istoc' | 'segika';

/** Bir yüzey bölgesinin (açık sayfa ya da koyu bölüm) renk seti. */
export interface RenkSeti {
  /** Sayfa ya da bölüm zemini. */
  zemin: string;
  /** Zeminden bir kat yukarıdaki yüzey, örneğin panel. */
  yuzey: string;
  /** İkinci yüzey tonu, örneğin seçili satır zemini. */
  yuzeyIkincil: string;
  /** Gövde metni. Zemin ve yüzeylerde en az 7:1. */
  metin: string;
  /** İkincil metin. Yine en az 7:1. */
  metinIkincil: string;
  /** Başlık metni. */
  baslik: string;
  /** Form alanı ve düğme kenarı. Zeminde en az 3:1. */
  kenar: string;
  /** Yalnız görsel ayırıcı çizgi. Kontrast şartı yoktur, metin taşımaz. */
  ayirici: string;
  /** Ana düğme zemini. */
  birincil: string;
  /** Ana düğme üstündeki metin. En az 7:1. */
  birincilUstuMetin: string;
  /** Ana düğmenin üzerine gelinmiş hali. */
  birincilUzerinde: string;
  /** Bağlantı metni. En az 7:1. */
  baglanti: string;
  /** Marka vurgusu dolgusu. */
  vurguDolgu: string;
  /** Vurgu dolgusunun üstündeki metin. En az 7:1. */
  vurguUstuMetin: string;
  /** Koyu bölümde vurgu metni. Açık sette metin olarak kullanılmaz. */
  vurguMetin: string;
  /** Klavye odak göstergesi (çevrelemeyen alt çizgi). Zeminde en az 3:1. */
  odakGosterge: string;
  /** Devre dışı metin. Okunur kalır: en az 4,5:1. */
  devreDisiMetin: string;
}

export interface DurumRengi {
  zemin: string;
  metin: string;
  ikon: string;
}

export interface DurumRenkleri {
  uyari: DurumRengi;
  bilgi: DurumRengi;
  basari: DurumRengi;
  hata: DurumRengi;
}

export interface MarkaPaketi {
  kimlik: MarkaKimligi;
  /** Ekranda görünen marka adı. */
  ad: string;
  /** Marka vurgu dolgusu (açık ve koyu bölüm). */
  vurguDolgu: string;
  /** Vurgu dolgusu üstündeki metin. */
  vurguUstuMetin: string;
  /** Koyu bölümdeki vurgu metni. */
  koyuVurguMetin: string;
}

export const markalar: Record<MarkaKimligi, MarkaPaketi> = {
  istoc: {
    kimlik: 'istoc',
    ad: 'iStoc',
    vurguDolgu: '#FFC20E',
    vurguUstuMetin: '#14171C',
    koyuVurguMetin: '#FFD45C',
  },
  segika: {
    kimlik: 'segika',
    ad: 'Segika',
    vurguDolgu: '#5FD3C6',
    vurguUstuMetin: '#14171C',
    koyuVurguMetin: '#7FE3D8',
  },
};

export const acikRenkler: RenkSeti = {
  /* Sıcak kâğıt tonu. Göz yormaz, beyaz yüzeyler üstünde net ayrılır. */
  zemin: '#F4F2EC',
  yuzey: '#FFFFFF',
  yuzeyIkincil: '#EAE6DC',
  /* Mürekkep: mavimsi siyah. Düz griden daha sıcak ve daha derin görünür. */
  metin: '#14171C',
  metinIkincil: '#3A3F47',
  baslik: '#0B0D11',
  kenar: '#76726A',
  ayirici: '#DDD8CC',
  birincil: '#14171C',
  birincilUstuMetin: '#FFFFFF',
  birincilUzerinde: '#2A3038',
  baglanti: '#0B4A8C',
  vurguDolgu: markalar.istoc.vurguDolgu,
  vurguUstuMetin: markalar.istoc.vurguUstuMetin,
  vurguMetin: '#14171C',
  odakGosterge: '#0B4A8C',
  devreDisiMetin: '#5E5B55',
};

export const koyuRenkler: RenkSeti = {
  /* Koyu bölüm: derin mürekkep mavisi. Marka sarısı bu zeminde parlar. */
  zemin: '#12161D',
  yuzey: '#1B2029',
  yuzeyIkincil: '#262C37',
  metin: '#F4F2EC',
  metinIkincil: '#CFCBC2',
  baslik: '#FFFFFF',
  kenar: '#8F96A3',
  ayirici: '#323946',
  birincil: markalar.istoc.vurguDolgu,
  birincilUstuMetin: '#14171C',
  birincilUzerinde: '#FFD45C',
  baglanti: '#A9CCFF',
  vurguDolgu: markalar.istoc.vurguDolgu,
  vurguUstuMetin: markalar.istoc.vurguUstuMetin,
  vurguMetin: markalar.istoc.koyuVurguMetin,
  odakGosterge: markalar.istoc.koyuVurguMetin,
  devreDisiMetin: '#A5A9B0',
};

/** Durum renkleri açık sayfa için. Uyarı ve bilgi hem renkte hem ikonda ayrıdır. */
export const acikDurumRenkleri: DurumRenkleri = {
  uyari: { zemin: '#FFF1CC', metin: '#4D3200', ikon: '#8A5A00' },
  bilgi: { zemin: '#E3EEFA', metin: '#0A3566', ikon: '#0A4A8F' },
  basari: { zemin: '#E2F2E7', metin: '#0F4421', ikon: '#1C6B37' },
  hata: { zemin: '#FBE5E5', metin: '#6E0F0F', ikon: '#A61B1B' },
};

/** Durum renkleri koyu bölüm için. */
export const koyuDurumRenkleri: DurumRenkleri = {
  uyari: { zemin: '#3A2C00', metin: '#FFE7A3', ikon: '#FFD45C' },
  bilgi: { zemin: '#0D2744', metin: '#CFE3FF', ikon: '#9CC8FF' },
  basari: { zemin: '#0F2E1A', metin: '#C9F0D6', ikon: '#7FD89C' },
  hata: { zemin: '#3D1010', metin: '#FFD3D3', ikon: '#FF9C9C' },
};

export const yazi = {
  aile: "'Roboto', system-ui, -apple-system, 'Segoe UI', sans-serif",
  aileKod: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  /** CSS piksel. Gövde 16, okunur metin tabanı 14. */
  boyut: {
    taban: 14,
    govde: 16,
    buyuk: 18,
    baslik3: 20,
    baslik2: 24,
    baslik1: 32,
    cevap: 36,
  },
  satirYuksekligi: {
    govde: 1.5,
    baslik: 1.25,
  },
  agirlik: {
    normal: 400,
    orta: 500,
    kalin: 600,
  },
} as const;

/** Boşluk ölçeği, CSS piksel. */
export const bosluk = {
  b1: 4,
  b2: 8,
  b3: 12,
  b4: 16,
  b5: 24,
  b6: 32,
  b7: 48,
} as const;

/** Sayfa kenarı (gutter) ve öğe arası (gap). Yoğunluğa göre ayrıdır. */
export const yerlesim = {
  sayfaKenari: { telefon: 16, tablet: 24, masaustu: 32 },
  ogeArasi: { rahat: 24, normal: 16, yogun: 8 },
  bolumArasi: { telefon: 32, masaustu: 48 },
  tabloHucreDolgusu: { rahat: 16, yogun: 8 },
  /** Kabuk ölçüleri. */
  solMenuGenisligi: 264,
  denetciGenisligi: 360,
  altSekmeYuksekligi: 64,
  /** Bu genişlikten sonra sayfa kenarı tablet değerini alır (CSS piksel). */
  tabletEsigi: 768,
  /** İçerik yeterince genişse masaüstü kabuğu açılır (CSS piksel). */
  masaustuEsigi: 1024,
  /** Masaüstünde sağdan açılan rapor panelinin genişliği (CSS piksel). */
  raporPaneliGenisligi: 720,
} as const;

/**
 * Yarıçap ölçeği. Kural: iç içe yuvarlak öğeler eş merkezlidir (Apple tarzı).
 * İçteki yarıçap = dıştaki yarıçap − aradaki dolgu. Sonuç en az "kucuk" olur.
 * Örnek: 16 px yarıçaplı kartta 8 px dolguyla duran öğenin yarıçapı 8 px olur.
 * CSS'te bunu `--sp-yaricap-ic` ile yazın: önce `--dis-yaricap` ve `--dis-dolgu` verin.
 * Daire ya da hap içeren kap da hap olur: yarıçapı içteki dairenin yarıçapı + dolgudur.
 */
export const yaricap = {
  kucuk: 6,
  orta: 10,
  buyuk: 16,
  tam: 999,
} as const;

/** Görsel boyut ve gerçek dokunma alanı ayrı tokenlardır. */
export const dokunma = {
  /** Görünen kontrol yüksekliği. */
  kontrolYuksekligi: 44,
  /** İnce işaretçide (fare) en küçük dokunma alanı. */
  alanInce: 44,
  /** Kaba işaretçide (parmak) en küçük dokunma alanı. */
  alanKaba: 48,
} as const;

/**
 * Simge dairesinin görünen çapı (CSS piksel). AI karakterinin sarı dairesi bu ölçüleri kullanır.
 * Dokunma alanı ayrı tokendır. Küçük daire de en az dokunma alanı kadar düğmede durur.
 */
export const simgeDairesi = {
  kucuk: 32,
  orta: 44,
} as const;

/** Hareket tokenları. Varsayılan eğri simetrik easeInOut Cubic. */
export const hareket = {
  egri: {
    varsayilan: 'cubic-bezier(.65, 0, .35, 1)',
    /** Yalnız belgeli güçlü geçiş profili. */
    guclu: 'cubic-bezier(.76, 0, .24, 1)',
  },
  /** Milisaniye. Açılış ve kapanış için ayrı ve pozitif. */
  sure: {
    /* Üzerine gelme ve küçük durum değişimleri. Şimşek gibi değil, sakin değişir. */
    kisaAcilis: 240,
    kisaKapanis: 220,
    ortaAcilis: 320,
    ortaKapanis: 280,
    uzunAcilis: 360,
    uzunKapanis: 280,
    /* Sahne: panel, sayfa içeriği ve liste girişleri. Yavaş girer, yavaş çıkar. */
    sahneAcilis: 520,
    sahneKapanis: 380,
  },
} as const;

/** Klavye odak göstergesi: öğenin altında düz çizgi. Çevreleyen halka yasaktır. */
export const odak = {
  cizgiKalinligi: 3,
  cizgiAraligi: 2,
} as const;

export const golge = {
  /* Katmanlı ve mürekkep tonlu gölge. Yüzey kâğıttan hafifçe kalkar. */
  yuzey: '0 1px 2px rgba(20, 23, 28, 0.05), 0 8px 24px -12px rgba(20, 23, 28, 0.14)',
  acilir: '0 12px 32px -8px rgba(20, 23, 28, 0.24), 0 2px 6px rgba(20, 23, 28, 0.08)',
  /* Yalnız ayırıcı çizgi gibi davranan ince gölge. Kenarlık yerine kullanılır. */
  cizgi: '0 1px 0 rgba(20, 23, 28, 0.08)',
  /* Küçük öğeler için mikro gölge, örneğin avatar ve tutamak. */
  mikro: '0 1px 2px rgba(20, 23, 28, 0.16), 0 1px 1px rgba(20, 23, 28, 0.06)',
} as const;

/** Bir markanın vurgu renklerini açık ve koyu setlere uygular. */
export function markaliRenkler(marka: MarkaKimligi): { acik: RenkSeti; koyu: RenkSeti } {
  const paket = markalar[marka];
  return {
    acik: {
      ...acikRenkler,
      vurguDolgu: paket.vurguDolgu,
      vurguUstuMetin: paket.vurguUstuMetin,
    },
    koyu: {
      ...koyuRenkler,
      birincil: paket.vurguDolgu,
      vurguDolgu: paket.vurguDolgu,
      vurguUstuMetin: paket.vurguUstuMetin,
      vurguMetin: paket.koyuVurguMetin,
      odakGosterge: paket.koyuVurguMetin,
    },
  };
}
