import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { Sekmeler } from '@/katalog/Sekmeler';
import stiller from './ListeDuzeni.module.css';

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
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  sec: (kod: string) => void;
  /** Seçili görünümün içeriği. */
  children: ReactNode;
}

/** antd her sekmeye `<kimlik>-tab-<kod>` kimliğini verir. İçerik bu kimlikle adlandırılır. */
const SEKME_KIMLIGI = 'crm-gorunum';

/**
 * Geniş ekranda liste görünümü seçici. Aynı kayıtlar birden çok görünümle açılır, görünüm adreste durur.
 * Görünüm sekmeyle seçilir. Sekmeler sığmayabilir. Örneğin sekiz görünüm 1024 piksele sığmaz.
 * O zaman markalı seçim kutusu çizilir. Böylece taşan sekme menüsü hiç görünmez.
 * Telefonda bu parça çizilmez. Seçim kutusu `ListeDuzeni` içindeki ayar bölümündedir.
 */
export function GorunumSecici({
  etiket,
  secenekler,
  secili,
  sec,
  children,
}: GorunumSeciciOzellikleri) {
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
  const sekmeli = tasanGenislik === null;
  const aciklama = secenekler.find((s) => s.kod === secili)?.aciklama;
  return (
    <section ref={kutu} className={stiller.govde} aria-labelledby="crm-gorunum-basligi">
      {/* Başlık ekran okuyucu içindir. Sekmeler ne olduklarını kendileri söyler. */}
      <h2 id="crm-gorunum-basligi" className={stiller.gizli}>
        {etiket}
      </h2>
      {sekmeli ? (
        <Sekmeler
          id={SEKME_KIMLIGI}
          className={stiller.sekmeSeridi}
          activeKey={secili}
          onChange={sec}
          items={secenekler.map((secenek) => ({ key: secenek.kod, label: secenek.ad }))}
        />
      ) : (
        <div className={stiller.gorunumKutusu}>
          <MarkaliSecim
            etiket={etiket}
            value={secili}
            onChange={sec}
            options={secenekler.map((secenek) => ({ value: secenek.kod, label: secenek.ad }))}
          />
        </div>
      )}
      {/*
        İçerik sekmelerin dışında, hep aynı yerdedir. Pencere daralıp sekmeler seçim kutusuna dönünce
        içerik sökülmez: yazılan not ve açık form kaybolmaz. Sekme bağı elle kurulur.
      */}
      <div
        className={stiller.govde}
        role={sekmeli ? 'tabpanel' : undefined}
        aria-labelledby={sekmeli ? `${SEKME_KIMLIGI}-tab-${secili}` : undefined}
        // Bölge ekrandan uzun olabilir. Klavye kullanıcısı bölgeye gelir ve ok tuşlarıyla kaydırır.
        tabIndex={sekmeli ? 0 : undefined}
      >
        {aciklama ? <p className={stiller.cumle}>{aciklama}</p> : null}
        {children}
      </div>
    </section>
  );
}
