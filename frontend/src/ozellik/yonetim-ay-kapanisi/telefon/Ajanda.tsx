import {
  CalendarOutlined,
  HourglassOutlined,
  LinkOutlined,
  LockOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Avatar, Tag } from 'antd';
import type { TFunction } from 'i18next';
import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { sayi, tarih } from '@/uygulama/bicim';
import type { TakvimOlayi } from '../model';
import { takvimOlayiAi } from '../parcalar/ai';
import { kumeAdi, olayBasligi, olayCumleleri } from '../parcalar/takvimSozleri';
import { olayKumesi, type AjandaGunu } from '../useTakvim';
import stiller from './telefon.module.css';

function OlayIkonu({ olay }: { olay: TakvimOlayi }) {
  switch (olay.tur) {
    case 'odeme_gunu':
      return <WalletOutlined />;
    case 'ay_sonu':
      return <CalendarOutlined />;
    case 'kapanis_adimi':
      return <LockOutlined />;
    case 'kapanis_bekliyor':
      return <HourglassOutlined />;
    case 'baglanti_bitisi':
      return <LinkOutlined />;
  }
}

function OlayBaglantisi({ olay, t }: { olay: TakvimOlayi; t: TFunction }) {
  if (olay.tur === 'odeme_gunu' && olay.ilgili_ay) {
    return (
      <Link className={stiller.baglanti} to="/yonetim/odemeler" search={{ ay: olay.ilgili_ay }}>
        {t('yonetim-ay-kapanisi:takvim.odemelereGit')}
      </Link>
    );
  }
  if (olay.tur === 'baglanti_bitisi') {
    return (
      <Link className={stiller.baglanti} to="/baglantilar">
        {t('yonetim-ay-kapanisi:takvim.baglantilaraGit')}
      </Link>
    );
  }
  return null;
}

/**
 * Takvimdeki tek olay. Olayın asıl kaydı varsa AI düğmesi başlık satırının sağında durur.
 * Asıl kaydı olmayan olayda düğme yoktur.
 */
function OlaySatiri({ olay, t }: { olay: TakvimOlayi; t: TFunction }) {
  const kume = olayKumesi(olay);
  const baslik = olayBasligi(t, olay);
  const ai = takvimOlayiAi(t, olay, baslik);
  return (
    <li className={stiller.olay} data-kume={kume}>
      <Avatar
        className={stiller.olayIkonu}
        size={44}
        icon={<OlayIkonu olay={olay} />}
        aria-hidden="true"
      />
      <div className={stiller.olayGovdesi}>
        <AiBaslikSatiri ai={ai ?? undefined} varsayilanEylemler={UCLU_EYLEMLER}>
          <h4 className={stiller.olayBasligi}>{baslik}</h4>
        </AiBaslikSatiri>
        <div className={stiller.etiketler}>
          <Tag className={stiller.kumeEtiketi}>
            <span className={stiller.nokta} aria-hidden="true" />
            {kumeAdi(t, kume)}
          </Tag>
          {olay.zaman === 'gecti' ? (
            <Tag className={stiller.zamanEtiketi}>{t('yonetim-ay-kapanisi:takvim.gecti')}</Tag>
          ) : null}
        </div>
        {olayCumleleri(t, olay).map((cumle) => (
          <p key={cumle} className={stiller.cumle}>
            {cumle}
          </p>
        ))}
        <OlayBaglantisi olay={olay} t={t} />
      </div>
    </li>
  );
}

export interface AjandaOgesiOzellikleri {
  gun: AjandaGunu;
}

/** Bir günün olayları. Gün başlığı odak alabilir. Şeritten gelince odak buraya taşınır. */
export const AjandaOgesi = forwardRef<HTMLHeadingElement, AjandaOgesiOzellikleri>(
  function AjandaOgesi({ gun }, baslikRef) {
    const { t } = useTranslation();
    return (
      <li className={stiller.ajandaGunu} data-tarih={gun.tarih}>
        <h3 ref={baslikRef} tabIndex={-1} className={stiller.gunBasligi}>
          <span>{tarih(gun.tarih)}</span>
          {gun.bugun ? (
            <Tag className={stiller.bugunEtiketi}>{t('yonetim-ay-kapanisi:takvim.bugun')}</Tag>
          ) : null}
        </h3>
        <div className={stiller.yuzey}>
          {gun.olaylar.length > 1 ? (
            <p className={stiller.ikincil}>
              {t('yonetim-ay-kapanisi:takvim.gunOlaylari', { sayi: sayi(gun.olaylar.length) })}
            </p>
          ) : null}
          <ul className={stiller.olaylar}>
            {gun.olaylar.map((olay) => (
              <OlaySatiri key={olay.kimlik} olay={olay} t={t} />
            ))}
          </ul>
        </div>
      </li>
    );
  },
);
