import { Tabs, type TabsProps } from 'antd';
import stiller from '../SekmeGrubu/sekmeTasarimi.module.css';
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
 */
export function Sekmeler({ className, ai, ...ozellikler }: SekmelerOzellikleri) {
  return (
    <Tabs
      {...ozellikler}
      className={className ? `${stiller.sekmeler} ${className}` : stiller.sekmeler}
      {...aiOznitelikleri('sekmeler', ai, tanim.ai.eylemler)}
    />
  );
}
