import { Tabs, type TabsProps } from 'antd';
import type { TabsRef } from 'antd/es/tabs';
import { useRef } from 'react';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../SekmeGrubu/sekmeTasarimi.module.css';
import { useSarma } from '../SekmeGrubu/useSarma';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type SekmelerOzellikleri = Omit<TabsProps, 'className' | 'type' | 'size'> & {
  className?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};

/**
 * Ana sekme parçası. İçerik değiştiren bütün sekmeler bu parçadır.
 * Görünüm SekmeGrubu ile aynı tasarım dosyasından kalıtılır.
 * Telefon yerleşiminde sekmeler kabına sığmazsa alt satıra geçer. Hiçbir sekme kesilmez.
 * Masaüstünde antd'nin kendi davranışı sürer: sığmayan sekmeler "daha fazla" listesine girer.
 */
export function Sekmeler({ className, ai, ...ozellikler }: SekmelerOzellikleri) {
  const kok = useRef<TabsRef>(null);
  const telefon = useYerlesim() === 'telefon';
  const sarili = useSarma(
    () => kok.current?.nativeElement ?? null,
    '.ant-tabs-nav .ant-tabs-tab-btn',
    { etkin: telefon, dolguSecici: '.ant-tabs-tab' },
  );
  return (
    <Tabs
      {...ozellikler}
      ref={kok}
      data-sarili={sarili || undefined}
      className={className ? `${stiller.sekmeler} ${className}` : stiller.sekmeler}
      {...aiOznitelikleri('sekmeler', ai, tanim.ai.eylemler)}
    />
  );
}
