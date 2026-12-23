import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { oneriKipi, useAsistanPortu, type KipliOneri } from '@/baglanti/asistan';
import { ASISTAN_ACIK } from '@/baglanti/kip';
import type { AiBaglami } from '@/katalog/ai';
import { OneriListesi, type OneriOgesi } from '@/katalog/OneriListesi';
import { asistanaSorOlayiYayinla } from '@/uygulama/hooks/asistanaSor';
import { adresiAyir } from '../useBugun';
import stiller from './SonrakiAdimlar.module.css';

/** Ekranda en çok bu kadar öneri görünür. Sıra sunucudan gelir. */
const EN_COK = 3;

/** Bu ekranın asistan kimliği. Sunucu önerileri bu kimliğe göre seçer. */
const EKRAN = 'bugun';

function ogeye(o: KipliOneri): OneriOgesi {
  const kip = oneriKipi(o);
  return {
    kimlik: o.kimlik,
    metin: o.metin,
    tur: o.adres ? 'git' : (kip ?? 'sor'),
    ...(o.neden ? { neden: o.neden } : {}),
  };
}

/**
 * Sonraki en iyi adımlar (sözleşme C3). Koyu cevap bölümünün altında durur.
 * Öneriler sunucunun kurallarından gelir. Her önerinin nedeni yazar.
 * Adresi olan öneri o ekrana gider. Diğer öneri asistana sorulur.
 * Masaüstünde asistan çekmecesi açılır. Telefonda "Asistan" sayfası soruyla açılır.
 * Öneri gelmezse ya da istek hata verirse bölüm hiç görünmez. Ekranın asıl işi etkilenmez.
 */
export function SonrakiAdimlar({ ay, anaKayit }: { ay: string; anaKayit: AiBaglami }) {
  const { t } = useTranslation();
  const port = useAsistanPortu();
  const navigate = useNavigate();
  const baslik = useId();
  const sorgu = useQuery({
    queryKey: [...sorguAnahtari.asistanOnerileri(EKRAN), ay, 'sonraki-adimlar'],
    queryFn: () => port.oneriler({ ekranKimligi: EKRAN, ay }),
    staleTime: 5 * 60 * 1000,
  });
  // Asistan kapalıyken yalnız bir ekrana giden öneriler kalır.
  const oneriler = ((sorgu.data ?? []) as KipliOneri[])
    .filter((o) => ASISTAN_ACIK || Boolean(o.adres))
    .slice(0, EN_COK);
  if (oneriler.length === 0) return null;

  const sec = (oge: OneriOgesi) => {
    const oneri = oneriler.find((o) => o.kimlik === oge.kimlik);
    if (!oneri) return;
    if (oneri.adres) {
      const { yol, arama } = adresiAyir(oneri.adres);
      void navigate({ to: yol, search: arama });
      return;
    }
    const islendi = anaKayit.nesne
      ? asistanaSorOlayiYayinla({
          nesne: anaKayit.nesne,
          konu: anaKayit.konu ?? '',
          soru: oneri.metin,
        })
      : false;
    if (!islendi) void navigate({ to: '/asistan', search: { soru: oneri.metin } });
  };

  return (
    <section className={stiller.kok} data-bolum="sonraki-adimlar" aria-labelledby={baslik}>
      <h2 id={baslik} className={stiller.baslik}>
        {t('bugun:sonrakiAdimlar.baslik')}
      </h2>
      <OneriListesi
        etiket={t('bugun:sonrakiAdimlar.etiket')}
        oneriler={oneriler.map(ogeye)}
        sec={sec}
      />
    </section>
  );
}
