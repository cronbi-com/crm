/**
 * Örnek veri dosyalarının tipleri.
 *
 * Dosyalar `npm run fixtur:uret` ile üretilir. Çoğu kayıt sözleşmedeki şemanın aynısıdır.
 * Bazı kayıtlar dosya küçük kalsın diye eksik alanla yazılır. İşleyiciler eksik alanları ekler.
 */
import type { components } from '../tipler';

export type Sema<Ad extends keyof components['schemas']> = components['schemas'][Ad];
export type Rol = Sema<'Rol'>;
/**
 * Örnek sunucunun projeleri. Sözleşmede proje kodu serbesttir: küçük harf, rakam ve tire.
 * `istoc` ve `segika` dolu örnek veriyle gelir. `canli` üçüncü örnek projedir ve verisi boştur.
 * Üçüncü proje, frontend'in iki koda bağlı olmadığını sınar.
 */
export const ORNEK_PROJELER = ['istoc', 'segika', 'canli'] as const;
export type Proje = (typeof ORNEK_PROJELER)[number];

/** Projelerin ekranda yazan adları. Oturum yanıtı adı `proje_adi` alanında taşır. */
export const PROJE_ADLARI: Readonly<Record<Proje, string>> = {
  istoc: 'iStoc',
  segika: 'Segika',
  canli: 'Canlı Deneme',
};

/** Metin örnek projelerden birinin koduysa o kodu verir. Değilse `null` döner. */
export function ornekProjeMi(deger: string): Proje | null {
  return ORNEK_PROJELER.find((proje) => proje === deger) ?? null;
}

type ProjeAlani = { proje: Proje };

export type IzKaydi = Omit<Sema<'IzAdimi'>, 'sira' | 'kural_surumu'>;
export type HakedisKaydi = Omit<
  Sema<'HakedisSatiri'>,
  'ortak_adi' | 'proje' | 'musteri_adi' | 'kural_surumu' | 'iz' | 'odeme_plani'
> & { iz: IzKaydi[] };
/** Dosyada olmayan alanları işleyici ekler. */
export type MusteriKaydi = Omit<
  Sema<'Musteri'>,
  'toplam_hakedis' | 'toplam_odeme' | 'tanistirma_bitis_tarihi'
>;
/** Takip süresini işleyici tanıştıranın türünden ekler. */
export type BaglantiKaydi = Omit<Sema<'Baglanti'>, 'takip_suresi'>;
export type MusteriOdemesiKaydi = Omit<Sema<'MusteriOdemesi'>, 'ay'>;
export type OrtakAyKaydi = {
  ortak_kodu: string;
  ay: string;
  toplam_hakedis: number;
  satir_sayisi: number;
  tahsilat: number;
  katki: Sema<'Katki'> | null;
  kota_seviyesi: number | null;
  oran: number | null;
  sonraki_seviye_kalan: number | null;
  sonraki_oran: number | null;
  odeme_tarihi: string;
};
export type ProjeAyKaydi = {
  proje: Proje;
  ay: string;
  tahsilat: number;
  nakit_hakedis: number;
  kadrolu_maas: number;
  kadrolu_prim: number;
  ortaklara_odenecek: number;
  sirkete_kalan: number;
};
export type AylikOzetler = {
  ortaklar: OrtakAyKaydi[];
  projeler: ProjeAyKaydi[];
  proje_toplamlari: Array<Record<string, number | string>>;
  ortak_toplamlari: Array<{
    ortak_kodu: string;
    nakit_hakedis: number;
    k1_ilk_12_ay: boolean | null;
    prim: number | null;
    ucretsiz_ay: number | null;
  }>;
};
export type Meta = { kaynak: string; bugun: string; bu_ay: string; kural_surumu: number };
export type OrtakTuruKaydi = Omit<Sema<'OrtakTuru'>, 'ortak_sayisi'>;
export type KuralSetiKaydi = Sema<'KuralSeti'> & ProjeAlani;
export type KararKaydi = Sema<'Karar'> & ProjeAlani;
export type SenaryoKaydi = Sema<'Senaryo'>;
export type KarlilikKaydi = Sema<'KarlilikSatiri'> & ProjeAlani;
export type AyKapanisiKaydi = Sema<'AyKapanisi'> & ProjeAlani;
