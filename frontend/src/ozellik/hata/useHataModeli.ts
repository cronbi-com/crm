import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { guvenliDonusAdresi } from '@/baglanti/oturum/donusAdresi';
import { hataTuru, type HataTuru } from './hataModeli';
import { useCevrimici } from './useCevrimici';

export interface HataModeli {
  tur: HataTuru;
  baslik: string;
  soru: string;
  /** Önce ne olduğunu, sonra ne yapılacağını söyleyen cümleler. */
  aciklama: string[];
  /** Ekranın tek eylemi. */
  eylemEtiketi: string;
  eylem(): void;
  /** Eylem işe yaramadıysa nedenini söyler. Örneğin bağlantı hâlâ yoksa. */
  durumMesaji: string | null;
}

/**
 * Hata ekranlarının görünüm modeli.
 *
 * Her ekranın tek bir eylemi vardır:
 * - 403 ve 404: "Ana sayfaya dönün".
 * - 500: `?donus=` adresi varsa "Yeniden deneyin", yoksa "Ana sayfaya dönün".
 * - Çevrimdışı: "Yeniden deneyin". Bağlantı hâlâ yoksa bunu söyler.
 */
export function useHataModeli(adresKimligi: string): HataModeli {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cevrimici = useCevrimici();
  const donus = useRouterState({
    select: (s) => guvenliDonusAdresi((s.location.search as { donus?: unknown }).donus),
  });
  const [durumMesaji, durumMesajiAyarla] = useState<string | null>(null);
  const tur = hataTuru(adresKimligi, cevrimici);

  function git(adres: string): void {
    void navigate({ href: adres });
  }

  const anaSayfa = {
    eylemEtiketi: t('hata:eylem.anaSayfayaDonun'),
    eylem: () => git('/'),
  };

  switch (tur) {
    case 'yetki-yok':
      return {
        tur,
        baslik: t('hata:rotalar.hata-403.baslik'),
        soru: t('hata:rotalar.hata-403.soru'),
        aciklama: [t('hata:aciklama.yetkiYok'), t('hata:aciklama.yetkiYokNeYapmali')],
        durumMesaji: null,
        ...anaSayfa,
      };
    case 'sorun':
      return {
        tur,
        baslik: t('hata:rotalar.hata-500.baslik'),
        soru: t('hata:rotalar.hata-500.soru'),
        aciklama: [t('hata:aciklama.sorun'), t('hata:aciklama.sorunNeYapmali')],
        durumMesaji: null,
        ...(donus
          ? { eylemEtiketi: t('hata:eylem.yenidenDeneyin'), eylem: () => git(donus) }
          : anaSayfa),
      };
    case 'cevrimdisi':
      return {
        tur,
        baslik: t('hata:rotalar.hata-cevrimdisi.baslik'),
        soru: t('hata:rotalar.hata-cevrimdisi.soru'),
        aciklama: [t('hata:aciklama.cevrimdisi'), t('hata:aciklama.cevrimdisiNeYapmali')],
        // Bağlantı gelince eski uyarı gösterilmez.
        durumMesaji: cevrimici ? null : durumMesaji,
        eylemEtiketi: t('hata:eylem.yenidenDeneyin'),
        eylem: () => {
          if (!navigator.onLine) {
            durumMesajiAyarla(t('hata:durum.halaCevrimdisi'));
            return;
          }
          durumMesajiAyarla(null);
          git(donus ?? '/');
        },
      };
    case 'bulunamadi':
      return {
        tur,
        baslik: t('hata:rotalar.hata-404.baslik'),
        soru: t('hata:rotalar.hata-404.soru'),
        aciklama: [t('hata:aciklama.bulunamadi'), t('hata:aciklama.bulunamadiNeYapmali')],
        durumMesaji: null,
        ...anaSayfa,
      };
  }
}
