import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { VeriGorunumu, type VeriModeli } from '@/katalog/VeriGorunumu';
import { sayi, tutar } from '@/uygulama/bicim';
import { farkAi } from './ai';
import stiller from '../AyKapanisi.module.css';

type Fark = Sema<'AyKapanisiFarki'>;

export interface FarkGorunumuOzellikleri {
  farklar: Fark[];
  /** Ay kodu, örneğin `2026-11`. Her satırın AI bağlamı bu ayı kullanır. */
  ay: string;
  ayAdi: string;
  /** Görünüm bir kartın içindeyse "yok" verilir. Kutu içinde kutu olmaz. */
  yuzey?: 'kart' | 'yok';
}

/**
 * Ön kapanışta sunucunun bulduğu farklar. Telefonda satır, masaüstünde tablo olur.
 * Her satır ortağın o ayki hakedişidir. Görünüm her satırın sonunda AI düğmesini çizer.
 */
export function FarkGorunumu({ farklar, ay, ayAdi, yuzey = 'kart' }: FarkGorunumuOzellikleri) {
  const { t } = useTranslation();
  const model: VeriModeli<Fark> = {
    sutunlar: [
      {
        anahtar: 'ortak',
        baslik: t('yonetim-ay-kapanisi:farklar.ortak'),
        deger: (f) => f.ortak_adi,
        tur: 'metin',
        birincil: true,
      },
      {
        anahtar: 'onceki',
        baslik: t('yonetim-ay-kapanisi:farklar.onceki'),
        deger: (f) => tutar(f.onceki_tutar),
        tur: 'tutar',
      },
      {
        anahtar: 'yeni',
        baslik: t('yonetim-ay-kapanisi:farklar.yeni'),
        deger: (f) => tutar(f.yeni_tutar),
        tur: 'tutar',
      },
      {
        anahtar: 'fark',
        baslik: t('yonetim-ay-kapanisi:farklar.fark'),
        deger: (f) => tutar(f.fark),
        tur: 'tutar',
      },
      {
        anahtar: 'neden',
        baslik: t('yonetim-ay-kapanisi:farklar.neden'),
        deger: (f) => f.aciklama,
        tur: 'aciklama',
      },
    ],
    satirlar: farklar,
    satirAnahtari: (f) => f.ortak_kodu,
  };
  return (
    <>
      <p className={stiller.cumle}>
        {t('yonetim-ay-kapanisi:farklar.giris', { sayi: sayi(farklar.length) })}
      </p>
      <VeriGorunumu
        model={model}
        baslik={t('yonetim-ay-kapanisi:farklar.tabloBasligi', { ay: ayAdi })}
        yuzey={yuzey}
        satirAi={(f) => farkAi(t, ay, { kod: f.ortak_kodu, ad: f.ortak_adi })}
      />
    </>
  );
}
