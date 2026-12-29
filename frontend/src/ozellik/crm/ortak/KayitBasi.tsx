import type { ReactNode } from 'react';
import { EylemSatiri, type Eylem } from '@/katalog/EylemSatiri';
import stiller from './crm.module.css';

export interface KayitBasiOzellikleri {
  /** Kaydın adı. Kartın başlığıdır. */
  ad: string;
  /** Adın yanındaki durum etiketi. */
  durum?: ReactNode;
  /** Kaydın düzenleme ve silme düğmeleri: `KayitYonetimi`. Adın yanındadır. */
  yonetim?: ReactNode;
  /** Sayfanın ana düğmesi. Telefonda alt çubuğa taşınır. */
  ana?: ReactNode;
  /** Kaydın sık yapılan işleri. Telefonda tek satır karo olur. En çok dört tanedir. */
  eylemler?: readonly Eylem[];
  /** Kaydın kısa bilgisi: kurum, sıradaki iş, aşama. */
  children?: ReactNode;
}

/**
 * Bütün kayıt sayfalarının üst kartı. Sıra her kayıtta aynıdır:
 * ad ve durum, düzenleme ve silme, kısa bilgi, eylemler. Aday, fırsat, kişi ve kurum bu tek kalıbı kullanır.
 */
export function KayitBasi({
  ad,
  durum,
  yonetim,
  ana,
  eylemler = [],
  children,
}: KayitBasiOzellikleri) {
  return (
    <section className={stiller.yuzey} aria-label={ad} data-parca="kayit-basi">
      <div className={stiller.kayitBasligi}>
        <h2 className={stiller.kayitAdi}>{ad}</h2>
        {durum}
        {yonetim}
      </div>
      {children}
      <EylemSatiri yer="kayit" eylemler={eylemler}>
        {ana}
      </EylemSatiri>
    </section>
  );
}
