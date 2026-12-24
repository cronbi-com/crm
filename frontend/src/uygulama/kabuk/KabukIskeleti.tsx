import type { CSSProperties } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { yerlesim } from '@/tasarim/tokenlar';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './KabukIskeleti.module.css';

const OLCULER = {
  '--iskelet-sol-menu': `${yerlesim.solMenuGenisligi}px`,
  '--iskelet-alt-sekme': `${yerlesim.altSekmeYuksekligi}px`,
} as CSSProperties;

/**
 * Oturum okunurken ve kabuğun kodu inerken görünen ekran.
 * Menü, üst çubuk ve içerik gerçek kabuktaki yerlerinde durur. Ölçüler aynı tokenlardan gelir.
 * Böylece kabuk gelince ekran kaymaz. İçerik ekranın kenarına yapışmaz.
 */
export function KabukIskeleti() {
  const masaustu = useYerlesim() === 'masaustu';
  return (
    <div className={stiller.kok} style={OLCULER} data-yerlesim={masaustu ? 'masaustu' : 'telefon'}>
      {masaustu ? <div className={stiller.menu} aria-hidden="true" /> : null}
      <div className={stiller.ust} aria-hidden="true" />
      <main className={stiller.icerik}>
        <YukleniyorDurumu bicim="sayfa" />
      </main>
      {masaustu ? null : <div className={stiller.alt} aria-hidden="true" />}
    </div>
  );
}
