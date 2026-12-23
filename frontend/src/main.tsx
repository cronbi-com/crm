import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@/tasarim/temel.css';
import '@/uygulama/i18n';
import { csrfAyarla, getiriciAyarla } from '@/baglanti/api/istemci';
import { oturumPortu } from '@/baglanti/oturum';
import { getiriciOlustur } from '@/modul/getirici';
import { odakModunuBaslat } from '@/tasarim/odak';
import { Saglayicilar } from '@/uygulama/Saglayicilar';

async function baslat(): Promise<void> {
  odakModunuBaslat();
  // API istemcisi CSRF belirtecini oturum bağlantı noktasından alır.
  csrfAyarla(() => oturumPortu.csrfBelirteci());
  if (import.meta.env.VITE_API_BICIMI === 'frappe') {
    getiriciAyarla(getiriciOlustur({ api: { tur: 'frappe' } }));
  }
  // Koşul derleme anında çözülür. Örnek veri kapalıysa parçası çıktıya girmez.
  if (import.meta.env.VITE_ORNEK_VERI !== 'kapali') {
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
