import type { Oturum, OturumPortu, Rol } from '@/baglanti/oturum';

export function ornekOturum(rol: Rol = 'ortak'): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-01' : null,
    proje: 'istoc',
  };
}

/** Testler için bellekte çalışan oturum portu. */
export function sahteOturumPortu(oturum: Oturum | null): OturumPortu {
  let mevcut = oturum;
  return {
    mevcutOturum: () => Promise.resolve(mevcut),
    girisYap: () => {
      mevcut = ornekOturum();
      return Promise.resolve(mevcut);
    },
    cikisYap: () => {
      mevcut = null;
      return Promise.resolve();
    },
    csrfBelirteci: () => null,
  };
}
