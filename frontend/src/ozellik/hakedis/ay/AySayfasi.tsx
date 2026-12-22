import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay as ayAdi } from '@/uygulama/bicim';
import { hakedisAyiAi } from '../parcalar/ai';
import { AyOzeti } from './AyOzeti';
import { BordroBolumu, OdulBolumu } from './OdemeBicimiBolumleri';
import { DuzeltmeBolumu, SatirBolumu } from './SatirBolumleri';
import { ayParametresi, geriAdresi, ortakParametresi, useAy } from './useAy';
import stiller from './AySayfasi.module.css';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';

/**
 * Aylık hakediş ekranı. Yalnız çizer.
 * Veri ve gruplama `useAy` görünüm modelindedir.
 */
export function AySayfasi() {
  const { t } = useTranslation();
  const parametreler: { ay?: unknown } = useParams({ strict: false });
  const arama: { ortak?: unknown } = useSearch({ strict: false });
  const ay = ayParametresi(parametreler.ay);
  const ortak = ortakParametresi(arama.ortak);
  const geri = geriAdresi(ay);
  const { soru } = useAdresBasligi('hakedis-ay');

  return (
    <div className={stiller.kok}>
      <SayfaBasligi
        baslik={t('hakedis:rotalar.hakedis-ay.baslik')}
        aciklama={soru}
        ust={
          <Link to={geri.yol} search={geri.arama} className={stiller.geri}>
            <ArrowLeftOutlined aria-hidden="true" />
            <span>{t('hakedis:ay.geriDon')}</span>
          </Link>
        }
      />
      {ay ? <AyIcerigi ay={ay} ortak={ortak} /> : null}
    </div>
  );
}

function AyIcerigi({ ay, ortak }: { ay: string; ortak: string | null }) {
  const { t } = useTranslation();
  const model = useAy(ay, ortak);

  if (model.durum === 'yukleniyor') {
    return <YukleniyorDurumu metin={t('hakedis:ortak.yukleniyor')} />;
  }
  if (model.durum === 'ortakYok') {
    return (
      <BosDurum
        baslik={t('hakedis:ay.ortakYok.baslik')}
        aciklama={t('hakedis:ay.ortakYok.aciklama')}
      />
    );
  }
  if (model.durum === 'hata') {
    return (
      <HataDurumu
        baslik={t('hakedis:ortak.hataBaslik')}
        aciklama={t('hakedis:ortak.hataAciklama')}
        tekrarDene={model.tekrarDene}
      />
    );
  }

  return (
    <>
      <AyOzeti model={model} ortak={ortak} />
      {model.bos ? (
        <BosDurum baslik={t('hakedis:ay.bos.baslik')} aciklama={t('hakedis:ay.bos.aciklama')} />
      ) : null}
      {model.gruplar.length > 0 || (model.ortaklar?.length ?? 0) > 0 ? (
        <SatirBolumu
          ay={ay}
          gruplar={model.gruplar}
          ortaklar={model.ortaklar}
          personel={model.personel}
        />
      ) : null}
      {model.duzeltmeler.length > 0 ? (
        <DuzeltmeBolumu satirlar={model.duzeltmeler} personel={model.personel} />
      ) : null}
      {model.bordro ? (
        <BordroBolumu
          bolum={model.bordro}
          personel={model.personel}
          ai={hakedisAyiAi(
            t,
            ay,
            ayAdi(ay),
            model.personel && ortak && model.ortakAdi ? { kod: ortak, ad: model.ortakAdi } : null,
          )}
        />
      ) : null}
      {model.oduller ? <OdulBolumu bolum={model.oduller} personel={model.personel} /> : null}
    </>
  );
}
