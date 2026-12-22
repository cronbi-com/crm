import { Link } from '@tanstack/react-router';
import { Collapse } from 'antd';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { tarihGunu } from '@/uygulama/bicim';
import { bolumAi, kuralAi } from '../ai';
import { useOrtakKuralSekmesi } from '../useOrtakSekmeleri';
import { Bolum } from './parcalar';
import stiller from './masaustu.module.css';

/**
 * Kurallar sekmesi. Solda yürürlükteki sürüm, sağda kural adımları durur.
 * Sekme ilk açılınca yüklenir. Kural metinleri sunucudan gelir.
 */
export default function KurallarSekmesi({ tur }: { tur: string }) {
  const { t } = useTranslation();
  const model = useOrtakKuralSekmesi(tur);

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }

  const { yururlukte, kural } = model;
  if (!yururlukte || !kural) {
    return (
      <BosDurum
        baslik={t('yonetim-ortaklar:telefon.kural.yok')}
        aciklama={t('yonetim-ortaklar:telefon.kural.yokAciklama')}
      />
    );
  }

  const ai = kuralAi(t, tur, model.turAdi ?? tur, kural.surum);
  const bloklarBasligi = t('yonetim-ortaklar:telefon.kural.bloklarBasligi');
  return (
    <div className={stiller.ikiSutun}>
      <div className={stiller.yuzey}>
        <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <h3 className={stiller.altBaslik}>
            {t('yonetim-ortaklar:telefon.kural.surum', {
              tur: model.turAdi ?? tur,
              surum: kural.surum,
            })}
          </h3>
        </AiBaslikSatiri>
        {kural.yururluk_tarihi ? (
          <p className={stiller.ikincilCumle}>
            {t('yonetim-ortaklar:telefon.kural.yururluk', {
              tarih: tarihGunu(kural.yururluk_tarihi),
            })}
          </p>
        ) : null}
        <p className={stiller.cumle}>{kural.aciklama}</p>
        <Link to={`/yonetim/turler/${tur}/kurallar/${kural.surum}`} className={stiller.baglanti}>
          {t('yonetim-ortaklar:telefon.kural.ac')}
        </Link>
      </div>
      <Bolum baslik={bloklarBasligi} ai={bolumAi(t, ai, bloklarBasligi)} duzey={3}>
        <p className={stiller.ikincilCumle}>
          {t('yonetim-ortaklar:masaustu.bloklarSayi', { sayi: kural.bloklar.length })}
        </p>
        <Collapse
          className={stiller.bloklar}
          bordered={false}
          items={kural.bloklar.map((blok) => ({
            key: String(blok.sira),
            label: t('yonetim-ortaklar:telefon.kural.blok', { sira: blok.sira, ad: blok.ad }),
            children: <p className={stiller.cumle}>{blok.aciklama}</p>,
          }))}
        />
      </Bolum>
    </div>
  );
}
