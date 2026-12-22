import { XProvider } from '@ant-design/x';
import trTR from 'antd/locale/tr_TR';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Ant Design X sağlayıcısı. X bileşenlerine Türkçe metinleri verir.
 * Tema dıştaki tasarım sağlayıcısından gelir. Burada tema verilmez.
 */
export function XSaglayici({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const yerel = useMemo(
    () => ({
      ...trTR,
      locale: 'tr',
      Conversations: { create: t('asistan:xYerel.yeniKonusma') },
      Sender: {
        stopLoading: t('asistan:xYerel.durdur'),
        speechRecording: t('asistan:xYerel.sesKaydi'),
      },
      Actions: {
        feedbackLike: t('asistan:xYerel.begen'),
        feedbackDislike: t('asistan:xYerel.begenme'),
        audio: t('asistan:xYerel.dinle'),
        audioRunning: t('asistan:xYerel.caliyor'),
        audioError: t('asistan:xYerel.sesHatasi'),
        audioLoading: t('asistan:xYerel.sesYukleniyor'),
      },
      Bubble: { editableOk: t('asistan:xYerel.tamam'), editableCancel: t('asistan:xYerel.vazgec') },
      Mermaid: {
        zoomIn: t('asistan:xYerel.yakinlastir'),
        zoomOut: t('asistan:xYerel.uzaklastir'),
        zoomReset: t('asistan:xYerel.sifirla'),
        download: t('asistan:xYerel.indir'),
        code: t('asistan:xYerel.kod'),
        image: t('asistan:xYerel.resim'),
      },
      Folder: {
        selectFile: t('asistan:xYerel.dosyaSec'),
        loadError: t('asistan:xYerel.dosyaHatasi'),
        noService: t('asistan:xYerel.dosyaHizmetiYok'),
        loadFailed: t('asistan:xYerel.dosyaHatasi'),
      },
    }),
    [t],
  );
  return <XProvider locale={yerel}>{children}</XProvider>;
}
