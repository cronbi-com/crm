/**
 * antd temaları. Bütün değerler tokenlar.ts dosyasından gelir.
 * antd varsayılanları tasarım kararı sayılmaz.
 */
import { theme, type MappingAlgorithm, type ThemeConfig } from 'antd';
import { antdParcaRenkleri, antdRenkTokenlari } from './antdRenkleri';
import { odakTemaAyarlari } from './odak';
import {
  bolgeAdi,
  bosluk,
  dokunma,
  durumRenkleri,
  golgeler,
  hareket,
  markaliRenkler,
  yaricap,
  yazi,
  type BolgeAdi,
  type DurumRenkleri,
  type MarkaKimligi,
  type RenkSeti,
  type TemaModu,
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

type Golge = (typeof golgeler)[keyof typeof golgeler];

function temaTokenlari(
  renkler: RenkSeti,
  durumlar: DurumRenkleri,
  golge: Golge,
): ThemeConfig['token'] {
  // Bütün eğriler varsayılan eğridir. Güçlü eğri bugün hiçbir ekranda kullanılmaz (HAREKET.md).
  const { varsayilan } = hareket.egri;
  return {
    // Renkler. Kullanılan parçaların okuduğu her renk tokenı açıkça eşlenir (antdRenkleri.ts).
    ...antdRenkTokenlari(renkler, durumlar, golge),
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
    motionEaseInOutCirc: varsayilan,
    motionEaseOutCirc: varsayilan,
    motionEaseOutBack: varsayilan,
    motionEaseInBack: varsayilan,
    motionEaseInQuint: varsayilan,
    motionEaseOutQuint: varsayilan,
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

function temaKur(
  algoritma: Algoritma,
  renkler: RenkSeti,
  durumlar: DurumRenkleri,
  golge: Golge,
): ThemeConfig {
  const tema: ThemeConfig = {
    algorithm: [algoritma, tokenRenkleriniKoru],
    token: temaTokenlari(renkler, durumlar, golge),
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
      // Renk okuyan parça tokenları: seçim listesi, onay kutusu, anahtar ve ipucu.
      ...antdParcaRenkleri(renkler, durumlar),
      // Form: iki alan arası tek ölçüdür. Etiket kendi alanına yakın durur.
      Form: {
        itemMarginBottom: bosluk.b4,
        verticalLabelPadding: `0 0 ${bosluk.b1}px`,
      },
      // Sekme başparmağı orta sürede kayar. antd varsayılanı yavaş süredir.
      Tabs: { motionDurationSlow: ms(hareket.sure.ortaAcilis) },
    },
  };
  return derinBirlestir(tema, odakTemaAyarlari);
}

/** Koyu zeminli bölgeler antd koyu algoritmasını kullanır. Renkler yine tokenlardan gelir. */
const KOYU_ZEMINLI: readonly BolgeAdi[] = ['koyu', 'karanlik', 'karanlikKoyu'];

/** Bir bölgenin antd teması. Renkler ve gölgeler bölgenin tokenlarıdır. */
function bolgeTemasi(marka: MarkaKimligi, bolge: BolgeAdi): ThemeConfig {
  const algoritma = KOYU_ZEMINLI.includes(bolge) ? theme.darkAlgorithm : theme.defaultAlgorithm;
  const mod = bolge === 'karanlik' || bolge === 'karanlikKoyu' ? 'karanlik' : 'aydinlik';
  return temaKur(algoritma, markaliRenkler(marka)[bolge], durumRenkleri[bolge], golgeler[mod]);
}

/** Sayfa teması. Aydınlık temada açık, karanlık temada karanlık renk setini kullanır. */
export function sayfaTemasi(marka: MarkaKimligi, mod: TemaModu): ThemeConfig {
  return bolgeTemasi(marka, bolgeAdi(mod, false));
}

/** Açık sayfa teması. */
export function acikTema(marka: MarkaKimligi): ThemeConfig {
  return sayfaTemasi(marka, 'aydinlik');
}

/** Karanlık sayfa teması. */
export function karanlikTema(marka: MarkaKimligi): ThemeConfig {
  return sayfaTemasi(marka, 'karanlik');
}

/**
 * Koyu bölüm teması. KoyuBolum iç içe ConfigProvider ile kullanır.
 * Karanlık temada bölüm yükseltilmiş yüzeydir ve kendi renk setini kullanır.
 */
export function koyuTema(marka: MarkaKimligi, mod: TemaModu = 'aydinlik'): ThemeConfig {
  return bolgeTemasi(marka, bolgeAdi(mod, true));
}
