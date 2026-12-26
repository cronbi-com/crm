import { useTranslation } from 'react-i18next';
import { DONEMLER } from '@/baglanti/api/crmListeIslemleri';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { donemAdi } from './liste/cumleler';
import { sutunDurumu, sutunKuraliniYaz } from './liste/kosul';
import type { ListeDenetimi } from './liste/useListeDenetimi';
import stiller from './PanoSuzgeci.module.css';

const HEPSI = '';

/** Kullanıcı birden çok temsilcinin kaydını görüyor mu? Seçenekleri sunucu verir. */
export const cokSorumluMu = (denetim: ListeDenetimi): boolean =>
  (denetim.alanlar.find((a) => a.alan === 'sahip_adi')?.secenekler.length ?? 0) > 1;

/**
 * Panonun hızlı süzgeci: satış temsilcisi ve dönem. Listenin filtresini yazar, ayrı bir süzgeç kurmaz.
 * Bu yüzden seçim adreste durur ve filtre penceresinde de görünür.
 * Tek temsilcinin kaydını gören kişiye temsilci seçimi çizilmez.
 */
export function PanoSuzgeci({
  denetim,
  tarihAlani,
}: {
  denetim: ListeDenetimi;
  /** Dönemin baktığı gün. Örneğin adayın kayıt günü ya da fırsatın beklenen kapanışı. */
  tarihAlani: 'kayit_tarihi' | 'beklenen_kapanis';
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const temsilci = denetim.alanlar.find((a) => a.alan === 'sahip_adi');
  const tarih = denetim.alanlar.find((a) => a.alan === tarihAlani);
  if (!tarih) return null;

  const sahip = sutunDurumu(denetim.kosul, 'sahip_adi');
  const donem = sutunDurumu(denetim.kosul, tarihAlani);
  // Filtre penceresinden daha ayrıntılı bir kural kurulduysa kutu onu bozmaz, yalnız yerini söyler.
  const deger = (durum: typeof sahip, islem: string): { secili?: string; ayrintili: boolean } => {
    if (durum.tur === 'yok') return { ayrintili: false };
    if (durum.tur === 'ayrintili' || durum.kural.islem !== islem) return { ayrintili: true };
    const ham: unknown = durum.kural.deger;
    if (typeof ham === 'string') return { secili: ham, ayrintili: false };
    return Array.isArray(ham) && ham.length === 1
      ? { secili: String(ham[0]), ayrintili: false }
      : { ayrintili: true };
  };
  const sahipDegeri = deger(sahip, 'biri');
  const donemDegeri = deger(donem, 'donem');

  return (
    <div className={stiller.suzgec} role="group" aria-label={t('crm:panoSuzgeci.etiket')}>
      {temsilci && cokSorumluMu(denetim) ? (
        <MarkaliSecim
          etiket={t('crm:panoSuzgeci.temsilci')}
          gizliEtiket
          placeholder={
            sahipDegeri.ayrintili
              ? t('crm:panoSuzgeci.ayrintili')
              : t('crm:panoSuzgeci.temsilciKisa')
          }
          value={sahipDegeri.secili}
          options={[
            { value: HEPSI, label: t('crm:panoSuzgeci.butunTemsilciler') },
            ...temsilci.secenekler.map((s) => ({ value: s.kod, label: s.ad })),
          ]}
          popupMatchSelectWidth={false}
          showSearch={{ optionFilterProp: 'label' }}
          disabled={sahip.tur === 'ayrintili'}
          onChange={(kod) =>
            denetim.kosulYaz(
              sutunKuraliniYaz(
                denetim.kosul,
                'sahip_adi',
                kod === HEPSI ? null : { alan: 'sahip_adi', islem: 'biri', deger: [kod] },
              ),
            )
          }
        />
      ) : null}
      <MarkaliSecim
        etiket={t('crm:panoSuzgeci.donem', { alan: tarih.ad })}
        gizliEtiket
        placeholder={
          donemDegeri.ayrintili
            ? t('crm:panoSuzgeci.ayrintili')
            : telefonda
              ? t('crm:panoSuzgeci.donemKisa')
              : tarih.ad
        }
        value={donemDegeri.secili}
        options={[
          { value: HEPSI, label: t('crm:panoSuzgeci.butunTarihler') },
          ...DONEMLER.map((d) => ({ value: d, label: donemAdi(t, d) })),
        ]}
        popupMatchSelectWidth={false}
        disabled={donem.tur === 'ayrintili'}
        onChange={(kod) =>
          denetim.kosulYaz(
            sutunKuraliniYaz(
              denetim.kosul,
              tarihAlani,
              kod === HEPSI ? null : { alan: tarihAlani, islem: 'donem', deger: kod },
            ),
          )
        }
      />
    </div>
  );
}
