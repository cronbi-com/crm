import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay, tarihGunu } from '@/uygulama/bicim';
import type { OdemeTalebi } from '../sorgular';
import { useOrtakOdemeSekmesi } from '../useOrtakSekmeleri';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { talepAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

const TUTAR = '{{tutar}}';

const ETIKETLER: Record<OdemeTalebi['durum'], EtiketDurumu> = {
  bekliyor: 'bekliyor',
  onaylandi: 'onayli',
  odendi: 'odendi',
};

function TalepSatiri({ talep }: { talep: OdemeTalebi }) {
  const { t } = useTranslation();
  const durumMetni = {
    bekliyor: t('yonetim-ortaklar:telefon.odeme.durum.bekliyor'),
    onaylandi: t('yonetim-ortaklar:telefon.odeme.durum.onaylandi'),
    odendi: t('yonetim-ortaklar:telefon.odeme.durum.odendi'),
  }[talep.durum];
  const bicimMetni = {
    nakit: t('yonetim-ortaklar:telefon.odeme.bicim.nakit'),
    ucretsiz_kullanim: t('yonetim-ortaklar:telefon.odeme.bicim.ucretsiz_kullanim'),
    bordro: t('yonetim-ortaklar:telefon.odeme.bicim.bordro'),
  }[talep.odeme_bicimi];
  const belgeMetni = {
    bekleniyor: t('yonetim-ortaklar:telefon.odeme.belge.bekleniyor'),
    geldi: t('yonetim-ortaklar:telefon.odeme.belge.geldi'),
    gerekmiyor: t('yonetim-ortaklar:telefon.odeme.belge.gerekmiyor'),
  }[talep.belge_durumu];
  const odenecek = talep.dokum?.odenecek;
  const ai = talepAi(t, talep.no);
  const icerik = yalnizBaglam(ai);
  return (
    <li
      className={stiller.satir}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h3 className={stiller.satirBasligi}>{ay(talep.ay)}</h3>
      </AiBaslikSatiri>
      <div className={stiller.etiketler}>
        <DurumEtiketi durum={ETIKETLER[talep.durum]} metin={durumMetni} ai={icerik} />
      </div>
      <p className={stiller.cumle}>
        <TutarCumlesi
          deger={talep.tutar}
          kalip={t('yonetim-ortaklar:telefon.odeme.tutar', { ay: ay(talep.ay), tutar: TUTAR })}
          ai={icerik}
        />
      </p>
      {odenecek !== null && odenecek !== undefined ? (
        <p className={stiller.ikincilCumle}>
          <TutarCumlesi
            deger={odenecek}
            vurgu={false}
            kalip={t('yonetim-ortaklar:telefon.odeme.odenecek', { tutar: TUTAR })}
            ai={icerik}
          />
        </p>
      ) : null}
      <p className={stiller.ikincilCumle}>
        {talep.durum === 'odendi'
          ? t('yonetim-ortaklar:telefon.odeme.odendiGun', { tarih: tarihGunu(talep.odeme_tarihi) })
          : t('yonetim-ortaklar:telefon.odeme.odenecekGun', {
              tarih: tarihGunu(talep.odeme_tarihi),
            })}
      </p>
      <p className={stiller.ikincilCumle}>{bicimMetni}</p>
      <p className={stiller.ikincilCumle}>{belgeMetni}</p>
    </li>
  );
}

/** Ödemeler sekmesi. Sekme ilk açılınca yüklenir ve sorgusunu o zaman gönderir. */
export default function OdemelerSekmesi({ kod, ad }: { kod: string; ad: string }) {
  const { t } = useTranslation();
  const model = useOrtakOdemeSekmesi(kod);

  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'yasak') {
    return (
      <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
    );
  }
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return <BosDurum baslik={t('yonetim-ortaklar:telefon.odeme.bos', { ad })} />;
  }
  return (
    <section className={stiller.bolum} aria-label={t('yonetim-ortaklar:telefon.sekme.odemeler')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>
          {t('yonetim-ortaklar:telefon.odeme.sayi', { sayi: model.sayi })}
        </p>
        <p className={stiller.ikincilCumle}>
          {model.bekleyenSayisi > 0
            ? t('yonetim-ortaklar:telefon.odeme.bekleyen', { sayi: model.bekleyenSayisi })
            : t('yonetim-ortaklar:telefon.odeme.bekleyenYok')}
        </p>
      </div>
      <ul className={stiller.liste}>
        {model.talepler.map((talep) => (
          <TalepSatiri key={talep.no} talep={talep} />
        ))}
      </ul>
    </section>
  );
}
