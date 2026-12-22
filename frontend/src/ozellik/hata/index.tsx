import {
  CompassOutlined,
  DisconnectOutlined,
  ExclamationCircleOutlined,
  LockOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import { AnaDugme } from '@/katalog/AnaDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import type { HataTuru } from './hataModeli';
import stiller from './HataSayfasi.module.css';
import { useHataModeli } from './useHataModeli';

const IKONLAR: Record<HataTuru, ReactNode> = {
  'yetki-yok': <LockOutlined />,
  bulunamadi: <CompassOutlined />,
  sorun: <ExclamationCircleOutlined />,
  cevrimdisi: <DisconnectOutlined />,
};

/**
 * Hata ekranları: yetki yok (403), bulunamadı (404), sorun (500) ve çevrimdışı.
 * Her ekran ne olduğunu ve ne yapılacağını yalın Türkçeyle söyler. Her ekranda tek eylem vardır.
 */
export default function HataSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const m = useHataModeli(adresKimligi);
  return (
    <div className={stiller.kok} data-hata-turu={m.tur}>
      <SayfaBasligi
        ust={
          <span className={stiller.ikon} data-tur={m.tur} aria-hidden="true">
            {IKONLAR[m.tur]}
          </span>
        }
        baslik={m.baslik}
        aciklama={m.soru}
      />
      {m.aciklama.map((cumle) => (
        <p key={cumle} className={stiller.metin}>
          {cumle}
        </p>
      ))}
      {m.durumMesaji ? <UyariKutusu>{m.durumMesaji}</UyariKutusu> : null}
      <div className={stiller.eylem}>
        <AnaDugme block onClick={m.eylem}>
          {m.eylemEtiketi}
        </AnaDugme>
      </div>
    </div>
  );
}
