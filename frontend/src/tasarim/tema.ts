/**
 * antd temaları. Bütün değerler tokenlar.ts dosyasından gelir.
 * antd varsayılanları tasarım kararı sayılmaz.
 */
import { theme, type MappingAlgorithm, type ThemeConfig } from 'antd';
import { odakTemaAyarlari } from './odak';
import {
  acikDurumRenkleri,
  dokunma,
  hareket,
  koyuDurumRenkleri,
  markaliRenkler,
  yaricap,
  yazi,
  type DurumRenkleri,
  type MarkaKimligi,
  type RenkSeti,
} from './tokenlar';

type Nesne = Record<string, unknown>;

function nesneMi(deger: unknown): deger is Nesne {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

/** İki düz nesneyi derin birleştirir. Kaynakları değiştirmez. İkinci nesne kazanır. */
export function derinBirlestir<T extends object>(taban: T, ek: object): T {
  const sonuc: Nesne = { ...(taban as Nesne) };
  for (const [anahtar, deger] of Object.entries(ek)) {
    const mevcut = sonuc[anahtar];
    sonuc[anahtar] = nesneMi(mevcut) && nesneMi(deger) ? derinBirlestir(mevcut, deger) : deger;
  }
  return sonuc as T;
}

const ms = (deger: number): string => `${deger}ms`;

function temaTokenlari(renkler: RenkSeti, durumlar: DurumRenkleri): ThemeConfig['token'] {
  const { varsayilan, guclu } = hareket.egri;
  return {
    // Renk
    colorText: renkler.metin,
    colorTextSecondary: renkler.metinIkincil,
    colorTextTertiary: renkler.metinIkincil,
    colorTextHeading: renkler.baslik,
    colorTextDisabled: renkler.devreDisiMetin,
    colorTextPlaceholder: renkler.metinIkincil,
    colorTextLightSolid: renkler.birincilUstuMetin,
    colorBgLayout: renkler.zemin,
    colorBgContainer: renkler.yuzey,
    colorBgElevated: renkler.yuzey,
    colorFillSecondary: renkler.yuzeyIkincil,
    colorPrimary: renkler.birincil,
    colorPrimaryHover: renkler.birincilUzerinde,
    colorPrimaryActive: renkler.birincilUzerinde,
    colorBorder: renkler.kenar,
    colorBorderSecondary: renkler.ayirici,
    colorSplit: renkler.ayirici,
    colorLink: renkler.baglanti,
    colorLinkHover: renkler.baglanti,
    colorLinkActive: renkler.baglanti,
    // Durum
    colorInfo: durumlar.bilgi.ikon,
    colorInfoBg: durumlar.bilgi.zemin,
    colorInfoText: durumlar.bilgi.metin,
    colorWarning: durumlar.uyari.ikon,
    colorWarningBg: durumlar.uyari.zemin,
    colorWarningText: durumlar.uyari.metin,
    colorSuccess: durumlar.basari.ikon,
    colorSuccessBg: durumlar.basari.zemin,
    colorSuccessText: durumlar.basari.metin,
    colorError: durumlar.hata.ikon,
    colorErrorBg: durumlar.hata.zemin,
    colorErrorText: durumlar.hata.metin,
    // Yazı. Okunur metin en az 14 piksel.
    fontFamily: yazi.aile,
    fontFamilyCode: yazi.aileKod,
    fontSize: yazi.boyut.govde,
    fontSizeSM: yazi.boyut.taban,
    fontSizeLG: yazi.boyut.buyuk,
    fontSizeXL: yazi.boyut.baslik3,
    fontSizeHeading1: yazi.boyut.baslik1,
    fontSizeHeading2: yazi.boyut.baslik2,
    fontSizeHeading3: yazi.boyut.baslik3,
    fontSizeHeading4: yazi.boyut.buyuk,
    fontSizeHeading5: yazi.boyut.govde,
    lineHeight: yazi.satirYuksekligi.govde,
    fontWeightStrong: yazi.agirlik.kalin,
    // Biçim
    borderRadius: yaricap.orta,
    borderRadiusSM: yaricap.kucuk,
    borderRadiusXS: yaricap.kucuk,
    borderRadiusLG: yaricap.buyuk,
    controlHeight: dokunma.kontrolYuksekligi,
    controlHeightLG: dokunma.alanKaba,
    // Hareket. Bütün eğriler token eğrisidir.
    motionEaseInOut: varsayilan,
    motionEaseOut: varsayilan,
    motionEaseInOutCirc: guclu,
    motionEaseOutCirc: guclu,
    motionEaseOutBack: varsayilan,
    motionEaseInBack: varsayilan,
    motionEaseInQuint: guclu,
    motionEaseOutQuint: guclu,
    motionDurationFast: ms(hareket.sure.kisaAcilis),
    motionDurationMid: ms(hareket.sure.ortaAcilis),
    motionDurationSlow: ms(hareket.sure.uzunAcilis),
  };
}

type Algoritma = MappingAlgorithm;

/**
 * antd tohum renklerini algoritmadan geçirir. Koyu algoritma ana rengi koyulaştırır.
 * Bu algoritma son adımda token renklerini geri yazar.
 * Böylece ekranda kontrast denetiminden geçen renk görünür.
 */
export const tokenRenkleriniKoru: Algoritma = (tohum, harita) => {
  const temel = harita ?? theme.defaultAlgorithm(tohum);
  return {
    ...temel,
    colorPrimary: tohum.colorPrimary,
    colorInfo: tohum.colorInfo,
    colorWarning: tohum.colorWarning,
    colorSuccess: tohum.colorSuccess,
    colorError: tohum.colorError,
    colorLink: tohum.colorLink,
  };
};

function temaKur(algoritma: Algoritma, renkler: RenkSeti, durumlar: DurumRenkleri): ThemeConfig {
  const tema: ThemeConfig = {
    algorithm: [algoritma, tokenRenkleriniKoru],
    token: temaTokenlari(renkler, durumlar),
    components: {
      /*
       * Segmented bir düğme grubudur. Grubun zemini belirgin bir yüzeydir.
       * Seçili düğme mürekkep dolgulu bir başparmaktır. Seçim değişince başparmak yeni düğmeye kayar.
       * Köşe yalnız grubun başında ve sonunda yuvarlaktır. Ortadaki düğmeler ve başparmak köşesizdir.
       * Grup taşanı kırpar, bu yüzden uçtaki düğme grubun köşesini alır. Ayrıntı: sekmeler.css.
       */
      Segmented: {
        trackBg: renkler.yuzeyIkincil,
        trackPadding: 0,
        itemColor: renkler.metin,
        itemHoverColor: renkler.baslik,
        itemHoverBg: renkler.ayirici,
        itemActiveBg: renkler.ayirici,
        itemSelectedBg: renkler.birincil,
        itemSelectedColor: renkler.birincilUstuMetin,
        borderRadius: yaricap.orta,
        borderRadiusSM: 0,
        borderRadiusLG: yaricap.orta,
        borderRadiusXS: 0,
        motionDurationSlow: ms(hareket.sure.ortaAcilis),
        motionEaseInOut: hareket.egri.varsayilan,
      },
    },
  };
  return derinBirlestir(tema, odakTemaAyarlari);
}

/** Açık sayfa teması. */
export function acikTema(marka: MarkaKimligi): ThemeConfig {
  return temaKur(theme.defaultAlgorithm, markaliRenkler(marka).acik, acikDurumRenkleri);
}

/** Koyu bölüm teması. KoyuBolum iç içe ConfigProvider ile kullanır. */
export function koyuTema(marka: MarkaKimligi): ThemeConfig {
  return temaKur(theme.darkAlgorithm, markaliRenkler(marka).koyu, koyuDurumRenkleri);
}
