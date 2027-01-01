import { Drawer, Modal } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { useYerlesim, useYerlesimiKoru } from '@/uygulama/hooks/useYerlesim';
import crmStilleri from '../crm.module.css';
import stiller from './liste.module.css';

/**
 * Liste araçlarının penceresi: ayrıntılı filtre, sıralama ve sütunlar.
 * Geniş ekranda ortada, telefonda alttan açılır. Kapanınca odak açan düğmeye döner.
 * Düğmeler sabit alt alandadır: temizleme solda, uygulama sağda. İçerik uzun olsa da görünürler.
 */
export function ListePenceresi({
  acik,
  kapat,
  baslik,
  genislik,
  alt,
  mesgul = false,
  yerlesimiKoru = false,
  kapaninca,
  children,
}: {
  acik: boolean;
  kapat: () => void;
  baslik: string;
  /** Geniş ekranda pencerenin eni. Pencere içeriği kadar yer tutar. */
  genislik: string;
  alt: ReactNode;
  /** İşlem sürüyor. Pencere bitene kadar kapanmaz: düğme, Escape ve dışarı dokunma çalışmaz. */
  mesgul?: boolean;
  /** Açık pencerenin taslağını ve odağını yerleşim değişiminde koru. */
  yerlesimiKoru?: boolean;
  /** Pencere ekrandan bütünüyle kalkınca çağrılır. Odağı o zaman başka yere taşımak güvenlidir. */
  kapaninca?: (() => void) | undefined;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const yasam = useKapanincaKaldir(acik, (gorunur) => {
    if (!gorunur) kapaninca?.();
  });
  useYerlesimiKoru(yerlesimiKoru && !yasam.destroyOnHidden);
  const icerik = <div className={stiller.pencere}>{children}</div>;
  const altAlan = <div className={stiller.pencereAlti}>{alt}</div>;
  if (genis) {
    return (
      <Modal
        open={acik}
        onCancel={mesgul ? undefined : kapat}
        keyboard={!mesgul}
        mask={{ closable: !mesgul }}
        afterClose={() => yasam.afterOpenChange(false)}
        title={baslik}
        centered
        width={`min(100vw - 2 * var(--sp-bosluk-b4), ${genislik})`}
        closable={{ 'aria-label': t('crm:islem.kapat'), disabled: mesgul }}
        classNames={{
          close: crmStilleri.pencereKapat,
          container: stiller.pencereKutusu,
          body: stiller.pencereGovdesi,
        }}
        destroyOnHidden
        footer={altAlan}
      >
        {icerik}
      </Modal>
    );
  }
  return (
    <Drawer
      open={acik}
      onClose={mesgul ? undefined : kapat}
      keyboard={!mesgul}
      mask={{ closable: !mesgul }}
      placement="bottom"
      size="auto"
      title={baslik}
      closable={{ 'aria-label': t('crm:islem.kapat'), disabled: mesgul }}
      {...yasam}
      classNames={{ close: crmStilleri.cekmeceKapat }}
      styles={altSayfaStilleri('icerik')}
      footer={altAlan}
    >
      {icerik}
    </Drawer>
  );
}

/** Basılan çıkarma düğmesi satırıyla birlikte kaybolur. Odak komşu satıra ya da ekleme düğmesine geçer. */
export function komsuyaOdaklan(dugme: HTMLElement): void {
  const kap = dugme.closest('[data-parca="satirlar"]');
  const hepsi = Array.from(kap?.querySelectorAll<HTMLElement>('[data-parca="cikar"]') ?? []);
  const yer = hepsi.indexOf(dugme);
  const hedef =
    hepsi[yer + 1] ?? hepsi[yer - 1] ?? kap?.querySelector<HTMLElement>('[data-parca="ekle"]');
  hedef?.focus();
}
