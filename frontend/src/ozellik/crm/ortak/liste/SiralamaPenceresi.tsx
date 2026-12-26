import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EN_COK_SIRA } from '@/baglanti/api/crmListeIslemleri';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { ArrowDownIcon, ArrowUpIcon, PlusIcon, TrashIcon } from '@/tasarim/simge';
import { yonAdi } from './cumleler';
import { AlanlarYok } from './FiltreDurumlari';
import type { Sira } from './kosul';
import stiller from './liste.module.css';
import { komsuyaOdaklan, ListePenceresi } from './ListePenceresi';
import type { ListeDenetimi } from './useListeDenetimi';

/** Sıralama penceresi. Kullanıcı en çok üç alan seçer. İlk alan eşitse sıraya ikinci alan karar verir. */
export function SiralamaPenceresi({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  const { alanlar } = denetim;
  const acik = denetim.pencere === 'sirala';
  const [siralar, setSiralar] = useState<readonly Sira[]>([]);
  const [hazir, setHazir] = useState(false);
  // Sıralama, pencere açık ve alanlar gelmişken bir kez kurulur.
  if (hazir !== (acik && alanlar.length > 0)) {
    setHazir(!hazir);
    if (!hazir) {
      const gecerli = denetim.siralar.filter((s) => alanlar.some((a) => a.alan === s.alan));
      const [ilk] = alanlar;
      setSiralar(gecerli.length > 0 || !ilk ? gecerli : [{ alan: ilk.alan, ters: false }]);
    }
  }
  const bosta = alanlar.filter((a) => !siralar.some((s) => s.alan === a.alan));
  const degistir = (sira: number, yeni: Sira) =>
    setSiralar(siralar.map((s, i) => (i === sira ? yeni : s)));

  return (
    <ListePenceresi
      acik={acik}
      kapat={denetim.pencereKapat}
      baslik={t('crm:sirala.baslik')}
      genislik="36rem"
      alt={
        <>
          <IkincilDugme onClick={() => setSiralar([])}>{t('crm:filtre.temizle')}</IkincilDugme>
          <AnaDugme
            disabled={!hazir}
            onClick={() => {
              denetim.pencereKapat();
              denetim.siralaYaz(siralar);
            }}
          >
            {t('crm:sirala.uygula')}
          </AnaDugme>
        </>
      }
    >
      <div className={stiller.satirlar} data-parca="satirlar">
        {acik && !hazir ? <AlanlarYok denetim={denetim} /> : null}
        {hazir && siralar.length === 0 ? (
          <p className={stiller.not}>{t('crm:sirala.yok')}</p>
        ) : null}
        {siralar.map((s, i) => {
          const alan = alanlar.find((a) => a.alan === s.alan);
          if (!alan) return null;
          const ad = t('crm:sirala.siraAdi', { sira: i + 1 });
          return (
            <fieldset key={s.alan} className={stiller.kural}>
              <legend className={stiller.gizli}>{ad}</legend>
              <div className={stiller.siraAlanlari}>
                <MarkaliSecim
                  etiket={t('crm:filtre.alan')}
                  gizliEtiket
                  value={s.alan}
                  options={alanlar
                    .filter((a) => a === alan || bosta.includes(a))
                    .map((a) => ({ value: a.alan, label: a.ad }))}
                  onChange={(yeni) => degistir(i, { alan: yeni, ters: s.ters })}
                />
                <SekmeGrubu<string>
                  aria-label={t('crm:sirala.yon.etiket')}
                  blok
                  value={s.ters ? 'ters' : 'duz'}
                  options={[
                    {
                      value: 'duz',
                      icon: <ArrowUpIcon aria-hidden />,
                      label: yonAdi(t, alan.tur, false),
                    },
                    {
                      value: 'ters',
                      icon: <ArrowDownIcon aria-hidden />,
                      label: yonAdi(t, alan.tur, true),
                    },
                  ]}
                  onChange={(x) => degistir(i, { ...s, ters: x === 'ters' })}
                />
                <IkincilDugme
                  yalnizSimge
                  icon={<TrashIcon aria-hidden size="1.25em" />}
                  aria-label={t('crm:filtre.kuraliCikar', { ad })}
                  title={t('crm:filtre.kuraliCikar', { ad })}
                  data-parca="cikar"
                  onClick={(olay) => {
                    komsuyaOdaklan(olay.currentTarget);
                    setSiralar(siralar.filter((_, j) => j !== i));
                  }}
                />
              </div>
            </fieldset>
          );
        })}
        {siralar.length < EN_COK_SIRA && bosta[0] ? (
          <EylemSatiri>
            <IkincilDugme
              icon={<PlusIcon aria-hidden />}
              aria-label={t('crm:sirala.ekle')}
              data-parca="ekle"
              onClick={() => {
                const [yeni] = bosta;
                if (yeni) setSiralar([...siralar, { alan: yeni.alan, ters: false }]);
              }}
            >
              {t('crm:filtre.alan')}
            </IkincilDugme>
          </EylemSatiri>
        ) : null}
      </div>
    </ListePenceresi>
  );
}
