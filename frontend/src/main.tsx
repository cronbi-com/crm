import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/tasarim/temel.css';
import '@/uygulama/i18n';
import { csrfAyarla, getiriciAyarla } from '@/baglanti/api/istemci';
import { frappeAyari } from '@/baglanti/frappe/ayar';
import { CRM_KIPI, SALES_PARTNER_KIPI, UZAK_KIP } from '@/baglanti/kip';
import { oturumPortu } from '@/baglanti/oturum';
import { getiriciOlustur } from '@/modul/getirici';
import { odakModunuBaslat } from '@/tasarim/odak';
import { gecisHedefi } from '@/uygulama/gecis';
import { Saglayicilar } from '@/uygulama/Saglayicilar';

async function baslat(): Promise<void> {
  // E-postadaki bağlantı sunucunun sayfasını açar. Uygulama bu durumda hiç başlamaz.
  const hedef = UZAK_KIP
    ? gecisHedefi(location.pathname, location.hash, frappeAyari().adres)
    : null;
  if (hedef) {
    location.replace(hedef);
    return;
  }
  odakModunuBaslat();
  // API istemcisi CSRF belirtecini oturum bağlantı noktasından alır.
  csrfAyarla(() => oturumPortu.csrfBelirteci());
  if (SALES_PARTNER_KIPI) {
    const { salesPartnerGetirici } = await import('@/baglanti/frappe/salesPartner');
    getiriciAyarla(salesPartnerGetirici);
  } else if (CRM_KIPI) {
    // Bağlayıcı ayrı parçadır. Öteki kurulumlar onu indirmez.
    const { frappeGetirici } = await import('@/baglanti/frappe/getirici');
    getiriciAyarla(frappeGetirici);
  } else if (import.meta.env.VITE_API_BICIMI === 'frappe') {
    getiriciAyarla(getiriciOlustur({ api: { tur: 'frappe' } }));
  }
  // Koşul derleme anında çözülür. Örnek veri kapalıysa parçası çıktıya girmez.
  if (!UZAK_KIP && import.meta.env.VITE_ORNEK_VERI !== 'kapali') {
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
