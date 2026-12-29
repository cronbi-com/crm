import type { TFunction } from 'i18next';
import { lazy, Suspense, useState } from 'react';
import type { ListeIsi } from '@/katalog/ListeDuzeni';
import { ArrowsDownUpIcon, ColumnsIcon, FunnelIcon, MapTrifoldIcon } from '@/tasarim/simge';
import { BOS_BOLGE, bolgeOku, bolgeSayisi, bolgeVarMi, bolgeyiYaz } from './bolgeSecimi';
import { EtkinFiltreler, FILTRE_DUGMESI } from './EtkinFiltreler';
import { GorunumSeridi } from './GorunumSeridi';
import { kuralSayisi } from './kosul';
import type { ListeDenetimi } from './useListeDenetimi';

const ListePencereleri = lazy(() => import('./ListePencereleri'));

/** Filtreyi ve sıralamayı kullanan görünümler. Ötekiler bütün kayıtları sayar. */
const FILTRELENEN = new Set(['liste', 'tablo', 'pano', 'bolunmus']);
export const filtreUygulanirMi = (gorunum: string) => FILTRELENEN.has(gorunum);

/** Araç satırındaki düğmeler. "Sütunlar" yalnız tabloda bir işe yarar, bu yüzden orada görünür. */
export function listeIsleri(t: TFunction, denetim: ListeDenetimi, gorunum: string): ListeIsi[] {
  const { kosul, siralar } = denetim;
  const bolgeli = bolgeVarMi(denetim.liste, denetim.alanlar);
  // Her koşul bir düğmede sayılır. Pencerenin düzenleyebildiği bölge koşulu "Bölge" düğmesindedir.
  const filtreSayisi = kuralSayisi(
    bolgeli && bolgeOku(kosul) ? bolgeyiYaz(kosul, BOS_BOLGE) : kosul,
  );
  const isler: ListeIsi[] = [
    {
      kod: 'filtre',
      kimlik: FILTRE_DUGMESI,
      etiket: t('crm:filtre.dugme'),
      simge: (
        <FunnelIcon aria-hidden size="1.25em" weight={filtreSayisi > 0 ? 'fill' : 'regular'} />
      ),
      sayi: filtreSayisi,
      sayiEtiketi: t('crm:filtre.dugmeEtkin', { sayi: filtreSayisi }),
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
  if (bolgeli) {
    const secili = bolgeSayisi(kosul);
    isler.splice(1, 0, {
      kod: 'bolge',
      etiket: t('crm:bolge.baslik'),
      simge: <MapTrifoldIcon aria-hidden size="1.25em" weight={secili > 0 ? 'fill' : 'regular'} />,
      sayi: secili,
      sayiEtiketi: t('crm:bolge.dugmeEtkin', { sayi: secili }),
      satirda: true,
      tikla: () => denetim.pencereAc('bolge'),
    });
  }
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
