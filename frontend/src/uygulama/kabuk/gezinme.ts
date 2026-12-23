import { CRM_KIPI } from '@/baglanti/kip';
import { yonetimRoluMu, type Rol } from '@/baglanti/oturum';
import { adresGorunurMu } from '@/ozellik/giris/rolGezinmesi';
import { adresBul } from '@/uygulama/adresler';

/**
 * Telefon ve masaüstü kabuğunun ortak gezinme modeli.
 *
 * Yollar yalnız `adresler.ts` tablosundan okunur.
 * Etiket anahtarları açık yazılır. Böylece çeviri denetimi her anahtarı görür.
 * Menü yalnız rolün görebileceği adresleri gösterir. Bu bir kolaylıktır.
 * Yetkiyi sunucu denetler. Rol listesi `src/ozellik/giris/rolGezinmesi.ts` dosyasındadır.
 */

export type Cevirmen = (anahtar: string) => string;

export interface GezinmeOgesi {
  /** Adres tablosundaki kimlik. */
  kimlik: string;
  /** Açılacak yol. */
  yol: string;
  etiket: string;
}

/** Menü öğesinin yanındaki sayaç. Örneğin okunmamış bildirim sayısı. */
export interface MenuSayaci {
  /** Görünen sayı. Ekran okuyucuya okunmaz. */
  metin: string;
  /** Bağlantının erişilebilir adı. Örnek: "Bildirimler, 3 okunmamış". */
  erisilebilirAd: string;
}

/** Sayacı olan menü öğesi: "Bildirimler". */
export const BILDIRIM_KIMLIGI = 'crm-bildirimler';

export interface TelefonSekmesi {
  kimlik: string;
  /** `null` ise sekme "Daha fazla" listesini açar. */
  yol: string | null;
  etiket: string;
}

export interface SatisGrubu {
  kimlik: 'satis' | 'destek' | 'satis-ayarlari';
  baslik: string;
  ogeler: GezinmeOgesi[];
}

/** Yalnız satış yapan kullanıcıda telefonun alt sekmeleri. En çok kullanılan üç liste. */
const TELEFON_SATIS_SEKMELERI = new Set(['crm-adaylar', 'crm-firsatlar', 'crm-gorevler']);
const DESTEK_KIMLIKLERI = new Set(['crm-destek', 'crm-destek-rapor', 'crm-destek-hazir-yanitlar']);
const SATIS_AYAR_KIMLIKLERI = new Set([
  'crm-eposta-ayarlari',
  'crm-ozel-alanlar',
  'crm-urunler',
  'crm-kullanicilar',
  'crm-denetim-kaydi',
  'crm-abonelik',
  'crm-baglantilar',
]);

export interface GezinmeModeli {
  telefonSekmeleri: TelefonSekmesi[];
  dahaFazla: GezinmeOgesi[];
  masaustuAna: GezinmeOgesi[];
  /** Satış takibi (CRM) sayfaları: adaylar, fırsatlar, kişiler, kurumlar ve görevler. */
  satis: GezinmeOgesi[];
  /**
   * Satış sayfalarının menüdeki grupları: satış takibi, müşteri desteği ve satış ayarları.
   * Boş grup listede yer almaz. Uzun menü böylece okunur parçalara ayrılır.
   */
  satisGruplari: SatisGrubu[];
  yonetim: GezinmeOgesi[];
  genel: GezinmeOgesi[];
}

export const DAHA_FAZLA_KIMLIGI = 'daha-fazla';

/** Yönetim grubunu görenler: Sahip, Muhasebe ve Operasyon. */
export function personelMi(rol: Rol): boolean {
  return yonetimRoluMu(rol);
}

export function rolAdi(rol: Rol, t: Cevirmen): string {
  if (CRM_KIPI) return rol === 'sahip' ? t('ortak:roller.yonetici') : t('ortak:roller.satisEkibi');
  switch (rol) {
    case 'sahip':
      return t('ortak:roller.sahip');
    case 'muhasebe':
      return t('ortak:roller.muhasebe');
    case 'operasyon':
      return t('ortak:roller.operasyon');
    case 'ag-lideri':
      return t('ortak:roller.agLideri');
    case 'ortak':
      return t('ortak:roller.ortak');
  }
}

/** Kimlikten yolu bulur. `$ay` parametresini seçili ayla doldurur. */
function yolBul(kimlik: string, ay: string): string {
  const adres = adresBul(kimlik);
  if (!adres) {
    throw new Error(`Adres tablosunda "${kimlik}" yok.`);
  }
  return adres.yol.replace('$ay', ay);
}

function oge(kimlik: string, etiket: string, ay: string): GezinmeOgesi {
  return { kimlik, yol: yolBul(kimlik, ay), etiket };
}

