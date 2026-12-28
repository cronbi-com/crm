import type { DrawerProps } from 'antd';
import { useState } from 'react';

type CekmeceYasami = Required<Pick<DrawerProps, 'destroyOnHidden' | 'afterOpenChange'>>;

/**
 * Kapanınca içeriği kaldırılan çekmecenin ortak ayarı. Sonuç `Drawer` parçasına yayılır.
 * `destroyOnHidden` doğrudan yazılmaz. Bu kanca kullanılır.
 *
 * antd çekmecesinin bir kusuru vardır. Kullanıcı açılış hareketi bitmeden Escape tuşuna basabilir.
 * `destroyOnHidden` o anda açıksa antd çekmeceyi birden siler. Kapanış hareketi oynamaz.
 * `afterOpenChange(false)` gelmez ve odak çekmeceyi açan düğmeye dönmez.
 *
 * Bu yüzden `destroyOnHidden` açılışla kapanır. Çekmece tam kapanınca yeniden açılır.
 * Böylece her kapanış aynı yoldan geçer. antd odağı geri verir, sonra içerik kalkar.
 */
export function useKapanincaKaldir(
  acik: boolean,
  degisince?: (acildi: boolean) => void,
): CekmeceYasami {
  /** Çekmece açıldı ve henüz tam kapanmadı. */
  const [ekranda, ekrandaAyarla] = useState(acik);
  if (acik && !ekranda) ekrandaAyarla(true);

  return {
    destroyOnHidden: !ekranda,
    afterOpenChange: (acildi) => {
      if (!acildi) ekrandaAyarla(false);
      degisince?.(acildi);
    },
  };
}
