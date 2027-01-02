/**
 * CRM ekranlarının ortak saf yardımcıları. Burada ağ isteği ve durum yoktur.
 * Tarih karşılaştırması yapılmaz. "Gecikti" bilgisini sunucu verir.
 */
import type { TFunction } from 'i18next';
import { ApiHatasi } from '@/baglanti/api';
import { CRM_KIPI } from '@/baglanti/kip';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { tarih, tutar } from '@/uygulama/bicim';
import type {
  Aday,
  AdayAdimi,
  AdayDurumu,
  Asama,
  IsZamani,
  ParaBirimi,
  TeklifDurumu,
} from '../sorgular';

export type SayfaDurumu = 'yukleniyor' | 'yasak' | 'bulunamadi' | 'hata' | 'hazir';

/** Kayıt kodu: üç büyük harf, tire ve en az dört rakam. Örnek: `ADY-0001` ve `ADY-10000`. */
const KOD_BICIMI = /^[A-Z]{3}-\d{4,}$/;

export function gecerliKodMu(kod: string): boolean {
  // Frappe CRM kayıtları kendi adıyla durur. Örnek: `CRM-LEAD-2026-00001`.
  return CRM_KIPI ? kod !== '' : KOD_BICIMI.test(kod);
}

interface SorguDurumu {
  /** Önbellekteki veri. Arka plandaki yenileme hata verse de veri ekranda kalır. */
  data?: unknown;
  isPending: boolean;
  isError: boolean;
  error: unknown;
}

/** Kayıt sayfasının durumu. Biçimi yanlış kod sunucuya sorulmaz. */
export function sayfaDurumu(gecerli: boolean, sorgu: SorguDurumu): SayfaDurumu {
  if (!gecerli) return 'bulunamadi';
  if (sorgu.data !== undefined) return 'hazir';
  if (sorgu.isPending) return 'yukleniyor';
  if (sorgu.isError) {
    const durum = sorgu.error instanceof ApiHatasi ? sorgu.error.durum : undefined;
    if (durum === 403) return 'yasak';
    if (durum === 404) return 'bulunamadi';
    return 'hata';
  }
  return 'hazir';
}

/** Sunucunun yalın hata cümlesi. Başka hatada boş döner. Ham hata gösterilmez. */
export function hataMesaji(hata: unknown): string | undefined {
  return hata instanceof ApiHatasi ? hata.mesaj : undefined;
}

/** Bu yanıtları aradaki sunucu verir. Asıl sunucu işi yapmış olabilir. */
const ARADA_KALAN = new Set([408, 502, 504]);

/** Yazma isteğinin süresi doldu ya da bağlantı koptu. Kayıt yapılmış olabilir, "olmadı" denmez. */
export const cevapGelmediMi = (hata: unknown): boolean =>
  !(hata instanceof ApiHatasi) || ARADA_KALAN.has(hata.durum);

/** Yazma hatasının cümlesi. */
export function yazmaHatasi(t: TFunction, hata: unknown): string {
  if (cevapGelmediMi(hata)) return t('crm:durum.cevapGelmedi');
  return hataMesaji(hata) ?? t('crm:durum.islemHatasi');
}

/** Sıradaki işin gününü anlatan cümle. İş yoksa "açık görev yok" cümlesi döner. */
export function isZamaniCumlesi(t: TFunction, zaman: IsZamani | null, gun: string | null): string {
  if (zaman === null || gun === null) return t('crm:is.yok');
  if (zaman === 'bugun') return t('crm:is.bugun');
  if (zaman === 'gecikti') return t('crm:is.gecikti', { tarih: tarih(gun) });
  return t('crm:is.sonra', { tarih: tarih(gun) });
}

export function zamanAdi(t: TFunction, zaman: IsZamani): string {
  if (zaman === 'gecikti') return t('crm:zaman.gecikti');
  if (zaman === 'bugun') return t('crm:zaman.bugun');
  return t('crm:zaman.sonra');
}

export const ZAMAN_ETIKETI: Record<IsZamani, EtiketDurumu> = {
  gecikti: 'uyari',
  bugun: 'bekliyor',
  sonra: 'taslak',
};

export const ADAY_DURUMLARI: readonly AdayDurumu[] = [
  'yeni',
  'gorusuluyor',
  'uygun',
  'kayip',
  'donustu',
];

/** Müşterinin yolundaki yerler, sırayla. Pano sütunları ve durum süzgeci bu sırayı kullanır. */
export const ADAY_ADIMLARI: readonly AdayAdimi[] = [
  'arama',
  'ilgi',
  'tanisma',
  'abonelik',
  'firsat',
  'kapali',
];

export function adayAdimiCoz(deger: unknown): AdayAdimi | null {
  return ADAY_ADIMLARI.find((a) => a === deger) ?? null;
}

export const ADIM_ETIKETI: Record<AdayAdimi, EtiketDurumu> = {
  arama: 'acik',
  ilgi: 'bekliyor',
  tanisma: 'bekliyor',
  abonelik: 'onayli',
  firsat: 'kapandi',
  kapali: 'iptal',
};

