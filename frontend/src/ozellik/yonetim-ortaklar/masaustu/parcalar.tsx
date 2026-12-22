import { Avatar, Badge, type ThemeConfig } from 'antd';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri, AiDugmesi } from '@/katalog/AiDugmesi';
import { type AiBaglami, UCLU_EYLEMLER } from '@/katalog/ai';
import type { OrtakDurumu } from '../sorgular';
import stiller from './masaustu.module.css';

/**
 * Masaüstü tablolarının antd bileşen tokenları. Değerler merkezi CSS değişkenlerinden gelir.
 * Başlık hücreleri arasında dikey çizgi yoktur.
 */
export const TABLO_TEMASI: ThemeConfig = {
  components: {
    Table: {
      headerBg: 'var(--sp-renk-yuzey-ikincil)',
      headerColor: 'var(--sp-renk-baslik)',
      headerSplitColor: 'transparent',
      headerBorderRadius: 0,
      rowHoverBg: 'var(--sp-renk-zemin)',
      borderColor: 'var(--sp-renk-ayirici)',
    },
  },
};

/** Adın ilk iki kelimesinin baş harfleri. Yalnız görsel bir işarettir. */
function basHarfler(ad: string): string {
  return ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kelime) => kelime.charAt(0).toLocaleUpperCase('tr'))
    .join('');
}

/** Baş harfli yuvarlak. Ad zaten yanında yazılıdır. Ekran okuyucu bunu atlar. */
export function BasHarf({ ad, buyuk = false }: { ad: string; buyuk?: boolean }) {
  return (
    <Avatar
      aria-hidden="true"
      size={buyuk ? 72 : 40}
      className={[stiller.basHarf, buyuk ? stiller.basHarfBuyuk : ''].filter(Boolean).join(' ')}
    >
      {basHarfler(ad)}
    </Avatar>
  );
}

/** Etkin ya da pasif. Renk tek başına anlam taşımaz, söz her zaman yazılır. */
export function OrtakDurumRozeti({ durum }: { durum: OrtakDurumu }) {
  const { t } = useTranslation();
  return (
    <Badge
      className={stiller.durumMetni}
      status={durum === 'etkin' ? 'success' : 'default'}
      text={
        durum === 'etkin' ? t('yonetim-ortaklar:durum.etkin') : t('yonetim-ortaklar:durum.pasif')
      }
    />
  );
}

/**
 * Başlıklı bölüm. Başlık bölümün erişilebilir adıdır.
 * `ai` verilirse başlık satırının sağında bölümün AI düğmesi durur.
 */
export function Bolum({
  baslik,
  children,
  ai,
  duzey = 2,
}: {
  baslik: string;
  children: ReactNode;
  ai?: AiBaglami;
  duzey?: 2 | 3;
}) {
  const kimlik = useId();
  const Baslik = duzey === 2 ? 'h2' : 'h3';
  const baslikOgesi = (
    <Baslik id={kimlik} className={duzey === 2 ? stiller.bolumBasligi : stiller.altBaslik}>
      {baslik}
    </Baslik>
  );
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        {baslikOgesi}
      </AiBaslikSatiri>
      {children}
    </section>
  );
}

/**
 * Tablonun son sütunu: her satırın AI düğmesi.
 * Sütun başlığı ekran okuyucu içindir. Görünen başlık yoktur. Düğme yalnız simgedir.
 */
export function aiSutunu<T>(
  baslik: string,
  ai: (satir: T) => AiBaglami,
  hucre?: (satir: T) => { className?: string },
) {
  return {
    key: 'ai',
    title: <span className={stiller.gizli}>{baslik}</span>,
    align: 'right' as const,
    onHeaderCell: () => ({ className: stiller.aiHucresi }),
    onCell: (satir: T) => {
      const ek = hucre?.(satir).className;
      return { className: ek ? `${stiller.aiHucresi} ${ek}` : stiller.aiHucresi };
    },
    render: (_: unknown, satir: T) => <AiDugmesi ai={ai(satir)} yer="satir" />,
  };
}
