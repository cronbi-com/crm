import { CheckOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import type { Eylem } from '@/katalog/EylemSatiri';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { CheckCircleIcon, XCircleIcon } from '@/tasarim/simge';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import ortak from '../ortak/crm.module.css';
import type { AsamaKodu } from '../sorgular';
import stiller from './FirsatKarari.module.css';
import type { FirsatModeli } from './useFirsat';

/** Süren aşamaların yatay çubuğu. Durum renkle birlikte sözle de yazar. */
export function AsamaCubugu({ model }: { model: FirsatModeli }) {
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

/** Sıradaki aşamaya geçiren ana düğme. Telefonda alt çubuktadır. Kabul edilen teklif varsa önce tutar sorulur. */
export function SonrakiAsama({ model }: { model: FirsatModeli }) {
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
 * Satışın sonucunu yazan eylemler. Sıradaki aşama "Kazanıldı" ise o eylem ana düğmedir, ikinci kez çizilmez.
 * Kaybedilen fırsatın nedeni sorulur. Neden seçilmeden aşama değişmez.
 */
export function useSonucEylemleri(model: FirsatModeli, kayipSor: () => void): Eylem[] {
  const { t } = useTranslation();
  const kazanildi: Eylem = {
    kimlik: 'kazanildi',
    etiket: t('crm:firsat.kazanildiYapin'),
    simge: <CheckCircleIcon aria-hidden size="1.25em" />,
    tiklandi: () => model.asamaDegistir('kazanildi'),
    kapali: model.asamaBekliyor,
  };
  return [
    ...(model.kabulTeklifi || model.sonrakiAsama?.kod !== 'kazanildi' ? [kazanildi] : []),
    {
      kimlik: 'kaybedildi',
      etiket: t('crm:firsat.kaybedildiYapin'),
      simge: <XCircleIcon aria-hidden size="1.25em" />,
      tiklandi: kayipSor,
      kapali: model.asamaBekliyor,
    },
  ];
}

/** Aşamaların tamamından seçim. Fırsat buradan geri alınır ve kapanan fırsat yeniden açılır. */
export function AsamaSecimi({
  model,
  asama,
  kayipSor,
}: {
  model: FirsatModeli;
  asama: AsamaKodu;
  kayipSor: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={ortak.asamaSecimi}>
      <MarkaliSecim
        etiket={t('crm:firsat.asamaEtiketi')}
        value={asama}
        disabled={model.asamaBekliyor}
        onChange={(deger) => {
          const secilen = model.asamaSecenekleri.find((s) => s.value === deger);
          if (!secilen) return;
          if (secilen.value === 'kaybedildi') kayipSor();
          else model.asamaDegistir(secilen.value);
        }}
        options={model.asamaSecenekleri}
      />
    </div>
  );
}
