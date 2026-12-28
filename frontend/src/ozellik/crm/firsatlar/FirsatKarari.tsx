import { CheckOutlined } from '@ant-design/icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import type { Eylem } from '@/katalog/EylemSatiri';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { CheckCircleIcon, FileTextIcon, PhoneIcon, XCircleIcon } from '@/tasarim/simge';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import ortak from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import type { AsamaKodu, Firsat } from '../sorgular';
import stiller from './FirsatKarari.module.css';
import type { FirsatModeli } from './useFirsat';

/** İlgili kişi ve telefonu. Müşteri "Aramayın" dediyse bunu da yazar. */
function IlgiliKisi({ model }: { model: FirsatModeli }) {
  const { t } = useTranslation();
  const kisi = model.ilgiliKisi;
  if (!kisi) return null;
  return (
    <p className={ortak.cumle} data-bolum="ilgili-kisi">
      {kisi.telefon
        ? t('crm:firsat.kisi.telefon', { ad: kisi.ad, telefon: kisi.telefon })
        : t('crm:firsat.kisi.telefonYok', { ad: kisi.ad })}
      {kisi.aranmasin ? ` ${t('crm:firsat.kisi.aranmasin')}` : null}
    </p>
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

/** Sıradaki aşamaya geçiren ana düğme. Telefonda alt çubuktadır. */
function SonrakiAsama({ model }: { model: FirsatModeli }) {
  const { t } = useTranslation();
  const { sonrakiAsama, kabulTeklifi } = model;
  if (kabulTeklifi) {
    return (
      <SabitAnaEylem>
        <AnaDugme
          loading={model.asamaBekliyor}
          onClick={() => model.tutarSorusunaGit(kabulTeklifi)}
        >
          {t('crm:firsat.kabul.tutariSecin')}
        </AnaDugme>
      </SabitAnaEylem>
    );
  }
  if (!sonrakiAsama) return null;
  const kazanma = sonrakiAsama.kod === 'kazanildi';
  return (
    <SabitAnaEylem>
      <AnaDugme
        loading={model.asamaBekliyor}
        icon={kazanma ? <CheckCircleIcon aria-hidden size="1.25em" /> : undefined}
        onClick={() => model.asamaDegistir(sonrakiAsama.kod as AsamaKodu)}
      >
        {kazanma
          ? t('crm:firsat.kazanildiYapin')
          : t('crm:firsat.sonraki', { asama: sonrakiAsama.ad })}
      </AnaDugme>
    </SabitAnaEylem>
  );
}

/**
 * Fırsatın üst kartındaki eylemler: arama, teklif ve satışın sonucu.
 * Ekranın tek ana düğmesi sıradaki aşamadır. Sıradaki aşama "Kazanıldı" ise o eylem ikinci kez çizilmez.
 */
export function useFirsatEylemleri({
  model,
  firsat,
  kayipSor,
  teklifHazirla,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  /** Kayıp nedenini soran çekmeceyi açar. Neden seçilmeden fırsat kaybedilmez. */
  kayipSor: () => void;
  /** Teklif aşamasında teklif sayfasını açar. */
  teklifHazirla: (() => void) | null;
}): { ana: ReactNode; eylemler: Eylem[] } {
  const { t } = useTranslation();
  const yazar = model.izin.yazabilir;
  const arama = model.ilgiliKisi?.arama ?? null;
  const eylemler: Eylem[] = [];
  if (arama) {
    eylemler.push({
      kimlik: 'ara',
      etiket: t('crm:firsat.kisi.arayin'),
      kisaEtiket: t('crm:kart.arayin'),
      simge: <PhoneIcon aria-hidden size="1.25em" />,
      adres: arama,
    });
  }
  if (yazar && teklifHazirla) {
    eylemler.push({
      kimlik: 'teklif',
      etiket: t('crm:teklif.hazirla'),
      kisaEtiket: t('crm:kayit.teklif'),
      simge: <FileTextIcon aria-hidden size="1.25em" />,
      tiklandi: teklifHazirla,
    });
  }
  if (yazar && firsat.acik) {
    if (model.kabulTeklifi || model.sonrakiAsama?.kod !== 'kazanildi') {
      eylemler.push({
        kimlik: 'kazanildi',
        etiket: t('crm:firsat.kazanildiYapin'),
        kisaEtiket: t('crm:kayit.kazanildi'),
        simge: <CheckCircleIcon aria-hidden size="1.25em" />,
        tiklandi: () => model.asamaDegistir('kazanildi'),
        kapali: model.asamaBekliyor,
      });
    }
    eylemler.push({
      kimlik: 'kaybedildi',
      etiket: t('crm:firsat.kaybedildiYapin'),
      kisaEtiket: t('crm:kayit.kaybedildi'),
      simge: <XCircleIcon aria-hidden size="1.25em" />,
      tiklandi: kayipSor,
      kapali: model.asamaBekliyor,
    });
  }
  return { ana: yazar && firsat.acik ? <SonrakiAsama model={model} /> : null, eylemler };
}

/** Fırsatın üst kartındaki aşama bilgisi: ilgili kişi, aşama çubuğu ve aşama seçimi. */
export function FirsatKarari({
  model,
  firsat,
  kayipSor,
}: {
  model: FirsatModeli;
  firsat: Firsat;
  kayipSor: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={stiller.karar}>
      {firsat.acik ? <AsamaCubugu model={model} /> : null}
      <IlgiliKisi model={model} />
      {/* Yazamayan kullanıcı aşamaları okur. Seçim kutusu çizilmez. */}
      {model.izin.yazabilir ? (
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
      ) : null}
      {/* Not ve görev yazabilen kullanıcı fırsatı neden değiştiremediğini burada okur. */}
      {model.izin.saltOkur && model.gorevIslemi.yazabilir ? (
        <IzinBilgisi izin={model.izin} tur="firsat" />
      ) : null}
      <IslemDurumu sonuc={model.asamaSonucu} hata={model.asamaHatasi} />
    </div>
  );
}
