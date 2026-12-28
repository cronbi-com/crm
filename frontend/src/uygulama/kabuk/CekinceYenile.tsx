import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { ConfigProvider } from 'antd';
import { use, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { asagiCekmeyiIzle, type CekmeDurumu } from '../hooks/asagiCekme';
import stiller from './CekinceYenile.module.css';

type Durum = CekmeDurumu | 'suruyor' | 'olmadi';

/** Sonuç cümlesi en az bu kadar ekranda kalır. */
const EN_AZ_SURE = 600;
const UYARI_SURESI = 4000;
const bekle = (ms: number) => new Promise<void>((tamam) => window.setTimeout(tamam, ms));

/** Sayfa ana ekrandaki simgeden mi açıldı? Tarayıcı sekmesinde tarayıcının kendi yenilemesi vardır. */
export function anaEkrandanMi(): boolean {
  const eskiSafari = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return eskiSafari || window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * Ana ekrandan açılan CRM'de aşağı çekince ekrandaki verileri yeniden okur.
 * Sayfa baştan yüklenmez. Kullanıcının yazdığı metin ve açtığı bölüm yerinde kalır.
 */
export function CekinceYenile() {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const { getPopupContainer } = use(ConfigProvider.ConfigContext);
  const [durum, setDurum] = useState<Durum>('yok');
  const [etkin] = useState(anaEkrandanMi);

  useEffect(() => {
    if (!etkin) return undefined;
    let suruyor = false;
    let kapandi = false;
    const yaz = (yeni: Durum) => {
      if (!kapandi) setDurum(yeni);
    };
    async function yenile() {
      suruyor = true;
      yaz('suruyor');
      try {
        // Bağlantı yokken sorgular hata vermez, bekler. Kullanıcı sonucu hemen okumalıdır.
        if (!onlineManager.isOnline()) throw new Error('bağlantı yok');
        await Promise.all([
          istemci.refetchQueries({ type: 'active' }, { throwOnError: true }),
          bekle(EN_AZ_SURE),
        ]);
      } catch {
        // Eski veriler ekranda kalır. Kullanıcı yenilenemediğini okur.
        yaz('olmadi');
        await bekle(UYARI_SURESI);
      }
      suruyor = false;
      yaz('yok');
    }
    const birak = asagiCekmeyiIzle({
      durum: (yeni) => {
        if (!suruyor) yaz(yeni);
      },
      yenile: () => {
        if (!suruyor) void yenile();
      },
    });
    // Android'in kendi yenilemesi sayfayı baştan yükler. İkisi birden çalışmaz.
    const kok = document.documentElement;
    const onceki = kok.style.overscrollBehaviorY;
    kok.style.overscrollBehaviorY = 'contain';
    return () => {
      kapandi = true;
      birak();
      kok.style.overscrollBehaviorY = onceki;
    };
  }, [etkin, istemci]);

  if (!etkin) return null;
  const cumleler: Record<Exclude<Durum, 'yok'>, string> = {
    cek: t('ortak:yenileme.cek'),
    birak: t('ortak:yenileme.birak'),
    suruyor: t('ortak:yenileme.suruyor'),
    olmadi: t('ortak:yenileme.olmadi'),
  };
  // Kutu açılır pencerelerin katmanındadır. Panelin üst çubuğu kutuyu örtmez.
  return createPortal(
    <div
      role="status"
      className={stiller.gosterge}
      data-gecis="katman"
      data-acik={durum === 'yok' ? undefined : ''}
      data-durum={durum}
    >
      {durum === 'yok' ? null : cumleler[durum]}
    </div>,
    getPopupContainer?.(document.body) ?? document.body,
  );
}
