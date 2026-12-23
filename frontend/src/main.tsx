import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/tasarim/temel.css';
import '@/uygulama/i18n';
import { csrfAyarla, getiriciAyarla } from '@/baglanti/api/istemci';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { CRM_KIPI } from '@/baglanti/kip';
import { oturumPortu } from '@/baglanti/oturum';
import { odakModunuBaslat } from '@/tasarim/odak';
import { Saglayicilar } from '@/uygulama/Saglayicilar';

async function baslat(): Promise<void> {
  odakModunuBaslat();
  // API istemcisi CSRF belirtecini oturum bağlantı noktasından alır.
  csrfAyarla(() => oturumPortu.csrfBelirteci());
  if (CRM_KIPI) {
    // Bağlayıcı ayrı parçadır. Öteki kurulumlar onu indirmez.
    const { frappeGetirici } = await import('@/baglanti/frappe/getirici');
    getiriciAyarla(frappeGetirici);
  } else if (ORNEK_VERI_ETKIN) {
    const { ornekVeriyiBaslat } = await import('@/baglanti/api/mock/tarayici');
    await ornekVeriyiBaslat();
  }
  const kok = document.getElementById('root');
  if (!kok) {
    throw new Error('index.html içinde "root" öğesi yok.');
  }
  createRoot(kok).render(
    <StrictMode>
      <Saglayicilar />
    </StrictMode>,
  );
}

void baslat();
