import type { ReactNode } from 'react';
import { SayfaBasligi, SayfaKapsami } from '@/katalog/SayfaBasligi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './ortak.module.css';

export interface SayfaBasiOzellikleri {
  baslik: string;
  /** Sayfanın cevapladığı soru. */
  soru: string;
  /** "18 Kasım 2026 Çarşamba" biçiminde gün. Yalnız "Bugün" sayfasında vardır. */
  tarih?: string;
  /** Sayfanın en önemli içeriği: özet cümlesi ve tek ana eylem. */
  children: ReactNode;
}

/**
 * İki sayfanın başı. Telefonda ilk ekran küçüktür: 320 × 480 pikselde alt sekmeler 64 piksel alır.
 * Bu yüzden telefonda başlığın hemen altında en önemli içerik durur.
 * Tarih, soru ve asistanın gördüğü kapsam onun altına iner.
 * Masaüstünde yer vardır. Tarih başlığın üstünde, soru ve kapsam başlığın altında durur.
 */
export function SayfaBasi({ baslik, soru, tarih, children }: SayfaBasiOzellikleri) {
  const telefon = useYerlesim() === 'telefon';
  if (!telefon) {
    return (
      <div className={stiller.bas} data-yerlesim="masaustu">
        <SayfaBasligi
          baslik={baslik}
          aciklama={soru}
          ust={tarih ? <span data-alan="tarih">{tarih}</span> : undefined}
        />
        {children}
      </div>
    );
  }
  return (
    <div className={stiller.bas} data-yerlesim="telefon">
      <SayfaBasligi baslik={baslik} kapsam={false} />
      {children}
      <div className={stiller.basAlti}>
        {tarih ? (
          <p className={stiller.basTarihi} data-alan="tarih">
            {tarih}
          </p>
        ) : null}
        <p className={stiller.basSorusu}>{soru}</p>
        <SayfaKapsami />
      </div>
    </div>
  );
}
