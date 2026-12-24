/**
 * Ant Design renk tokenlarının eşlemesi.
 *
 * antd her renk tokenını bir tohum renkten kendisi türetir. Türetilen renk bizim kontrast
 * denetimimizden geçmez. Örneğin seçim kutusunun oku (`colorTextQuaternary`) 1,83:1 kalır.
 * Bu yüzden kullandığımız parçaların okuduğu her renk tokenı burada açıkça eşlenir.
 * Her değer `tokenlar.ts` içindeki bir tokendır. Burada renk kodu yazılmaz.
 *
 * `antdRenkleri.test.tsx` kullanılan parçaları çizer ve okudukları tokenları antd'den öğrenir.
 * Eşlenmemiş bir renk tokenı okunursa test durur.
 */
import type { DurumRengi, DurumRenkleri, RenkSeti } from './tokenlar';

type Golge = Record<'yuzey' | 'acilir' | 'cizgi' | 'mikro', string>;
/**
 * antd token adı ve rengi. Bazı tokenlar antd'nin açık tipinde yoktur ama parçalar onları okur
 * (örneğin `boxShadowCard`). antd tema ayarındaki her adı türetilen tokenın yerine koyar.
 */
type Tokenlar = Record<string, string>;

/** Ad bir renk tokenı mı? Renk, dolgu, kenar rengi ve gölge tokenları renk taşır. */
export function renkTokeniMi(ad: string): boolean {
  return /^(color|boxShadow|dropShadow|controlItemBg|controlOutline$|controlTmpOutline$)/.test(ad);
}

/**
 * Bilerek antd'ye bırakılan renk tokenları ve gerekçeleri.
 * Bunlar ekranda bizim renklerimizden türer ya da görünen bir işaret değildir.
 */
export const ANTDYE_BIRAKILAN: Record<string, string> = {
  boxShadowTabsOverflowLeft:
    'Sekmeler taşınca kenarda beliren iç gölge. Bizde sekmeler taşmaz, seçim kutusuna döner.',
  boxShadowTabsOverflowRight:
    'Sekmeler taşınca kenarda beliren iç gölge. Bizde sekmeler taşmaz, seçim kutusuna döner.',
  boxShadowTabsOverflowTop: 'Dikey sekmelerin taşma gölgesi. Üründe dikey sekme yoktur.',
  boxShadowTabsOverflowBottom: 'Dikey sekmelerin taşma gölgesi. Üründe dikey sekme yoktur.',
  dropShadowPopover:
    'İpucu okunun gölge süzgeci. Okun rengi ipucu zeminidir, gölge yalnız derinlik verir.',
};

/** Bir durumun (uyarı, bilgi, başarı, hata) antd tokenları. `Ad` örneğin "Error" olur. */
function durumTokenlari(ad: 'Error' | 'Warning' | 'Success' | 'Info', renk: DurumRengi): Tokenlar {
  const anahtar = (son: string) => `color${ad}${son}`;
  return {
    [anahtar('')]: renk.ikon,
    [anahtar('Hover')]: renk.ikon,
    [anahtar('Active')]: renk.ikon,
    [anahtar('Bg')]: renk.zemin,
    [anahtar('BgHover')]: renk.zemin,
    [anahtar('BgActive')]: renk.zemin,
    [anahtar('BgFilledHover')]: renk.zemin,
    [anahtar('Border')]: renk.ikon,
    [anahtar('BorderHover')]: renk.ikon,
    [anahtar('Text')]: renk.metin,
    [anahtar('TextHover')]: renk.metin,
    [anahtar('TextActive')]: renk.metin,
    // Girdinin sonundaki durum simgesi.
    [anahtar('Affix')]: renk.ikon,
  };
}

