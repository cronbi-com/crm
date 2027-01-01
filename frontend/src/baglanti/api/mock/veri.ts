/**
 * Örnek veri deposu.
 *
 * JSON dosyalarını bir kez okur ve sık kullanılan aramalar için dizin kurar.
 * Dosyalar `import.meta.glob` ile okunur. Böylece derleyici büyük JSON tiplerini çıkarmaz.
 */
import { CRM_KIPI } from '../../kip';
import type {
  AyKapanisiKaydi,
  AylikOzetler,
  HakedisKaydi,
  KararKaydi,
  KarlilikKaydi,
  KuralSetiKaydi,
  Meta,
  BaglantiKaydi,
  MusteriKaydi,
  MusteriOdemesiKaydi,
  OrtakAyKaydi,
  OrtakTuruKaydi,
  Proje,
  Sema,
  SenaryoKaydi,
} from './tipler';

/** Türkiye'deki bugünün tarihi: `2026-12-23`. */
export function bugunuOku(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date());
}

const dosyalar = import.meta.glob<unknown>('./veri/*.json', { eager: true, import: 'default' });

function dosya<T>(ad: string): T {
  const icerik = dosyalar[`./veri/${ad}.json`];
  if (icerik === undefined) {
    throw new Error(`Örnek veri dosyası yok: ${ad}.json. "npm run fixtur:uret" çalıştırın.`);
  }
  return icerik as T;
}

export const meta = dosya<Meta>('meta');
if (CRM_KIPI) {
  // Kayıtlar gerçektir. "Bugün" örnek verinin günü değil, Türkiye'deki gündür.
  meta.bugun = bugunuOku();
  meta.bu_ay = meta.bugun.slice(0, 7);
}
export const ortaklar = dosya<Sema<'Ortak'>[]>('ortaklar');
export const turler = dosya<OrtakTuruKaydi[]>('turler');
export const kuralSetleri = dosya<KuralSetiKaydi[]>('kural-setleri');
export const kuralBloklari = dosya<Sema<'KuralBloguTanimi'>[]>('kural-bloklari');
export const musteriler = dosya<MusteriKaydi[]>('musteriler');
export const musteriOdemeleri = dosya<MusteriOdemesiKaydi[]>('odemeler');
export const hakedisKayitlari = dosya<HakedisKaydi[]>('hakedis-satirlari');
export const kadrolu = dosya<Sema<'KadroluAyi'>[]>('kadrolu');
export const oduller = dosya<Sema<'UcretsizKullanimOdulu'>[]>('oduller');
export const aylikOzetler = dosya<AylikOzetler>('aylik-ozetler');
export const kararlar = dosya<KararKaydi[]>('kararlar');
type PlanAlanlari = 'plan_turu' | 'taksitler' | 'dusulen';
/** Örnek talepler ayın toplamıdır. Yürürlükteki örnek kurallarda ödeme takvimi yoktur. */
export const odemeTalepleri: Sema<'OdemeTalebi'>[] = dosya<
  Omit<Sema<'OdemeTalebi'>, PlanAlanlari>[]
>('odeme-talepleri').map((t) => ({ ...t, plan_turu: 'ay_toplami', taksitler: [], dusulen: 0 }));
export const vergiProfilleri = dosya<Sema<'VergiProfili'>[]>('vergi-profilleri');
export const baglantilar = dosya<BaglantiKaydi[]>('baglantilar');
export const senaryolar = dosya<SenaryoKaydi[]>('senaryolar');
export const karlilik = dosya<KarlilikKaydi[]>('karlilik');
export const ayKapanislari = dosya<AyKapanisiKaydi[]>('ay-kapanislari');

// ---------------------------------------------------------------------------
// Dizinler
// ---------------------------------------------------------------------------

export const ortakHaritasi = new Map(ortaklar.map((o) => [o.kod, o]));
export const musteriHaritasi = new Map(musteriler.map((m) => [m.kod, m]));
export const hakedisHaritasi = new Map(hakedisKayitlari.map((h) => [h.id, h]));

function grupla<T>(liste: readonly T[], anahtar: (x: T) => string): Map<string, T[]> {
  const harita = new Map<string, T[]>();
  for (const x of liste) {
    const k = anahtar(x);
    const grup = harita.get(k);
    if (grup) grup.push(x);
    else harita.set(k, [x]);
  }
  return harita;
}

/** Ortak kodunun ilk parçası projedir, örneğin `istoc-cozum-05`. */
export function projesi(ortakKodu: string): Proje {
  return ortakKodu.startsWith('segika-') ? 'segika' : 'istoc';
}

export const ortakSatirlari = grupla(hakedisKayitlari, (h) => h.ortak_kodu);
export const projeAySatirlari = grupla(hakedisKayitlari, (h) => `${projesi(h.ortak_kodu)}|${h.ay}`);
export const ortakAylari = grupla(aylikOzetler.ortaklar, (a) => a.ortak_kodu);
export const altOrtaklar = grupla(
  ortaklar.filter((o) => o.ust_ortak_kodu !== null),
  (o) => o.ust_ortak_kodu ?? '',
);

export function ortakAyi(ortakKodu: string, ay: string): OrtakAyKaydi | undefined {
  return ortakAylari.get(ortakKodu)?.find((a) => a.ay === ay);
}

export function projeOrtaklari(proje: Proje): Sema<'Ortak'>[] {
  return ortaklar.filter((o) => o.proje === proje);
}

/** Dosyadaki eksik alanları ekler ve sözleşmedeki satırı kurar. */
export function hakedisSatiri(kayit: HakedisKaydi): Sema<'HakedisSatiri'> {
  const ortak = ortakHaritasi.get(kayit.ortak_kodu);
  const musteri = musteriHaritasi.get(kayit.musteri_kodu);
  return {
    ...kayit,
    // Yürürlükteki örnek kurallarda ödeme takvimi yoktur. Satırlar ay sonunda ödenir.
    odeme_plani: null,
    ortak_adi: ortak?.ad ?? kayit.ortak_kodu,
    proje: projesi(kayit.ortak_kodu),
    musteri_adi: musteri?.ad ?? kayit.musteri_kodu,
    kural_surumu: meta.kural_surumu,
    iz: kayit.iz.map((adim, i) => ({
      sira: i + 1,
      blok: adim.blok,
      kural_surumu: adim.blok === 'olay' ? null : meta.kural_surumu,
      girdi: adim.girdi,
      sonuc: adim.sonuc,
      aciklama: adim.aciklama,
    })),
  };
}

/** Kayıttan `proje` alanını çıkarır. Sözleşmede bu alan yoktur. */
export function projesiz<T extends { proje: Proje }>(kayit: T): Omit<T, 'proje'> {
  const { proje: _proje, ...geri } = kayit;
  void _proje;
  return geri;
}
