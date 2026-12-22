import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { Sekmeler } from '@/katalog/Sekmeler';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from './crm.module.css';

export interface GorunumSecenegi {
  kod: string;
  /** Görünümün sekmede ve seçim kutusunda yazan adı. */
  ad: string;
  /** Görünümün ne gösterdiğini söyleyen tek cümle. */
  aciklama: string;
}

export interface GorunumSeciciOzellikleri {
  /** Seçimin sorusu. Örnek: "Adayları nasıl görmek istiyorsunuz?" */
  etiket: string;
  /** Telefonda bölümün başlığı. */
  baslik: string;
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  sec: (kod: string) => void;
  /** Seçili görünümün içeriği. */
  children: ReactNode;
}

/**
 * Liste görünümü seçici. Aynı kayıtlar birden çok görünümle açılır ve görünüm adreste durur.
 * Masaüstünde görünüm sekmeyle seçilir. Telefonda sekmeler sığmaz ve taşan sekme menüsü
 * sekme listesinin erişilebilirlik kuralını bozar. Bu yüzden telefonda markalı seçim kutusu vardır.
 * Masaüstünde de sekmeler sığmayabilir. Örneğin sekiz görünüm 1024 piksele sığmaz.
 * O zaman da seçim kutusu çizilir. Böylece taşan sekme menüsü hiç görünmez.
 * Fırsat, aday, kişi, kurum, görev ve destek listesi aynı seçiciyi kullanır.
 */
export function GorunumSecici({
  etiket,
  baslik,
  secenekler,
  secili,
  sec,
  children,
}: GorunumSeciciOzellikleri) {
  const yerlesim = useYerlesim();
  const kutu = useRef<HTMLElement>(null);
  /** Sekmelerin taştığı genişlik. Kutu bundan daha genişleyince sekmeler yeniden denenir. */
  const [tasanGenislik, setTasanGenislik] = useState<number | null>(null);
  useEffect(() => {
    const oge = kutu.current;
    if (!oge || typeof ResizeObserver === 'undefined') return undefined;
    const olc = () => {
      const genislik = oge.clientWidth;
      // Ant Design sekmeler sığmayınca "daha fazla" düğmesini açar. Bu düğme taşmanın işaretidir.
      const tasiyor =
        oge.querySelector('.ant-tabs-nav-operations:not(.ant-tabs-nav-operations-hidden)') !== null;
      setTasanGenislik((onceki) => {
        if (tasiyor) return genislik;
        return onceki !== null && genislik > onceki ? null : onceki;
      });
    };
    const boyut = new ResizeObserver(olc);
    boyut.observe(oge);
    const sinif = new MutationObserver(olc);
    sinif.observe(oge, { subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => {
      boyut.disconnect();
      sinif.disconnect();
    };
  }, []);
  const sekmeli = yerlesim === 'masaustu' && tasanGenislik === null;
  const aciklama = secenekler.find((s) => s.kod === secili)?.aciklama;
  const icerik = (
    <div className={stiller.bolum}>
      {aciklama ? <p className={stiller.ikincilCumle}>{aciklama}</p> : null}
      {children}
    </div>
  );
  return (
    <section ref={kutu} className={stiller.bolum} aria-labelledby="crm-gorunum-basligi">
      {sekmeli ? (
        <>
          <h2 id="crm-gorunum-basligi" className={stiller.bolumBasligi}>
            {etiket}
          </h2>
          <Sekmeler
            activeKey={secili}
            destroyOnHidden
            onChange={sec}
            items={secenekler.map((secenek) => ({
              key: secenek.kod,
              label: secenek.ad,
              children: secenek.kod === secili ? icerik : null,
            }))}
          />
        </>
      ) : (
        <>
          <h2 id="crm-gorunum-basligi" className={stiller.bolumBasligi}>
            {baslik}
          </h2>
          <MarkaliSecim
            etiket={etiket}
            value={secili}
            onChange={sec}
            options={secenekler.map((secenek) => ({ value: secenek.kod, label: secenek.ad }))}
          />
          {icerik}
        </>
      )}
    </section>
  );
}