/** Adayın durumu: önce grup, sonra durum. Örnek: "Arama: Açmadı". */
export function adayDurumMetni(
  t: TFunction,
  aday: Pick<Aday, 'adim' | 'grup_adi' | 'durum_adi'>,
): string {
  return aday.adim === 'firsat'
    ? aday.durum_adi
    : t('crm:durumGrubu.etiket', { grup: aday.grup_adi, durum: aday.durum_adi });
}

/** Kullanıcının elle seçebildiği durumlar. "Fırsata dönüştü" yalnız dönüştürme işlemiyle oluşur. */
export const SECILEBILIR_ADAY_DURUMLARI: readonly AdayDurumu[] = [
  'yeni',
  'gorusuluyor',
  'uygun',
  'kayip',
];

export function adayDurumuCoz(deger: unknown): AdayDurumu | null {
  return ADAY_DURUMLARI.find((d) => d === deger) ?? null;
}

export function adayDurumAdi(t: TFunction, durum: AdayDurumu): string {
  switch (durum) {
    case 'yeni':
      return t('crm:adayDurumu.yeni');
    case 'gorusuluyor':
      return t('crm:adayDurumu.gorusuluyor');
    case 'uygun':
      return t('crm:adayDurumu.uygun');
    case 'kayip':
      return t('crm:adayDurumu.kayip');
    case 'donustu':
      return t('crm:adayDurumu.donustu');
  }
}

export const ADAY_ETIKETI: Record<AdayDurumu, EtiketDurumu> = {
  yeni: 'acik',
  gorusuluyor: 'bekliyor',
  uygun: 'onayli',
  kayip: 'iptal',
  donustu: 'kapandi',
};

/** Aşamanın etiketi. Süren aşama açık, kazanılan onaylı, kaybedilen iptal görünür. */
export function asamaEtiketi(asama: Pick<Asama, 'kod' | 'acik'>): EtiketDurumu {
  if (asama.acik) return 'acik';
  return asama.kod === 'kazanildi' ? 'onayli' : 'iptal';
}

/** Adres sorgusundaki metni okur. Boş metin yok sayılır. */
export function aramaMetni(deger: unknown): string | undefined {
  if (typeof deger === 'string') return deger.trim() || undefined;
  if (typeof deger === 'number' && Number.isFinite(deger)) return String(deger);
  return undefined;
}

/** Alanlardan biri aranan metni taşıyor mu? Büyük ve küçük harf Türkçe kurala göre eşlenir. */
export function alanlardaVarMi(aranan: string | undefined, ...alanlar: (string | null)[]): boolean {
  if (!aranan) return true;
  const kucuk = aranan.toLocaleLowerCase('tr');
  return alanlar.some((alan) => alan !== null && alan.toLocaleLowerCase('tr').includes(kucuk));
}

/** Yalnız adres harflerine izin verir. Böylece `?`, `&` ve `%` ile başlık eklenemez. */
const EPOSTA_BICIMI = /^[\p{L}\p{N}._+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}$/u;

export { telefonBaglantisi } from '@/uygulama/bicim';

/** E-postadan `mailto:` bağlantısı kurar. Biçim uymazsa bağlantı kurulmaz. */
export function epostaBaglantisi(eposta: string | null): string | null {
  if (!eposta) return null;
  const sade = eposta.trim();
  return EPOSTA_BICIMI.test(sade) ? `mailto:${sade}` : null;
}

const DOVIZ_BICIMLERI: Record<Exclude<ParaBirimi, 'TRY'>, Intl.NumberFormat> = {
  USD: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'USD' }),
  EUR: new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'EUR' }),
};

/** Tutarı para birimiyle yazar. Türk lirası uygulamanın ortak biçimiyle yazılır. */
export function paraMetni(deger: number, birim: ParaBirimi): string {
  return birim === 'TRY' ? tutar(deger) : DOVIZ_BICIMLERI[birim].format(deger);
}

/** Lira tutarı. Sayı ile ₺ işareti satır sonunda ayrılmaz. */
export const bolunmezTutar = (deger: number): string =>
  paraMetni(deger, 'TRY').replace(/\s+(?=₺)/g, '\u00a0');

export const TEKLIF_ETIKETI: Record<TeklifDurumu, EtiketDurumu> = {
  taslak: 'taslak',
  gonderildi: 'bekliyor',
  kabul: 'onayli',
  red: 'iptal',
};

/** Sunucudan gelen dosyayı tarayıcıya indirtir. */
export function dosyaIndir(dosya: Blob, ad: string): void {
  const adres = URL.createObjectURL(dosya);
  const baglanti = document.createElement('a');
  baglanti.href = adres;
  baglanti.download = ad;
  baglanti.click();
  URL.revokeObjectURL(adres);
}

/** Uzun notun ve görüşmenin kısa adı. Düğmenin adında ve silme onayında yazar. */
export function kisalt(metin: string, enCok = 60): string {
  return metin.length > enCok ? `${metin.slice(0, enCok - 1).trimEnd()}…` : metin;
}
