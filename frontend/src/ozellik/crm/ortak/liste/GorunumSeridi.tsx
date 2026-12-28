import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { BookmarkSimpleIcon, PencilSimpleIcon, UsersThreeIcon } from '@/tasarim/simge';
import { hataMesaji } from '../model';
import stiller from './gorunum.module.css';
import { kaydedilirMi, useGorunumIslemi } from './kayitliGorunum';
import type { ListeDenetimi } from './useListeDenetimi';

/**
 * Kayıtlı görünümlerin şeridi. Kullanıcı listeyi değiştirince "Görünümü kaydedin" düğmesi burada çıkar.
 * Saklanan görünüm yoksa ve liste ilk hâlindeyse şerit çizilmez.
 * Şerit tek satırdır. Sığmayan görünümler şeridin içinde yana kayar, sayfa taşmaz.
 */
export function GorunumSeridi({ denetim }: { denetim: ListeDenetimi }) {
  const { gorunumler, ayar } = denetim.kayitli;
  if (gorunumler.length === 0 && !kaydedilirMi(ayar)) return null;
  return <Serit denetim={denetim} />;
}

function Serit({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  const { gorunumler, acik, ayar, degisti, ac } = denetim.kayitli;
  const islem = useGorunumIslemi(denetim.liste);
  return (
    <div className={stiller.serit} data-parca="gorunum-seridi">
      {gorunumler.length > 0 ? (
        <div className={stiller.gorunumler} role="group" aria-label={t('crm:kayitliGorunum.serit')}>
          <button
            type="button"
            className={stiller.gorunum}
            aria-pressed={acik === null}
            onClick={() => ac(null)}
          >
            {t('crm:kayitliGorunum.hepsi')}
          </button>
          {gorunumler.map((g) => (
            <button
              key={g.kod}
              type="button"
              className={stiller.gorunum}
              aria-pressed={g.kod === acik?.kod}
              onClick={() => ac(g)}
            >
              {g.ekip ? (
                <>
                  <UsersThreeIcon aria-hidden size="1.25em" />
                  <span className={stiller.gizli}>{t('crm:kayitliGorunum.ekipli')}: </span>
                </>
              ) : null}
              {g.ad}
            </button>
          ))}
        </div>
      ) : null}
      {acik === null && kaydedilirMi(ayar) ? (
        <IkincilDugme
          icon={<BookmarkSimpleIcon aria-hidden size="1.25em" />}
          aria-haspopup="dialog"
          onClick={() => denetim.pencereAc('gorunum-kaydet')}
        >
          {t('crm:kayitliGorunum.dugme')}
        </IkincilDugme>
      ) : null}
      {acik?.degistirebilir ? (
        <EylemSatiri>
          {degisti ? (
            <IkincilDugme
              loading={islem.isPending}
              onClick={() =>
                islem.mutate({ is: 'degistir', kod: acik.kod, surum: acik.surum, ayar })
              }
            >
              {t('crm:kayitliGorunum.degisikligiKaydet')}
            </IkincilDugme>
          ) : null}
          <IkincilDugme
            yalnizSimge
            icon={<PencilSimpleIcon aria-hidden size="1.25em" />}
            aria-label={t('crm:kayitliGorunum.duzenle', { ad: acik.ad })}
            title={t('crm:kayitliGorunum.duzenle', { ad: acik.ad })}
            aria-haspopup="dialog"
            onClick={() => denetim.pencereAc('gorunum-duzenle')}
          />
        </EylemSatiri>
      ) : null}
      {islem.error ? (
        <p className={stiller.hata} role="alert">
          {hataMesaji(islem.error) ?? t('crm:durum.islemHatasi')}
        </p>
      ) : null}
    </div>
  );
}
