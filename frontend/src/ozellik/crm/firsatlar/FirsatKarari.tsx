import {
  CheckCircleOutlined,
  CheckOutlined,
  CloseCircleOutlined,
  PhoneOutlined,
} from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import ortak from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import type { AsamaKodu, Firsat } from '../sorgular';
import stiller from './FirsatKarari.module.css';
import type { FirsatModeli } from './useFirsat';

/** İlgili kişi ve arama düğmesi. Müşteri "Aramayın" dediyse düğme yerine cümle yazar. */
function IlgiliKisi({ model }: { model: FirsatModeli }) {
  const { t } = useTranslation();
  const kisi = model.ilgiliKisi;
  if (!kisi) return null;
  return (
    <div className={stiller.kisi} data-bolum="ilgili-kisi">
      <p className={ortak.cumle}>
        {kisi.telefon
          ? t('crm:firsat.kisi.telefon', { ad: kisi.ad, telefon: kisi.telefon })
          : t('crm:firsat.kisi.telefonYok', { ad: kisi.ad })}
        {kisi.aranmasin ? ` ${t('crm:firsat.kisi.aranmasin')}` : null}
      </p>
      {kisi.arama ? (
        <IkincilDugme href={kisi.arama} icon={<PhoneOutlined aria-hidden="true" />}>
          {t('crm:firsat.kisi.arayin')}
        </IkincilDugme>
      ) : null}
    </div>
  );
}

/** Süren aşamaların yatay çubuğu. Durum renkle birlikte sözle de yazar. */
function AsamaCubugu({ model }: { model: FirsatModeli }) {
  const { t } = useTranslation();
  return (
    <ol className={stiller.cubuk} aria-label={t('crm:firsat.asamaBasligi')}>
      {model.adimlar.map((adim) => (
        <li
          key={adim.metin}
          className={stiller.asama}
          data-durum={adim.durum}
          aria-current={adim.durum === 'siradaki' ? 'step' : undefined}
        >
          <span className={stiller.asamaAdi}>{adim.metin}</span>
          {adim.durum === 'yapildi' ? (
            <span>
              <CheckOutlined aria-hidden="true" /> {t('crm:firsat.asamaGecildi')}
            </span>
          ) : null}
          {adim.durum === 'siradaki' ? <span>{t('crm:firsat.asamaSimdi')}</span> : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * Fırsatın üst kartındaki kararlar: ilgili kişiyi arama, aşama ve satışın sonucu.
 * Ekranın tek ana düğmesi sıradaki aşamadır. Sıradaki aşama "Kazanıldı" ise o düğme ikinci kez çizilmez.
 */
export function FirsatKarari({
  model,
  firsat,
  kayipSor,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  /** Kayıp nedenini soran çekmeceyi açar. Neden seçilmeden fırsat kaybedilmez. */
  kayipSor: () => void;
}) {
  const { t } = useTranslation();
  const { sonrakiAsama } = model;
  const kazanmaSirada = sonrakiAsama?.kod === 'kazanildi';
  return (
    <div className={stiller.karar}>
      <IlgiliKisi model={model} />
      {firsat.acik ? <AsamaCubugu model={model} /> : null}
      {/* Yazamayan kullanıcı aşamaları okur. Düğmeler ve seçim kutusu çizilmez. */}
      {model.izin.yazabilir ? (
        <>
          {firsat.acik ? (
            <div className={ortak.eylemler}>
              {sonrakiAsama ? (
                <SabitAnaEylem>
                  <AnaDugme
                    loading={model.asamaBekliyor}
                    icon={kazanmaSirada ? <CheckCircleOutlined aria-hidden="true" /> : undefined}
                    onClick={() => model.asamaDegistir(sonrakiAsama.kod as AsamaKodu)}
                  >
                    {kazanmaSirada
                      ? t('crm:firsat.kazanildiYapin')
                      : t('crm:firsat.sonraki', { asama: sonrakiAsama.ad })}
                  </AnaDugme>
                </SabitAnaEylem>
              ) : null}
              {kazanmaSirada ? null : (
                <IkincilDugme
                  disabled={model.asamaBekliyor}
                  icon={<CheckCircleOutlined aria-hidden="true" />}
                  onClick={() => model.asamaDegistir('kazanildi')}
                >
                  {t('crm:firsat.kazanildiYapin')}
                </IkincilDugme>
              )}
              <IkincilDugme
                disabled={model.asamaBekliyor}
                icon={<CloseCircleOutlined aria-hidden="true" />}
                onClick={kayipSor}
              >
                {t('crm:firsat.kaybedildiYapin')}
              </IkincilDugme>
            </div>
          ) : null}
          {/* Satır kutuyu içeriği kadar geniş tutar. Kutu masaüstünde bütün kartı kaplamaz. */}
          <div className={ortak.eylemler}>
            <div className={ortak.asamaSecimi}>
              <MarkaliSecim
                etiket={t('crm:firsat.asamaEtiketi')}
                value={firsat.asama}
                disabled={model.asamaBekliyor}
                onChange={(deger) => {
                  const secilen = model.asamaSecenekleri.find((s) => s.value === deger);
                  if (!secilen) return;
                  // Kaybedilen fırsatın nedeni sorulur. Neden seçilmeden aşama değişmez.
                  if (secilen.value === 'kaybedildi') kayipSor();
                  else model.asamaDegistir(secilen.value);
                }}
                options={model.asamaSecenekleri}
              />
            </div>
          </div>
        </>
      ) : null}
      {/* Not ve görev yazabilen kullanıcı fırsatı neden değiştiremediğini burada okur. */}
      {model.izin.saltOkur && model.gorevIslemi.yazabilir ? (
        <IzinBilgisi izin={model.izin} tur="firsat" />
      ) : null}
      <IslemDurumu sonuc={model.asamaSonucu} hata={model.asamaHatasi} />
    </div>
  );
}
