import type { TFunction } from 'i18next';
import { lazy, Suspense, useState } from 'react';
import type { ListeIsi } from '@/katalog/ListeDuzeni';
import { ArrowsDownUpIcon, ColumnsIcon, FunnelIcon } from '@/tasarim/simge';
import { EtkinFiltreler, FILTRE_DUGMESI } from './EtkinFiltreler';
import { GorunumSeridi } from './GorunumSeridi';
import type { ListeDenetimi } from './useListeDenetimi';

const ListePencereleri = lazy(() => import('./ListePencereleri'));

/** Filtreyi ve sıralamayı kullanan görünümler. Ötekiler bütün kayıtları sayar. */
const FILTRELENEN = new Set(['liste', 'tablo', 'pano', 'bolunmus']);
export const filtreUygulanirMi = (gorunum: string) => FILTRELENEN.has(gorunum);

/** Araç satırındaki düğmeler. "Sütunlar" yalnız tabloda bir işe yarar, bu yüzden orada görünür. */
export function listeIsleri(t: TFunction, denetim: ListeDenetimi, gorunum: string): ListeIsi[] {
  const { kuralSayisi, siralar } = denetim;
  const isler: ListeIsi[] = [
    {
      kod: 'filtre',
      kimlik: FILTRE_DUGMESI,
      etiket: t('crm:filtre.dugme'),
      simge: <FunnelIcon aria-hidden size="1.25em" weight={kuralSayisi > 0 ? 'fill' : 'regular'} />,
      sayi: kuralSayisi,
      sayiEtiketi: t('crm:filtre.dugmeEtkin', { sayi: kuralSayisi }),
      tikla: () => denetim.pencereAc('filtre'),
    },
    {
      kod: 'sirala',
      etiket: t('crm:sirala.dugme'),
      simge: <ArrowsDownUpIcon aria-hidden size="1.25em" />,
      sayi: siralar.length,
      sayiEtiketi: t('crm:sirala.dugmeEtkin', { sayi: siralar.length }),
      tikla: () => denetim.pencereAc('sirala'),
    },
  ];
  if (gorunum === 'tablo') {
    isler.push({
      kod: 'sutunlar',
      etiket: t('crm:sutunlar.dugme'),
      simge: <ColumnsIcon aria-hidden size="1.25em" />,
      sayi: 0,
      sayiEtiketi: '',
      tikla: () => denetim.pencereAc('sutunlar'),
    });
  }
  return isler;
}

/** Kayıtlı görünümlerin şeridi, etkin filtre çubuğu ve pencereler. Pencerelerin kodu ilk açılışta iner. */
export function ListeEkleri({
  denetim,
  gorunum,
  toplam,
}: {
  denetim: ListeDenetimi;
  gorunum: string;
  toplam: number | null;
}) {
  const [acildi, setAcildi] = useState(false);
  if (denetim.pencere && !acildi) setAcildi(true);
  // Görev panosu açık ve tamamlanan görevleri birlikte gösterir. Sayılar da ikisini sayar.
  const penceredeki =
    denetim.liste === 'gorev' && gorunum === 'pano' ? { ...denetim, baglam: {} } : denetim;
  return (
    <>
      <GorunumSeridi denetim={denetim} />
      <EtkinFiltreler denetim={denetim} toplam={toplam} uygulanmaz={!filtreUygulanirMi(gorunum)} />
      {acildi ? (
        <Suspense fallback={null}>
          <ListePencereleri denetim={penceredeki} sayili={filtreUygulanirMi(gorunum)} />
        </Suspense>
      ) : null}
    </>
  );
}
