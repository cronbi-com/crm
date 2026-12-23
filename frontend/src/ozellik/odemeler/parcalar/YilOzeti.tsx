import { Card, Statistic } from 'antd';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { tutar } from '@/uygulama/bicim';
import type { OdemeOzeti } from '../useOdemeler';
import { odemeYiliAi } from './ai';
import stiller from './YilOzeti.module.css';

/*
 * antd kendi stilini sayfaya ekler. Bu yüzden kart görünümü satır içi verilir.
 * Bütün değerler merkezi tokenlardan gelir.
 */
const KART_STILI: { root: CSSProperties; body: CSSProperties } = {
  root: {
    background: 'var(--sp-renk-yuzey)',
    borderRadius: 'var(--sp-yaricap-buyuk)',
    boxShadow: 'var(--sp-golge-yuzey)',
    minInlineSize: 0,
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--sp-bosluk-b2)',
    padding: 'var(--sp-bosluk-b5)',
  },
};

const RAKAM_STILI: { title: CSSProperties; content: CSSProperties } = {
  title: {
    marginBlockEnd: 'var(--sp-bosluk-b1)',
    fontSize: 'var(--sp-yazi-govde)',
    fontWeight: 'var(--sp-agirlik-orta)',
    lineHeight: 'var(--sp-satir-govde)',
    color: 'var(--sp-renk-metin-ikincil)',
  },
  content: {
    fontSize: 'var(--sp-yazi-baslik1)',
    fontWeight: 'var(--sp-agirlik-kalin)',
    lineHeight: 'var(--sp-satir-baslik)',
    color: 'var(--sp-renk-baslik)',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
};

/**
 * Bu yıl yapılan ödemelerin toplamı. Toplamı ve sayıyı sunucu verir.
 * Rakamın altında her zaman düz cümleler durur.
 * AI düğmesi kartın sağ üstünde durur. Soru ve rapor açıktır.
 * Açıklama kapalıdır ve nedeni çubukta yazar. Sunucuda yıl özetinin açıklama izi yoktur.
 */
export function YilOzeti({
  ozet,
  personel,
  veriZamani,
}: {
  ozet: OdemeOzeti;
  personel: boolean;
  /** Cevabın geldiği an. AI bağlamı bunu taşır. */
  veriZamani?: string;
}) {
  const { t } = useTranslation();
  const deger = tutar(ozet.odenenToplam);
  return (
    <Card variant="borderless" styles={KART_STILI} data-bolum="yil-ozeti">
      <AiBaslikSatiri ai={odemeYiliAi(t, ozet.yil, veriZamani)} varsayilanEylemler={UCLU_EYLEMLER}>
        <Statistic
          title={t('odemeler:telefon.ozet.baslik', { yil: ozet.yil })}
          value={deger}
          formatter={() => deger}
          styles={RAKAM_STILI}
        />
      </AiBaslikSatiri>
      <div className={stiller.cumleler}>
        <p>
          {personel
            ? t('odemeler:telefon.ozet.sayiPersonel', { yil: ozet.yil, sayi: ozet.odenenSayisi })
            : t('odemeler:telefon.ozet.sayi', { yil: ozet.yil, sayi: ozet.odenenSayisi })}
        </p>
        <p>{t('odemeler:telefon.ozet.kapsam')}</p>
      </div>
    </Card>
  );
}
