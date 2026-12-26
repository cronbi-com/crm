import type { AsistanBaglami, AsistanEkranKaydi } from '@/baglanti/asistan';
import type { AiBaglami } from '@/katalog/ai';
import { ay as ayMetni } from '@/uygulama/bicim';

/** Kapsam düğmeleri. Soru hangi sayfa, ay ve ortak için sorulduysa onu gösterir. */
export type KapsamTuru = 'sayfa' | 'ay' | 'ortak';

export interface KapsamCipi {
  tur: KapsamTuru;
  /** Soruya giden değer. */
  deger: string;
  /** Ekranda görünen ad. */
  ad: string;
}

export interface KapsamGirdisi {
  ekranKimligi: string;
  ekranAdi: string;
  ay: string;
  ortakKodu?: string | null;
  /** Ortağın ekranda yazan adı. Ad henüz bilinmiyorsa çağıran genel bir ad verir. Kod ekrana yazılmaz. */
  ortakAdi?: string;
}

/** Sayfa kapsamı kapalıysa soru genel sayılır. */
export const GENEL_EKRAN = 'genel';

export function kapsamCipleri(girdi: KapsamGirdisi): KapsamCipi[] {
  const cipler: KapsamCipi[] = [
    { tur: 'sayfa', deger: girdi.ekranKimligi, ad: girdi.ekranAdi },
    { tur: 'ay', deger: girdi.ay, ad: ayMetni(girdi.ay) },
  ];
  if (girdi.ortakKodu) {
    cipler.push({ tur: 'ortak', deger: girdi.ortakKodu, ad: girdi.ortakAdi ?? '' });
  }
  return cipler;
}

export function baglamKur(cipler: KapsamCipi[], kapali: ReadonlySet<KapsamTuru>): AsistanBaglami {
  const acik = (tur: KapsamTuru) =>
    kapali.has(tur) ? undefined : cipler.find((c) => c.tur === tur)?.deger;
  const baglam: AsistanBaglami = { ekranKimligi: acik('sayfa') ?? GENEL_EKRAN };
  const ay = acik('ay');
  const ortakKodu = acik('ortak');
  if (ay) baglam.ay = ay;
  if (ortakKodu) baglam.ortakKodu = ortakKodu;
  return baglam;
}

/** Asistana gönderilen en çok ekran kaydı. Sunucu da aynı sınırı uygular. */
export const EN_COK_EKRAN_KAYDI = 40;

/**
 * Ekranın bağlamını (sözleşme C2) asistan bağlamına çevirir.
 * Ekrandaki kayıtlardan yalnız tür, kimlik ve yalın ad alınır. Tutar alınmaz.
 * Boş süzgeç ve kayıt listesi gönderilmez.
 */
export function ekranBaglami(girdi: {
  kayitlar: readonly AiBaglami[];
  suzgec?: Readonly<Record<string, string>>;
  nesne?: { tur: string; kimlik: string };
}): Pick<AsistanBaglami, 'kayitlar' | 'suzgec' | 'nesne'> {
  const kayitlar: AsistanEkranKaydi[] = [];
  for (const k of girdi.kayitlar) {
    if (!k.nesne) continue;
    kayitlar.push({
      tur: k.nesne.tur,
      kimlik: k.nesne.kimlik,
      ...(k.konu ? { konu: k.konu } : {}),
    });
    if (kayitlar.length >= EN_COK_EKRAN_KAYDI) break;
  }
  const sonuc: Pick<AsistanBaglami, 'kayitlar' | 'suzgec' | 'nesne'> = {};
  if (kayitlar.length > 0) sonuc.kayitlar = kayitlar;
  if (girdi.suzgec && Object.keys(girdi.suzgec).length > 0) sonuc.suzgec = { ...girdi.suzgec };
  if (girdi.nesne) sonuc.nesne = { tur: girdi.nesne.tur, kimlik: girdi.nesne.kimlik };
  return sonuc;
}