/** Bir renk bölgesinin antd renk tokenları. Her değer bölgenin bir tokenıdır. */
export function antdRenkTokenlari(
  renkler: RenkSeti,
  durumlar: DurumRenkleri,
  golge: Golge,
): Tokenlar {
  return {
    // Metin düzeyleri.
    colorText: renkler.metin,
    colorTextSecondary: renkler.metinIkincil,
    colorTextTertiary: renkler.metinIkincil,
    // antd bu rengi simgeler için kullanır: seçim kutusunun oku, tarih simgesi, kapalı anahtar.
    // Metin değil işarettir. Kenar rengi yüzeyde en az 3:1 kontrast verir.
    colorTextQuaternary: renkler.kenar,
    colorTextDescription: renkler.metinIkincil,
    colorTextHeading: renkler.baslik,
    colorTextLabel: renkler.metinIkincil,
    colorTextPlaceholder: renkler.metinIkincil,
    colorTextDisabled: renkler.devreDisiMetin,
    colorTextLightSolid: renkler.birincilUstuMetin,
    // Ana yüzeyin üstündeki işaret: onay işareti, dönen simge. Karanlık sayfada beyaz kalmaz.
    colorWhite: renkler.birincilUstuMetin,
    colorIcon: renkler.metinIkincil,
    colorIconHover: renkler.metin,
    // Yüzeyler.
    colorBgLayout: renkler.zemin,
    colorBgContainer: renkler.yuzey,
    colorBgElevated: renkler.yuzey,
    colorBgContainerDisabled: renkler.yuzeyIkincil,
    colorBgTextHover: renkler.yuzeyIkincil,
    colorBgTextActive: renkler.ayirici,
    colorBgSolid: renkler.birincil,
    colorBgSolidHover: renkler.birincilUzerinde,
    colorBgSolidActive: renkler.birincilUzerinde,
    colorBgSpotlight: renkler.ipucuZemin,
    colorBgMask: renkler.ortu,
    colorBorderBg: renkler.yuzey,
    // Dolgular. antd bunları saydam türetir. Bizde opak yüzey tonlarıdır.
    colorFill: renkler.ayirici,
    colorFillSecondary: renkler.yuzeyIkincil,
    colorFillTertiary: renkler.yuzeyIkincil,
    colorFillQuaternary: renkler.yuzeyIkincil,
    colorFillAlter: renkler.yuzeyIkincil,
    // Kenarlar ve ayırıcılar.
    colorBorder: renkler.kenar,
    colorBorderSecondary: renkler.ayirici,
    colorBorderDisabled: renkler.ayirici,
    colorSplit: renkler.ayirici,
    // Ana renk ailesi.
    colorPrimary: renkler.birincil,
    colorPrimaryHover: renkler.birincilUzerinde,
    colorPrimaryActive: renkler.birincilUzerinde,
    colorPrimaryBorder: renkler.kenar,
    colorPrimaryBorderHover: renkler.kenar,
    colorPrimaryText: renkler.metin,
    colorPrimaryTextHover: renkler.metin,
    colorPrimaryTextActive: renkler.metin,
    // Seçili öğenin zemini bilgi tonudur. Yazısı bilgi metnidir (Select parça tokenı).
    colorPrimaryBg: durumlar.bilgi.zemin,
    colorPrimaryBgHover: durumlar.bilgi.zemin,
    controlItemBgHover: renkler.yuzeyIkincil,
    controlItemBgActive: durumlar.bilgi.zemin,
    controlItemBgActiveHover: durumlar.bilgi.zemin,
    controlItemBgActiveDisabled: renkler.yuzeyIkincil,
    // Bağlantı.
    colorLink: renkler.baglanti,
    colorLinkHover: renkler.baglanti,
    colorLinkActive: renkler.baglanti,
    // Durumlar.
    ...durumTokenlari('Error', durumlar.hata),
    ...durumTokenlari('Warning', durumlar.uyari),
    ...durumTokenlari('Success', durumlar.basari),
    ...durumTokenlari('Info', durumlar.bilgi),
    // Gölgeler.
    boxShadow: golge.acilir,
    boxShadowSecondary: golge.acilir,
    boxShadowTertiary: golge.mikro,
    boxShadowCard: golge.yuzey,
    boxShadowDrawerLeft: golge.acilir,
    boxShadowDrawerRight: golge.acilir,
    boxShadowDrawerUp: golge.acilir,
    boxShadowDrawerDown: golge.acilir,
    boxShadowPopoverArrow: golge.mikro,
  };
}

/**
 * Renk okuyan parça tokenları. antd bunları parçaya özel adlarla okur.
 * Seçim listesi katalogdaki MarkaliSecim ile aynı durumları gösterir:
 * üzerinde durulan seçenek ikincil yüzeydedir, seçili seçenek bilgi tonundadır.
 */
export function antdParcaRenkleri(renkler: RenkSeti, durumlar: DurumRenkleri) {
  return {
    Select: {
      optionActiveBg: renkler.yuzeyIkincil,
      optionSelectedBg: durumlar.bilgi.zemin,
      optionSelectedColor: durumlar.bilgi.metin,
      selectorBg: renkler.yuzey,
      clearBg: renkler.yuzey,
    },
    /*
     * Ana yüzeyin üstündeki işaretler. antd bunları her temada beyaz çizer.
     * Karanlık sayfada ana yüzey kâğıt rengidir, beyaz işaret orada görünmez.
     * İşaret bölgenin "ana düğme üstü metin" rengini alır.
     */
    Checkbox: { colorWhite: renkler.birincilUstuMetin },
    Radio: { colorWhite: renkler.birincilUstuMetin },
    Switch: {
      handleBg: renkler.birincilUstuMetin,
      // Kapalı yol kenar rengindedir. Topuz yolun üstünde en az 3:1 kontrast verir.
      colorTextQuaternary: renkler.kenar,
      colorTextTertiary: renkler.kenar,
    },
    Tooltip: { colorTextLightSolid: renkler.ipucuMetin },
  };
}
