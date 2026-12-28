import { useEffect, useId, useRef, type ReactNode } from 'react';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { odaktaGetir } from '@/tasarim/odak/kaydirmaPayi';
import stiller from '../profil.module.css';

/** "Hesabım" sayfasının başlıklı bölümü. */
export function Bolum({ baslik, children }: { baslik: string; children: ReactNode }) {
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.baslik}>
        {baslik}
      </h2>
      {children}
    </section>
  );
}

/** İşin sonucu. Ekran okuyucu sonucu kendiliğinden okur. Sonuç alt çubuğun arkasında kalmaz. */
export function IsSonucu({ hata, basari }: { hata: string | null; basari: string | null }) {
  const alan = useRef<HTMLDivElement>(null);
  const sonuc = hata ?? basari;
  useEffect(() => {
    if (sonuc && alan.current) odaktaGetir(alan.current, window.innerHeight);
  }, [sonuc]);
  return (
    <div ref={alan} aria-live="polite" className={stiller.durum}>
      {hata ? <UyariKutusu duyurulur={false}>{hata}</UyariKutusu> : null}
      {!hata && basari ? <BilgiKutusu>{basari}</BilgiKutusu> : null}
    </div>
  );
}
