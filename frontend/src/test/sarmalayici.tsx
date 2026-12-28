import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';

const ORTAK_KODLARI: Record<Rol, string | null> = {
  sahip: null,
  muhasebe: null,
  operasyon: null,
  destek: null,
  'ag-lideri': 'istoc-cozum-03',
  ortak: 'istoc-cozum-05',
};

/** Örnek API'deki rolle aynı oturumu kurar. */
export function rolOturumu(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: ORTAK_KODLARI[rol],
    proje: 'istoc',
  };
}

function sabitOturumPortu(oturum: Oturum): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.resolve(oturum),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

/**
 * Görünüm modeli testleri için sorgu istemcisi ve sahte oturum.
 * Ortak kodları örnek API ile aynıdır. Özellik testleri bu dosyayı kullanabilir.
 */
export function sarmalayici(rol: Rol) {
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const port = sabitOturumPortu(rolOturumu(rol));
  return function Sarmalayici({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici port={port}>{children}</OturumPortuSaglayici>
      </QueryClientProvider>
    );
  };
}
