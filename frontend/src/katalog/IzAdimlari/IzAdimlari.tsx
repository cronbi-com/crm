import { ConfigProvider, Timeline } from 'antd';
import type { TimelineProps } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { bosluk } from '@/tasarim';
import stiller from './IzAdimlari.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { aiAlani, kapSinifi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export interface IzAdimi {
  /** Sunucudaki hesap bloğunun adı. Ekranda gösterilmez. */
  blok: string;
  /** Sunucunun yazdığı yalın cümle. Olduğu gibi gösterilir. */
  aciklama: string;
  kuralSurumu?: string;
}

export interface IzAdimlariOzellikleri {
  adimlar: IzAdimi[];
  baslik?: string;
  seviye?: 2 | 3;
  /**
   * "kart": sonuç adımı vurgulu bir kartta durur. Varsayılan budur.
   * "yok": sonuç adımı kartsız durur. Parça zaten bir kartın içindeyse bunu seçin.
   * Kutu içinde kutu olmaz.
   */
  yuzey?: 'kart' | 'yok';
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa parça AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/**
 * Adım numarasının dairesi. Telefonda parmakla okunacak kadar büyüktür.
 * Boyut boşluk ölçeğinden gelir: 24 + 16 = 40 piksel.
 */
const NUMARA_DAIRESI = bosluk.b5 + bosluk.b4;

/**
 * Bütün adımlar aynı daireyi kullanır. antd zaman çizgisi son adımı "etkin" sayar.
 * Etkin adımın dairesi adımlar parçasının `dotCurrentSize` değerinden gelir.
 * Bu değer de aynı tokena bağlanır. Böylece "Sonuç" adımının dairesi küçülmez.
 */
const ZAMAN_CIZGISI_TEMASI = {
  components: {
    Timeline: { dotSize: NUMARA_DAIRESI },
    Steps: { dotSize: NUMARA_DAIRESI, dotCurrentSize: NUMARA_DAIRESI },
  },
};

/**
 * Cümledeki tutarları ve oranları bulur. Örneğin "22.068 ₺" ya da "%30".
 * Yalnız görünümü vurgular. Sayıyı değiştirmez, hesap yapmaz.
 */
const TUTAR_KALIBI = /(\d{1,3}(?:\.\d{3})*(?:,\d+)?\s?₺|%\s?\d+(?:,\d+)?)/;

function tutarlariVurgula(cumle: string): ReactNode[] {
  return cumle
    .split(TUTAR_KALIBI)
    .filter((parca) => parca !== '')
    .map((parca, sira) =>
      TUTAR_KALIBI.test(parca) ? (
        <strong key={sira} className={stiller.tutar}>
          {parca}
        </strong>
      ) : (
        parca
      ),
    );
}

/**
 * Hesap izini antd Timeline ile numaralı adımlarla gösterir.
 * Bu parça hesap yapmaz. Cümleleri sunucudan geldiği gibi yazar.
 * Tutarlar ve oranlar kalın yazılır. Son adım sonucu taşır.
 * Birden çok adım varsa son adım vurgulu bir kartta "Sonuç" etiketiyle durur.
 * Kayıt verilirse AI düğmesi başlık satırının sağında durur.
 */
export function IzAdimlari({
  adimlar,
  baslik,
  seviye = 2,
  yuzey = 'kart',
  ai,
  aiDugmesi = true,
}: IzAdimlariOzellikleri) {
  const { t } = useTranslation();
  const aiAlan = aiAlani(ai, tanim.ai.eylemler, aiDugmesi);
  const Baslik = seviye === 3 ? 'h3' : 'h2';
  const sonSira = adimlar.length - 1;

  const ogeler: NonNullable<TimelineProps['items']> = adimlar.map((adim, sira) => {
    const sonuc = sira === sonSira && adimlar.length > 1;
    const govde = (
      <>
        {sonuc ? <p className={stiller.sonucEtiketi}>{t('liste:iz.sonuc')}</p> : null}
        <p className={stiller.cumle}>{tutarlariVurgula(adim.aciklama)}</p>
        {adim.kuralSurumu ? (
          <p className={stiller.meta}>{t('liste:iz.kuralSurumu', { surum: adim.kuralSurumu })}</p>
        ) : null}
      </>
    );
    return {
      key: `${adim.blok}-${sira}`,
      className: sonuc ? stiller.sonuc : undefined,
      icon: <span className={stiller.numaraMetni}>{sira + 1}</span>,
      content: sonuc ? <div className={stiller.sonucKarti}>{govde}</div> : govde,
    };
  });

  return (
    <section
      className={kapSinifi(stiller.bolum, aiAlan)}
      data-yuzey={yuzey}
      {...aiOznitelikleri('iz-adimlari', ai, tanim.ai.eylemler)}
    >
      <Baslik className={stiller.baslik}>{baslik ?? t('liste:iz.baslik')}</Baslik>
      {aiAlan.dugme}
      <ConfigProvider theme={ZAMAN_CIZGISI_TEMASI}>
        <Timeline
          className={stiller.liste}
          classNames={{
            item: stiller.adim,
            itemIcon: stiller.numara,
            itemContent: stiller.icerik,
          }}
          items={ogeler}
        />
      </ConfigProvider>
    </section>
  );
}