/** `yalnizSatis`: hakediş ortağı kaydı olmayan satışçı. Kazanç ekranları menüde yer almaz. */
export function gezinmeModeli(
  rol: Rol,
  t: Cevirmen,
  ay: string,
  yalnizSatis = false,
): GezinmeModeli {
  const bugun = oge('bugun', t('ortak:gezinme.bugun'), ay);
  const hakedis = oge('hakedis-aylar', t('ortak:gezinme.hakedis'), ay);
  const musteriler = oge('musteriler', t('ortak:gezinme.musteriler'), ay);
  const baglantilar = oge('baglantilar', t('ortak:gezinme.baglantilar'), ay);
  const odemeler = oge('odemeler', t('ortak:gezinme.odemeler'), ay);
  const belgeler = oge('belgeler', t('ortak:gezinme.belgeler'), ay);

  const gorunur = <T extends { kimlik: string }>(ogeler: T[]): T[] =>
    ogeler.filter((o) => adresGorunurMu(rol, o.kimlik, yalnizSatis));
  const ag = gorunur([oge('ag', t('ortak:gezinme.ag'), ay)]);

  const yonetim = personelMi(rol)
    ? gorunur([
        oge('yonetim-kararlar', t('ortak:gezinme.yonetimKararlar'), ay),
        oge('yonetim-ay-kapanisi', t('ortak:gezinme.yonetimAyKapanisi'), ay),
        oge('yonetim-odemeler', t('ortak:gezinme.yonetimOdemeler'), ay),
        oge('yonetim-vergi', t('ortak:gezinme.yonetimVergi'), ay),
        oge('yonetim-ortaklar', t('ortak:gezinme.yonetimOrtaklar'), ay),
        oge('yonetim-turler', t('ortak:gezinme.yonetimTurler'), ay),
        oge('yonetim-senaryolar', t('ortak:gezinme.yonetimSenaryolar'), ay),
        oge('yonetim-karlilik', t('ortak:gezinme.yonetimKarlilik'), ay),
      ])
    : [];

  const satis = gorunur([
    oge('crm-adaylar', t('ortak:gezinme.crmAdaylar'), ay),
    oge('crm-firsatlar', t('ortak:gezinme.crmFirsatlar'), ay),
    oge('crm-kisiler', t('ortak:gezinme.crmKisiler'), ay),
    oge('crm-kurumlar', t('ortak:gezinme.crmKurumlar'), ay),
    oge('crm-gorevler', t('ortak:gezinme.crmGorevler'), ay),
    oge(BILDIRIM_KIMLIGI, t('ortak:gezinme.crmBildirimler'), ay),
    oge('crm-destek', t('ortak:gezinme.crmDestek'), ay),
    oge('crm-destek-rapor', t('ortak:gezinme.crmDestekRapor'), ay),
    oge('crm-destek-hazir-yanitlar', t('ortak:gezinme.crmHazirYanitlar'), ay),
    oge('crm-raporlar', t('ortak:gezinme.crmRaporlar'), ay),
    oge('crm-ara', t('ortak:gezinme.crmAra'), ay),
    oge('crm-eposta-ayarlari', t('ortak:gezinme.crmEpostaAyarlari'), ay),
    oge('crm-ozel-alanlar', t('ortak:gezinme.crmOzelAlanlar'), ay),
    oge('crm-urunler', t('ortak:gezinme.crmUrunler'), ay),
    oge('crm-kullanicilar', t('ortak:gezinme.crmKullanicilar'), ay),
    oge('crm-denetim-kaydi', t('ortak:gezinme.crmDenetimKaydi'), ay),
    oge('crm-abonelik', t('ortak:gezinme.crmAbonelik'), ay),
    oge('crm-baglantilar', t('ortak:gezinme.crmBaglantilar'), ay),
  ]);

  const destekOgeleri = satis.filter((o) => DESTEK_KIMLIKLERI.has(o.kimlik));
  const ayarOgeleri = satis.filter((o) => SATIS_AYAR_KIMLIKLERI.has(o.kimlik));
  const takipOgeleri = satis.filter(
    (o) => !DESTEK_KIMLIKLERI.has(o.kimlik) && !SATIS_AYAR_KIMLIKLERI.has(o.kimlik),
  );
  const satisGruplari: SatisGrubu[] = [
    { kimlik: 'satis' as const, baslik: t('ortak:kabuk.satisGrubu'), ogeler: takipOgeleri },
    { kimlik: 'destek' as const, baslik: t('ortak:kabuk.destekGrubu'), ogeler: destekOgeleri },
    {
      kimlik: 'satis-ayarlari' as const,
      baslik: t('ortak:kabuk.satisAyarGrubu'),
      ogeler: ayarOgeleri,
    },
  ].filter((grup) => grup.ogeler.length > 0);

  const genel = gorunur([
    oge('asistan', t('ortak:gezinme.asistan'), ay),
    oge('yardim', t('ortak:gezinme.yardim'), ay),
    oge('profil', t('ortak:gezinme.profil'), ay),
  ]);

  // Ağı görmeyen rolde telefonun üçüncü sekmesi "Ödemeler" olur.
  const ucuncuSekme: GezinmeOgesi | undefined = ag[0]
    ? oge('ag', t('ortak:gezinme.agim'), ay)
    : gorunur([odemeler])[0];
  const isler = gorunur([musteriler, baglantilar, odemeler, belgeler]);

  const altSekmeler =
    CRM_KIPI || yalnizSatis
      ? satis.filter((o) => TELEFON_SATIS_SEKMELERI.has(o.kimlik))
      : [bugun, hakedis, ...(ucuncuSekme ? [ucuncuSekme] : [])];

  return {
    telefonSekmeleri: [
      ...altSekmeler,
      { kimlik: DAHA_FAZLA_KIMLIGI, yol: null, etiket: t('ortak:kabuk.dahaFazla') },
    ],
    dahaFazla: [
      ...isler.filter((o) => o.kimlik !== ucuncuSekme?.kimlik),
      ...satis,
      ...yonetim,
      ...genel,
    ],
    masaustuAna: [...gorunur([bugun, hakedis]), ...ag, ...isler],
    satis,
    satisGruplari,
    yonetim,
    genel,
  };
}
