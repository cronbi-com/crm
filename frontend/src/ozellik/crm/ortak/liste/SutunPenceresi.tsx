import { Checkbox } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ArrowDownIcon, ArrowUpIcon } from '@/tasarim/simge';
import { AlanSimgesi } from './AlanSimgesi';
import { AlanlarYok } from './FiltreDurumlari';
import stiller from './liste.module.css';
import { ListePenceresi } from './ListePenceresi';
import type { ListeDenetimi } from './useListeDenetimi';

/** Tablonun sütunları. Kullanıcı sütun ekler, çıkarır ve sırasını değiştirir. */
export function SutunPenceresi({ denetim }: { denetim: ListeDenetimi }) {
  const { t } = useTranslation();
  const { alanlar } = denetim;
  const acik = denetim.pencere === 'sutunlar';
  const [secim, setSecim] = useState<readonly string[]>([]);
  /** Satırların yeri pencere açıkken yalnız ok düğmeleriyle değişir. İşaret kalkınca satır kaçmaz. */
  const [dizilis, setDizilis] = useState<readonly string[]>([]);
  const [hazir, setHazir] = useState(false);
  const [haber, setHaber] = useState('');

  // Seçim, pencere açık ve alanlar gelmişken bir kez kurulur. Alanlar gelmeden uygulanan boş seçim sütunları silerdi.
  if (hazir !== (acik && alanlar.length > 0)) {
    setHazir(!hazir);
    if (!hazir) {
      const gorunen = denetim.sutunlar.map((a) => a.alan);
      setSecim(gorunen);
      setHaber('');
      setDizilis([
        ...gorunen,
        ...alanlar.map((a) => a.alan).filter((alan) => !gorunen.includes(alan)),
      ]);
    }
  }
  const ilkAlan = alanlar[0]?.alan;

  function tasi(sira: number, yon: -1 | 1, dugme: HTMLElement) {
    const yeni = [...dizilis];
    const [cikan] = yeni.splice(sira, 1);
    if (cikan === undefined) return;
    yeni.splice(sira + yon, 0, cikan);
    setDizilis(yeni);
    const ad = alanlar.find((a) => a.alan === cikan)?.ad ?? '';
    setHaber(t('crm:sutunlar.tasindi', { ad, sira: sira + yon + 1 }));
    // Satır yer değiştirince odak kaybolur. Sona gelen düğme kapanır, o zaman odak öteki oka geçer.
    requestAnimationFrame(() => {
      const oklar = Array.from(dugme.parentElement?.querySelectorAll('button') ?? []);
      (oklar.find((d) => d === dugme && !d.disabled) ?? oklar.find((d) => !d.disabled))?.focus();
    });
  }

  return (
    <ListePenceresi
      acik={acik}
      kapat={denetim.pencereKapat}
      baslik={t('crm:sutunlar.baslik')}
      genislik="26rem"
      alt={
        <>
          <IkincilDugme
            disabled={!denetim.sutunSecildi}
            title={t('crm:sutunlar.ilkHal')}
            onClick={() => {
              denetim.pencereKapat();
              denetim.sutunlariYaz(null);
            }}
          >
            {t('crm:sutunlar.sifirla')}
          </IkincilDugme>
          <AnaDugme
            disabled={!hazir}
            onClick={() => {
              denetim.pencereKapat();
              denetim.sutunlariYaz(dizilis.filter((alan) => secim.includes(alan)));
            }}
          >
            {t('crm:sutunlar.uygula')}
          </AnaDugme>
        </>
      }
    >
      {acik && !hazir ? <AlanlarYok denetim={denetim} /> : null}
      <ul className={stiller.sutunlar} aria-label={t('crm:sutunlar.baslik')}>
        {dizilis.map((ad, i) => {
          const alan = alanlar.find((a) => a.alan === ad);
          if (!alan) return null;
          const sabit = ad === ilkAlan;
          const yukari = t('crm:sutunlar.yukari', { ad: alan.ad });
          const asagi = t('crm:sutunlar.asagi', { ad: alan.ad });
          return (
            <li key={ad} className={stiller.sutun}>
              <Checkbox
                className={stiller.kutucuk}
                checked={sabit || secim.includes(ad)}
                disabled={sabit}
                title={sabit ? t('crm:sutunlar.hepGorunur') : undefined}
                onChange={(olay) =>
                  setSecim(olay.target.checked ? [...secim, ad] : secim.filter((x) => x !== ad))
                }
              >
                <span className={stiller.sira}>
                  <AlanSimgesi liste={denetim.liste} alan={alan} />
                  {alan.ad}
                </span>
              </Checkbox>
              <span className={stiller.oklar}>
                <IkincilDugme
                  className={stiller.simge}
                  icon={<ArrowUpIcon aria-hidden size="1.25em" />}
                  aria-label={yukari}
                  title={yukari}
                  disabled={i === 0}
                  onClick={(olay) => tasi(i, -1, olay.currentTarget)}
                />
                <IkincilDugme
                  className={stiller.simge}
                  icon={<ArrowDownIcon aria-hidden size="1.25em" />}
                  aria-label={asagi}
                  title={asagi}
                  disabled={i === dizilis.length - 1}
                  onClick={(olay) => tasi(i, 1, olay.currentTarget)}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <p className={stiller.gizli} role="status">
        {haber}
      </p>
    </ListePenceresi>
  );
}
