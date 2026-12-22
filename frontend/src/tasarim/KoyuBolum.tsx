/**
 * Koyu bölüm.
 *
 * Açık sayfada en önemli bölümü koyu gösterir. Bir ekranda en çok bir ana koyu bölüm olur.
 * İç içe ConfigProvider antd bileşenlerine koyu temayı verir.
 * sp-koyu sınıfı CSS değişkenlerini koyu değerlere çevirir.
 */
import { ConfigProvider } from 'antd';
import { useMemo, type ReactNode } from 'react';
import { KOYU_SINIF } from './cssDegiskenleri';
import { koyuTema } from './tema';
import { useMarka } from './TasarimSaglayici';

export interface KoyuBolumOzellikleri {
  children: ReactNode;
  /** Bölümün ekran okuyucu adı. Verilirse bölüm bir bölge olarak duyurulur. */
  etiket?: string;
  as?: 'section' | 'div';
}

export function KoyuBolum({ children, etiket, as: Oge = 'section' }: KoyuBolumOzellikleri) {
  const marka = useMarka();
  const tema = useMemo(() => koyuTema(marka), [marka]);
  return (
    <ConfigProvider theme={tema}>
      <Oge className={KOYU_SINIF} aria-label={etiket}>
        {children}
      </Oge>
    </ConfigProvider>
  );
}
