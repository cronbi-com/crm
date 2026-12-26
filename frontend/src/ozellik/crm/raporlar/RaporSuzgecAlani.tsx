import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { tarih } from '@/uygulama/bicim';
import { GunKutusu } from '../ortak/liste/KuralDegeri';
import type { Rapor } from '../sorgular';
import { donemSecimiAdi } from './adlar';
import stiller from './rapor.module.css';
import { DONEM_SECIMLERI, type RaporSuzgeciModeli } from './useRaporSuzgeci';

/**
 * Raporun üstündeki süzgeç: dönem, kendi tarihleri ve satış temsilcisi.
 * Altındaki cümle hangi günlerin sayıldığını ve hangi sayıların değişmediğini söyler.
 */
export function RaporSuzgecAlani({
  model,
  aralik,
}: {
  model: RaporSuzgeciModeli;
  aralik: Rapor['donem'];
}) {
  const { t } = useTranslation();
  let not: string | null = null;
  if (model.siraYanlis) not = t('crm:rapor.suzgec.siraYanlis');
  else if (model.gunEksik) not = t('crm:rapor.suzgec.gunSecin');
  const secenekler = [
    { value: '', label: t('crm:rapor.suzgec.butunTemsilciler') },
    ...model.secenekler.map((k) => ({ value: k.kod, label: k.ad })),
  ];
  // Adresteki temsilci listede yoksa kutu kodu değil, "Bütün temsilciler" seçeneğini sunar.
  const taninan = secenekler.some((s) => s.value === (model.sorumlu ?? ''));

  return (
    <section className={stiller.suzgec} aria-label={t('crm:rapor.suzgec.baslik')}>
      <div className={stiller.kutular}>
        <MarkaliSecim
          etiket={t('crm:rapor.suzgec.donem')}
          options={DONEM_SECIMLERI.map((d) => ({
            value: d,
            label: donemSecimiAdi(t, d),
          }))}
          value={model.donem}
          onChange={(deger) => model.donemSec(DONEM_SECIMLERI.find((d) => d === deger) ?? 'hepsi')}
        />
        {model.temsilciSecilir ? (
          <MarkaliSecim
            etiket={t('crm:rapor.suzgec.temsilci')}
            options={secenekler}
            value={taninan ? (model.sorumlu ?? '') : undefined}
            placeholder={t('crm:rapor.suzgec.temsilci')}
            onChange={model.sorumluSec}
            showSearch={{ optionFilterProp: 'label' }}
          />
        ) : null}
        {model.donem === 'aralik' ? (
          <>
            <GunKutusu
              etiket={t('crm:rapor.suzgec.baslangic')}
              deger={model.baslangic}
              onDegis={model.baslangicSec}
            />
            <GunKutusu
              etiket={t('crm:rapor.suzgec.bitis')}
              deger={model.bitis}
              onDegis={model.bitisSec}
            />
          </>
        ) : null}
      </div>
      <p className={stiller.not} role="status">
        {not ??
          (aralik && model.donem !== 'hepsi'
            ? `${t('crm:rapor.suzgec.aralik', {
                baslangic: tarih(aralik.baslangic),
                bitis: tarih(aralik.bitis),
              })} ${t('crm:rapor.suzgec.acikAciklama')}`
            : null)}
      </p>
    </section>
  );
}
