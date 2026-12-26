import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { kisaAd } from '@/katalog/kisaAd';
import { GeriBaglantisi } from '../parcalar';
import stiller from './AltEylemCubugu.module.css';
import { useKlavyePayi } from './useKlavyePayi';
import { AltCubukYuvasi, useAltCubukYuvasi } from './yuva';

export interface GeriYolu {
  adres: string;
  metin: string;
}

/**
 * Sayfanın ana düğmesini telefonda alt çubuğa taşır. Düğme sayfada ikinci kez çizilmez.
 * Çubuk yoksa düğme yerinde kalır. Örneğin masaüstünde ve "Liste ve ayrıntı" görünümünde böyledir.
 */
export function SabitAnaEylem({ children }: { children: ReactNode }) {
  const yuva = useAltCubukYuvasi();
  return yuva ? createPortal(children, yuva) : children;
}

/** Ana düğmenin yanındaki kısa parça. Telefondaki çubukta ikisi tek satırda durur. */
export function CubukSatiri({ children }: { children: ReactNode }) {
  return <div className={stiller.yanYana}>{children}</div>;
}

/** Telefondaki alt çubuk. Ekran klavyesi açılınca klavyenin üstüne çıkar. */
function Cubuk({ geri, yuvaVer }: { geri: GeriYolu; yuvaVer: (oge: HTMLElement | null) => void }) {
  const cubuk = useKlavyePayi<HTMLDivElement>();
  return (
    <div
      ref={cubuk}
      className={stiller.cubuk}
      data-kabuk-cubugu="alt"
      data-parca="alt-eylem-cubugu"
    >
      <Link to={geri.adres} className={stiller.geri} aria-label={geri.metin}>
        <ArrowLeftOutlined aria-hidden="true" />
        {kisaAd(geri.metin)}
      </Link>
      <div ref={yuvaVer} className={stiller.eylem} />
    </div>
  );
}

/**
 * Uzun sayfaların iskeleti. Telefonda geri bağlantısı ve ana düğme altta sabit durur.
 * Masaüstünde geri bağlantısı başlığın üstündedir. `ust` değeri başlığa verilir.
 */
export function AltCubukluSayfa({
  geri,
  className,
  children,
}: {
  geri: GeriYolu;
  className?: string;
  children: (ust: ReactNode) => ReactNode;
}) {
  const telefonda = useYerlesim() === 'telefon';
  const [yuva, setYuva] = useState<HTMLElement | null>(null);
  return (
    <AltCubukYuvasi value={telefonda ? yuva : null}>
      <div className={className}>
        {children(telefonda ? undefined : <GeriBaglantisi {...geri} />)}
        {telefonda ? <Cubuk geri={geri} yuvaVer={setYuva} /> : null}
      </div>
    </AltCubukYuvasi>
  );
}
