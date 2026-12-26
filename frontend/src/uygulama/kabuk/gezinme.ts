import type { MenuEkrani, MenuTercihi } from '@/baglanti/api/menuTercihi';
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
  /** Kısaltılmamış sayı. Cümle içinde okunur. Örnek: "1.240". */
  sayi: string;
  /** Bağlantının erişilebilir adı. Örnek: "Bildirimler, 3 okunmamış". */
  erisilebilirAd: string;
}

/** Menü sayacında yazan en büyük sayı. Daha büyüğü "99+" yazar. Rozet böylece taşmaz. */
const SAYAC_SINIRI = 99;

export function sayacMetni(deger: number, bicimle: (deger: number) => string): string {
  return deger > SAYAC_SINIRI ? `${bicimle(SAYAC_SINIRI)}+` : bicimle(deger);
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

/** Kullanıcının alt menüsü: seçebildiği ekranlar ve 2. ile 3. yerdeki ekranlar. */
export interface AltMenu {
  secenekler: (GezinmeOgesi & { kimlik: MenuEkrani })[];
  secili: readonly [MenuEkrani, MenuEkrani];
  surum: string;
}

/** Telefonda "Daha fazla" sekmesinden önce bu kadar sekme sığar. */
const TELEFON_SEKME_SAYISI = 3;
/**
 * Satış ekranlarını gören rolün telefon sekmeleri, önem sırasıyla. "Bugün" ilk sekmedir.
 * "Bugün" bu kurulumda yoksa boş kalan sekmeyi "Görevler" doldurur.
 */
const TELEFON_SATIS_SEKMELERI = ['crm-adaylar', 'crm-firsatlar', 'crm-gorevler'] as const;
/** Müşteri desteğinin telefon sekmeleri. Günü taleple başlar. */
const TELEFON_DESTEK_SEKMELERI = ['crm-destek', 'crm-gorevler', 'crm-adaylar'] as const;

function telefonSekmeKimlikleri(rol: Rol): readonly MenuEkrani[] {
  return rol === 'destek' ? TELEFON_DESTEK_SEKMELERI : TELEFON_SATIS_SEKMELERI;
}

const DESTEK_KIMLIKLERI = new Set(['crm-destek', 'crm-destek-rapor', 'crm-destek-hazir-yanitlar']);
const SATIS_AYAR_KIMLIKLERI = new Set([
  'crm-eposta-ayarlari',
  'crm-teklif-kosullari',
  'crm-otomatik-kurallar',
  'crm-yardim-kisileri',
  'crm-ozel-alanlar',
  'crm-urunler',
  'crm-kullanicilar',
  'crm-denetim-kaydi',
  'crm-abonelik',
  'crm-baglantilar',
  'crm-yapay-zeka',
]);

/** "Yapay zekâ" ayar sayfası. Menüde yalnız sistem yöneticisine görünür. */
export const YAPAY_ZEKA_KIMLIGI = 'crm-yapay-zeka';

/** Rolden bağımsız, sunucunun ayrıca verdiği izinler. */
export interface EkIzinler {
  /** Kullanıcı sistem yöneticisiyse doğrudur. Cevabı sunucu verir, rol adından çıkarılmaz. */
  yapayZekaAyari?: boolean;
  /** Hakediş ortağı kaydı olmayan satışçı. Kazanç ekranları menüde yer almaz. */
  yalnizSatis?: boolean;
}

export interface GezinmeModeli {
  telefonSekmeleri: TelefonSekmesi[];
  /** Alt menü ayarı. Seçilecek ekran yoksa ya da seçim okunamadıysa `null` olur ve ayar görünmez. */
  altMenu: AltMenu | null;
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

/** Yönetim ekibi: Sahip, Muhasebe, Operasyon ve Müşteri desteği. */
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
    case 'destek':
      return t('ortak:roller.destek');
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

/**
 * Sunucunun verdiği seçimi menünün gösterebildiği ekranlarla birleştirir.
 * Menüde olmayan ekran listede yer almaz. Örneğin destek bu kurulumda kapalı olabilir.
 * Seçilen ekran artık yoksa yerine kullanılmayan ilk hazır ekran gelir.
 */
function altMenuKur(
  tercih: MenuTercihi | null,
  menu: readonly GezinmeOgesi[],
  hazirSekmeler: readonly MenuEkrani[],
): AltMenu | null {
  if (!tercih) return null;
  const secenekler = tercih.secenekler.flatMap((kimlik) => {
    const bulunan = menu.find((o) => o.kimlik === kimlik);
    return bulunan ? [{ ...bulunan, kimlik }] : [];
  });
  const acik = secenekler.map((o) => o.kimlik);
  const hazir = [
    ...hazirSekmeler.filter((k) => acik.includes(k)),
    ...acik.filter((k) => k !== 'dashboard'),
  ];
  const bosYereGelen = (kullanilan: readonly (MenuEkrani | undefined)[]) =>
    hazir.find((k) => !kullanilan.includes(k));
  const [ilk, son] = tercih.sekmeler.map((k) => (acik.includes(k) ? k : undefined));
  const ikinci = ilk ?? bosYereGelen([son]);
  const ucuncu = son ?? bosYereGelen([ikinci]);
  // İki ekrandan başka seçenek yoksa seçilecek bir şey de yoktur.
  if (!ikinci || !ucuncu || secenekler.length < 3) return null;
  return { secenekler, secili: [ikinci, ucuncu], surum: tercih.surum };
}

export function gezinmeModeli(
  rol: Rol,
  t: Cevirmen,
  ay: string,
  ekIzinler: EkIzinler = {},
  tercih: MenuTercihi | null = null,
): GezinmeModeli {
  const yalnizSatis = ekIzinler.yalnizSatis ?? false;
  // Menünün ilk öğesi "Genel özet", ikinci öğesi "Bugün" olur. Sıra her kabukta aynıdır.
  const dashboard = oge('dashboard', t('ortak:gezinme.dashboard'), ay);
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

  const rolunSatisOgeleri = gorunur([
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
    oge('crm-teklif-kosullari', t('ortak:gezinme.crmTeklifKosullari'), ay),
    oge('crm-otomatik-kurallar', t('ortak:gezinme.crmOtomatikKurallar'), ay),
    oge('crm-yardim-kisileri', t('ortak:gezinme.crmYardimKisileri'), ay),
    oge('crm-ozel-alanlar', t('ortak:gezinme.crmOzelAlanlar'), ay),
    oge('crm-urunler', t('ortak:gezinme.crmUrunler'), ay),
    oge('crm-kullanicilar', t('ortak:gezinme.crmKullanicilar'), ay),
    oge('crm-denetim-kaydi', t('ortak:gezinme.crmDenetimKaydi'), ay),
    oge('crm-abonelik', t('ortak:gezinme.crmAbonelik'), ay),
    oge('crm-baglantilar', t('ortak:gezinme.crmBaglantilar'), ay),
  ]);
  // Bu öğe rol listesinden gelmez. Sunucu kullanıcıyı sistem yöneticisi saydıysa eklenir.
  const butunSatis = ekIzinler.yapayZekaAyari
    ? [...rolunSatisOgeleri, oge(YAPAY_ZEKA_KIMLIGI, t('ortak:gezinme.crmYapayZeka'), ay)]
    : rolunSatisOgeleri;
  // Müşteri desteğinin menüsünde destek ekranları satış ekranlarından önce gelir.
  const destekOnce = rol === 'destek';
  const satis = destekOnce
    ? [
        ...butunSatis.filter((o) => DESTEK_KIMLIKLERI.has(o.kimlik)),
        ...butunSatis.filter((o) => !DESTEK_KIMLIKLERI.has(o.kimlik)),
      ]
    : butunSatis;

  const destekOgeleri = satis.filter((o) => DESTEK_KIMLIKLERI.has(o.kimlik));
  const ayarOgeleri = satis.filter((o) => SATIS_AYAR_KIMLIKLERI.has(o.kimlik));
  const takipOgeleri = satis.filter(
    (o) => !DESTEK_KIMLIKLERI.has(o.kimlik) && !SATIS_AYAR_KIMLIKLERI.has(o.kimlik),
  );
  const takipGrubu: SatisGrubu = {
    kimlik: 'satis',
    baslik: t('ortak:kabuk.satisGrubu'),
    ogeler: takipOgeleri,
  };
  const destekGrubu: SatisGrubu = {
    kimlik: 'destek',
    baslik: t('ortak:kabuk.destekGrubu'),
    ogeler: destekOgeleri,
  };
  const satisGruplari: SatisGrubu[] = [
    ...(destekOnce ? [destekGrubu, takipGrubu] : [takipGrubu, destekGrubu]),
    {
      kimlik: 'satis-ayarlari' as const,
      baslik: t('ortak:kabuk.satisAyarGrubu'),
      ogeler: ayarOgeleri,
    },
  ].filter((grup) => grup.ogeler.length > 0);

  const genel = gorunur([
    oge('asistan', t('ortak:gezinme.asistan'), ay),
    oge('sohbet', t('ortak:gezinme.sohbet'), ay),
    oge('yardim', t('ortak:gezinme.yardim'), ay),
    oge('profil', t('ortak:gezinme.profil'), ay),
  ]);

  const isler = gorunur([musteriler, baglantilar, odemeler, belgeler]);

  // Satış ekranlarını gören rol telefonda işine "Bugün", "Adaylar" ve "Fırsatlar" ile başlar.
  // Bu ekranları görmeyen rolde sekmeler Genel özet, Bugün ve Hakediş olarak kalır.
  const anaSayfalar = gorunur([dashboard, bugun, hakedis]);
  const hazirSekmeler = telefonSekmeKimlikleri(rol);
  const satisSekmeleri = hazirSekmeler.flatMap((kimlik) =>
    satis.filter((o) => o.kimlik === kimlik),
  );
  const altMenu =
    satisSekmeleri.length > 0
      ? altMenuKur(tercih, [...anaSayfalar, ...isler, ...satis], hazirSekmeler)
      : null;
  const secilenler = altMenu
    ? altMenu.secili.flatMap((kimlik) => altMenu.secenekler.filter((o) => o.kimlik === kimlik))
    : satisSekmeleri;
  const altSekmeler = (
    satisSekmeleri.length > 0 ? [...gorunur([bugun]), ...secilenler] : anaSayfalar
  ).slice(0, TELEFON_SEKME_SAYISI);
  const sekmedekiler = new Set(altSekmeler.map((o) => o.kimlik));

  return {
    // Telefonda dört sekme sığar. Sekmeye sığmayan ana sayfalar "Daha fazla" listesinin başındadır.
    telefonSekmeleri: [
      ...altSekmeler,
      { kimlik: DAHA_FAZLA_KIMLIGI, yol: null, etiket: t('ortak:kabuk.dahaFazla') },
    ],
    altMenu,
    dahaFazla: [
      ...anaSayfalar.filter((o) => !sekmedekiler.has(o.kimlik)),
      ...ag.map((o) => ({ ...o, etiket: t('ortak:gezinme.agim') })),
      ...isler.filter((o) => !sekmedekiler.has(o.kimlik)),
      ...satis.filter((o) => !sekmedekiler.has(o.kimlik)),
      ...yonetim,
      ...genel,
    ],
    masaustuAna: [...anaSayfalar, ...ag, ...isler],
    satis,
    satisGruplari,
    yonetim,
    genel,
  };
}
