import { useTranslation } from 'react-i18next';
import {
  BuildingsIcon,
  EnvelopeSimpleIcon,
  MapPinIcon,
  PhoneIcon,
  UserIcon,
} from '@/tasarim/simge';
import type { Yuz } from './kart';
import stiller from './kartSablonu.module.css';

const SIMGE = { on: UserIcon, arka: BuildingsIcon } as const;

/** Yüzün adı ve simgesi. Fotoğraf çekilince de kartın üstünde kalır. */
export function YuzAdi({ yuz }: { yuz: Yuz }) {
  const { t } = useTranslation();
  const Simge = SIMGE[yuz];
  return (
    <span className={stiller.yuzAdi}>
      <Simge aria-hidden size={20} />
      {t(yuz === 'on' ? 'kartvizit:yuz.on' : 'kartvizit:yuz.arka')}
    </span>
  );
}

/**
 * Çekilmemiş kartın taslak resmi. Ön yüzde insan, ad, telefon ve zarf vardır.
 * Arka yüzde ortada bina ve altında adres vardır. İki yüz renk olmadan da ayrılır.
 */
export function KartSablonu({ yuz, kucuk = false }: { yuz: Yuz; kucuk?: boolean }) {
  return (
    <span
      className={stiller.sablon}
      data-yuz={yuz}
      data-kucuk={kucuk || undefined}
      data-parca="kart-sablonu"
      aria-hidden
    >
      {yuz === 'on' ? (
        <>
          <span className={stiller.satir}>
            <UserIcon className={stiller.buyukSimge} />
            <span className={stiller.cizgiler}>
              <span className={stiller.koyu} />
              <span className={stiller.kisa} />
            </span>
          </span>
          <span className={stiller.satir}>
            <PhoneIcon className={stiller.kucukSimge} />
            <span className={stiller.cizgi} />
          </span>
          <span className={stiller.satir}>
            <EnvelopeSimpleIcon className={stiller.kucukSimge} />
            <span className={stiller.cizgi} />
          </span>
        </>
      ) : (
        <>
          <BuildingsIcon className={stiller.buyukSimge} />
          <span className={stiller.koyu} />
          <span className={stiller.satir}>
            <MapPinIcon className={stiller.kucukSimge} />
            <span className={stiller.cizgi} />
          </span>
        </>
      )}
    </span>
  );
}
