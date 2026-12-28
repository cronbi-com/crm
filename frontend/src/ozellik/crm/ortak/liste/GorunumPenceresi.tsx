import { Checkbox, Input } from 'antd';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { hataMesaji } from '../model';
import stiller from './gorunum.module.css';
import { useGorunumIslemi } from './kayitliGorunum';
import listeStilleri from './liste.module.css';
import { ListePenceresi } from './ListePenceresi';
import type { ListeDenetimi } from './useListeDenetimi';

const AD_SINIRI = 40;

/** Görünümü kaydetme ve düzenleme penceresi. Ad, paylaşım ve silme buradadır. */
export function GorunumPenceresi({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  const { kayitli, pencere, pencereKapat } = denetim;
  const duzenleniyor = pencere === 'gorunum-duzenle' && kayitli.acik !== null;
  const acik = duzenleniyor || pencere === 'gorunum-kaydet';
  const [sonAcik, setSonAcik] = useState(false);
  const [ad, setAd] = useState('');
  const [ekip, setEkip] = useState(false);
  const [silOnayi, setSilOnayi] = useState(false);
  const islem = useGorunumIslemi(denetim.liste);
  const formKimligi = useId();
  const adKimligi = useId();
  const hataKimligi = useId();

  // Alanlar pencere her açıldığında bir kez kurulur.
  if (acik !== sonAcik) {
    setSonAcik(acik);
    if (acik) {
      setAd(duzenleniyor ? (kayitli.acik?.ad ?? '') : '');
      setEkip(duzenleniyor ? (kayitli.acik?.ekip ?? false) : false);
      setSilOnayi(false);
      islem.reset();
    }
  }

  function kaydet(olay: FormEvent) {
    olay.preventDefault();
    if (islem.isPending) return;
    if (duzenleniyor && kayitli.acik) {
      const { kod, surum } = kayitli.acik;
      islem.mutate({ is: 'degistir', kod, surum, ad, ekip }, { onSuccess: pencereKapat });
      return;
    }
    const { ayar } = kayitli;
    islem.mutate(
      { is: 'ekle', ad, ekip, ayar },
      {
        onSuccess: (yeni) => {
          pencereKapat();
          if (yeni?.kod) kayitli.ac({ kod: yeni.kod, ayar });
        },
      },
    );
  }

  function sil() {
    if (!kayitli.acik) return;
    islem.mutate(
      { is: 'sil', kod: kayitli.acik.kod },
      {
        onSuccess: () => {
          pencereKapat();
          kayitli.ac(null);
        },
      },
    );
  }

  const hata = islem.error ? (hataMesaji(islem.error) ?? t('crm:durum.islemHatasi')) : null;
  return (
    <ListePenceresi
      acik={acik}
      kapat={pencereKapat}
      baslik={
        duzenleniyor ? t('crm:kayitliGorunum.duzenleBaslik') : t('crm:kayitliGorunum.yeniBaslik')
      }
      genislik="26rem"
      alt={
        <>
          {duzenleniyor ? (
            <IkincilDugme
              loading={islem.isPending && silOnayi}
              onClick={() => (silOnayi ? sil() : setSilOnayi(true))}
            >
              {silOnayi ? t('crm:kayitliGorunum.silOnay') : t('crm:kayitliGorunum.sil')}
            </IkincilDugme>
          ) : (
            <IkincilDugme onClick={pencereKapat}>{t('crm:topluIslem.vazgec')}</IkincilDugme>
          )}
          <AnaDugme htmlType="submit" form={formKimligi} loading={islem.isPending && !silOnayi}>
            {t('crm:kayitliGorunum.kaydet')}
          </AnaDugme>
        </>
      }
    >
      <form id={formKimligi} className={stiller.form} onSubmit={kaydet}>
        {duzenleniyor ? null : (
          <p className={listeStilleri.not}>{t('crm:kayitliGorunum.aciklama')}</p>
        )}
        <label className={stiller.alan} htmlFor={adKimligi}>
          {t('crm:kayitliGorunum.ad')}
          <Input
            id={adKimligi}
            className={stiller.kutu}
            value={ad}
            maxLength={AD_SINIRI}
            autoComplete="off"
            aria-invalid={hata ? true : undefined}
            aria-describedby={hata ? hataKimligi : undefined}
            onChange={(olay) => setAd(olay.target.value)}
          />
        </label>
        {kayitli.paylasabilir ? (
          <Checkbox
            className={stiller.onay}
            checked={ekip}
            onChange={(olay) => setEkip(olay.target.checked)}
          >
            {t('crm:kayitliGorunum.ekip')}
          </Checkbox>
        ) : null}
        {silOnayi ? (
          <p className={listeStilleri.not} role="status">
            {kayitli.acik?.ekip
              ? t('crm:kayitliGorunum.ekipSilAciklama')
              : t('crm:kayitliGorunum.silAciklama')}
          </p>
        ) : null}
        {hata ? (
          <p id={hataKimligi} className={listeStilleri.hata} role="alert">
            {hata}
          </p>
        ) : null}
      </form>
    </ListePenceresi>
  );
}
