/**
 * Olay akışını tek bir cevap görünümüne çeviren saf işlevler.
 * Sohbet uyarlayıcısı bu görünümü Ant Design X mesajının ek bilgisi olarak taşır.
 */
import { aracAdimiMi, ayrintiliBittiMi, type AsistanUretimi } from '../olaylar';
import type {
  AsistanAsamasi,
  AsistanCalismaSonucu,
  AsistanKararGerekliOlayi,
  AsistanOlayi,
} from '../port';

/** Bir araç çağrısının ekrandaki hali. Özel düşünce değildir. */
export interface AracGorunumu {
  sira: number;
  arac: string;
  durum: 'basladi' | 'bitti' | 'hata';
  ozet: string;
  /** Girdiler sıralı ad ve değer çiftleridir. */
  girdi: Array<[string, string]>;
  sonuc?: string;
}

export interface KartGorunumu {
  katalogKimligi: string;
  veri: unknown;
}

export type KararGorunumu = Omit<AsistanKararGerekliOlayi, 'tur'>;

export interface HataGorunumu {
  kod: string;
  mesaj: string;
  yenidenDenenebilir: boolean;
}

export interface CevapGorunumu {
  metin: string;
  adimlar: AracGorunumu[];
  kartlar: KartGorunumu[];
  kaynaklar: Array<{ baslik: string; adres: string }>;
  /** Bilinmiyorsa `null` olur. */
  uretim: AsistanUretimi | null;
  zaman: string | null;
  bitti: boolean;
  /** 2. sürüm alanları. 1. sürüm cevabında boş kalır. */
  calismaKodu: string | null;
  /** Çalışmanın son bildirilen aşaması. Bitince `null` olur. */
  asama: AsistanAsamasi | null;
  kararlar: KararGorunumu[];
  hata: HataGorunumu | null;
  /** Çalışmanın nasıl bittiği. Bitmediyse `null` olur. */
  sonuc: AsistanCalismaSonucu | null;
}

export function bosCevap(): CevapGorunumu {
  return {
    metin: '',
    adimlar: [],
    kartlar: [],
    kaynaklar: [],
    uretim: null,
    zaman: null,
    bitti: false,
    calismaKodu: null,
    asama: null,
    kararlar: [],
    hata: null,
    sonuc: null,
  };
}

function adimEkle(adimlar: AracGorunumu[], olay: AsistanOlayi & { tur: 'adim' }): AracGorunumu[] {
  const ayrintili = aracAdimiMi(olay) ? olay : null;
  const yeni: AracGorunumu = {
    sira: ayrintili?.sira ?? adimlar.length + 1,
    arac: olay.arac,
    durum: olay.durum,
    ozet: olay.ozet,
    girdi: ayrintili ? Object.entries(ayrintili.girdi) : [],
    ...(ayrintili ? { sonuc: ayrintili.sonuc } : {}),
  };
  // Başladı ve bitti olayları aynı adım sırasını taşır. Sıra yoksa aynı aracın bekleyen adımı eşlenir.
  const eslesen = ayrintili
    ? adimlar.findIndex((a) => a.sira === ayrintili.sira && a.arac === olay.arac)
    : adimlar.findIndex((a) => a.arac === olay.arac && a.durum === 'basladi');
  if (eslesen >= 0) {
    const eski = adimlar[eslesen];
    // Bitmiş adım yeniden "başladı" olmaz. Geç gelen eski olay yok sayılır.
    if (eski && eski.durum !== 'basladi' && olay.durum === 'basladi') return adimlar;
    return adimlar.map((a, i) => (i === eslesen ? { ...yeni, sira: eski?.sira ?? yeni.sira } : a));
  }
  return [...adimlar, yeni];
}

/** Olay akışını cevap görünümüne uygular. Saf işlevdir. */
export function olayUygula(cevap: CevapGorunumu, olay: AsistanOlayi): CevapGorunumu {
  switch (olay.tur) {
    case 'adim':
      return { ...cevap, adimlar: adimEkle(cevap.adimlar, olay) };
    case 'metin':
      return { ...cevap, metin: cevap.metin + olay.parca };
    case 'kart':
      return {
        ...cevap,
        kartlar: [...cevap.kartlar, { katalogKimligi: olay.katalogKimligi, veri: olay.veri }],
      };
    case 'kaynak':
      return {
        ...cevap,
        kaynaklar: [...cevap.kaynaklar, { baslik: olay.baslik, adres: olay.adres }],
      };
    case 'bitti':
      return {
        ...cevap,
        bitti: true,
        asama: null,
        sonuc: olay.sonuc ?? (cevap.hata ? 'hata' : 'tamam'),
        ...(ayrintiliBittiMi(olay) ? { uretim: olay.uretim, zaman: olay.zaman } : {}),
      };
    case 'calisma_basladi':
      return { ...cevap, calismaKodu: olay.calismaKodu };
    case 'durum':
      return cevap.bitti ? cevap : { ...cevap, asama: olay.asama };
    case 'karar_gerekli': {
      const karar: KararGorunumu = {
        kararKodu: olay.kararKodu,
        kararTuru: olay.kararTuru,
        ozet: olay.ozet,
        adres: olay.adres,
        eylemMetni: olay.eylemMetni,
      };
      return cevap.kararlar.some((k) => k.kararKodu === karar.kararKodu)
        ? cevap
        : { ...cevap, kararlar: [...cevap.kararlar, karar] };
    }
    case 'hata':
      return {
        ...cevap,
        hata: { kod: olay.kod, mesaj: olay.mesaj, yenidenDenenebilir: olay.yenidenDenenebilir },
      };
  }
}
