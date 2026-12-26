import { Drawer } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import {
  ArrowLeftIcon,
  BuildingsIcon,
  CameraIcon,
  IdentificationCardIcon,
  TrashIcon,
  UserIcon,
} from '@/tasarim/simge';
import cekmece from '../crm.module.css';
import { FotografSecici } from './FotografSecici';
import { digerYuz, yuzu, type Kart, type KartFotosu, type Yuz } from './kart';
import { KartResmi } from './KartResmi';
import { KartSablonu, YuzAdi } from './KartSablonu';
import stiller from './kartvizit.module.css';
import type { KartvizitModeli } from './useKartvizitler';

function KartIslemleri({
  model,
  kart,
  foto,
  yuz,
  silindi,
}: {
  model: KartvizitModeli;
  kart: Kart;
  foto: KartFotosu | undefined;
  yuz: Yuz;
  silindi: () => void;
}) {
  const { t } = useTranslation();
  const [silinecek, setSilinecek] = useState<string | null>(null);
  if (!model.yazabilir) return null;
  const cek = (dosyalar: File[]) => {
    if (dosyalar[0]) void model.cek(kart.kimlik, yuz, dosyalar[0]);
  };

  const sil = (kod: string) => void model.sil(kod).then((silinen) => silinen && silindi());

  if (foto && silinecek === foto.kod) {
    return (
      <div role="group" aria-label={t('kartvizit:silSorusu')} className={stiller.onay}>
        <p className={stiller.cumle}>
          <strong>{t('kartvizit:silSorusu')}</strong> {t('kartvizit:silAciklama')}
        </p>
        <div className={stiller.satir}>
          <IkincilDugme
            className={stiller.dugme}
            icon={<TrashIcon aria-hidden size={20} />}
            loading={model.bekliyor}
            onClick={() => sil(foto.kod)}
          >
            {t('kartvizit:silOnay')}
          </IkincilDugme>
          <IkincilDugme
            autoFocus
            className={stiller.dugme}
            icon={<ArrowLeftIcon aria-hidden size={20} />}
            disabled={model.bekliyor}
            onClick={() => setSilinecek(null)}
          >
            {t('kartvizit:vazgec')}
          </IkincilDugme>
        </div>
      </div>
    );
  }
  if (foto && !model.silinebilir(foto.kod)) return null;
  return (
    <div className={stiller.satir}>
      <FotografSecici
        kamera
        className={stiller.dugme}
        icon={<CameraIcon aria-hidden size={20} />}
        bekliyor={model.bekliyor}
        secildi={cek}
      >
        {t(foto ? 'kartvizit:yenidenCek' : 'kartvizit:cek')}
      </FotografSecici>
      {foto ? (
        <IkincilDugme
          className={stiller.dugme}
          icon={<TrashIcon aria-hidden size={20} />}
          disabled={model.bekliyor}
          onClick={() => (model.geriAlinir ? sil(foto.kod) : setSilinecek(foto.kod))}
        >
          {t('kartvizit:sil')}
        </IkincilDugme>
      ) : null}
    </div>
  );
}

/** Kartvizitin tam ekran penceresi. Fotoğraf uygulamanın içinde açılır, dosya inmez. */
export function KartPenceresi({
  acik,
  kapat,
  kapandi,
  ad,
  kartlar,
  ilkYuz = 'on',
  donus,
  model,
}: {
  acik: boolean;
  kapat: () => void;
  /** Kapanma hareketi bitti. Odak düğmeye döner. */
  kapandi: () => void;
  /** Müşterinin adı. Kartta kişi yazılmadıysa bu ad görünür. */
  ad: string;
  kartlar: readonly Kart[];
  ilkYuz?: Yuz;
  /** Ana düğmenin yazısı. Kişinin döneceği yeri söyler. */
  donus: string;
  /** Verilirse yüz çekilir, yenilenir ve silinir. */
  model?: KartvizitModeli | undefined;
}) {
  const { t } = useTranslation();
  const [secili, setSecili] = useState<string | null>(null);
  const kart = kartlar.find((k) => k.kimlik === secili) ?? kartlar[0];
  const [istenen, setIstenen] = useState<Yuz>(ilkYuz);
  // Yalnız arka yüzü olan kart arka yüzle açılır. Yazabilen kişi boş yüzü de görür.
  const bos = !yuzu(kart, istenen) && !(model?.yazabilir ?? false);
  const yuz = bos ? digerYuz(istenen) : istenen;
  const foto = yuzu(kart, yuz);
  const oteki = digerYuz(yuz);
  const otekiVar = Boolean(yuzu(kart, oteki)) || (model?.yazabilir ?? false);
  const kisi = kart?.ad || ad;
  const OtekiSimge = oteki === 'on' ? UserIcon : BuildingsIcon;

  return (
    <Drawer
      open={acik}
      onClose={kapat}
      afterOpenChange={(gorunuyor) => {
        if (!gorunuyor) kapandi();
      }}
      placement="bottom"
      size="100%"
      title={
        <span className={stiller.pencereAdi}>
          {t('kartvizit:baslik')}
          <span className={stiller.pencereKisi}>{kisi}</span>
        </span>
      }
      closable={{ 'aria-label': t('kartvizit:kapat') }}
      destroyOnHidden
      classNames={{ close: cekmece.cekmeceKapat, body: stiller.govde, footer: stiller.alt }}
      footer={
        <AnaDugme
          block
          className={stiller.dugme}
          icon={<ArrowLeftIcon aria-hidden size={20} />}
          onClick={kapat}
        >
          {donus}
        </AnaDugme>
      }
    >
      <h3 className={stiller.yuzBasligi} aria-live="polite">
        <YuzAdi yuz={yuz} />
      </h3>
      {foto ? (
        <KartResmi
          key={foto.kod}
          foto={foto}
          ad={t(yuz === 'on' ? 'kartvizit:resimAdi.on' : 'kartvizit:resimAdi.arka', { ad: kisi })}
        />
      ) : (
        <div className={stiller.bosYuz}>
          <KartSablonu yuz={yuz} />
        </div>
      )}
      {otekiVar ? (
        <IkincilDugme
          block
          className={stiller.dugme}
          icon={<OtekiSimge aria-hidden size={20} />}
          onClick={() => setIstenen(oteki)}
        >
          {t(oteki === 'on' ? 'kartvizit:yuzeBakin.on' : 'kartvizit:yuzeBakin.arka')}
        </IkincilDugme>
      ) : null}
      {model && kart ? (
        <KartIslemleri
          model={model}
          kart={kart}
          foto={foto}
          yuz={yuz}
          silindi={() => {
            // Kartta öteki yüz kaldıysa o görünür. Son fotoğraf silindiyse pencere kapanır.
            if (yuzu(kart, oteki)) setIstenen(oteki);
            else kapat();
          }}
        />
      ) : null}
      {kartlar
        .filter((k) => k.kimlik !== kart?.kimlik)
        .map((k) => (
          <IkincilDugme
            key={k.kimlik}
            block
            className={stiller.dugme}
            icon={<IdentificationCardIcon aria-hidden size={20} />}
            onClick={() => {
              setSecili(k.kimlik);
              setIstenen('on');
            }}
          >
            {k.ad ? t('kartvizit:acAdi', { ad: k.ad }) : t('kartvizit:adsizAc')}
          </IkincilDugme>
        ))}
      {model ? (
        <p role="status" className={stiller.cumle}>
          {model.hata ?? model.sonuc}
        </p>
      ) : null}
      {model?.yazabilir ? <p className={stiller.cumle}>{t('kartvizit:saklama')}</p> : null}
    </Drawer>
  );
}
