import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { ArrowCounterClockwiseIcon } from '@/tasarim/simge';
import stiller from '../ortak/crm.module.css';
import { AyarSatiri, AyarSatirlari } from '../ortak/duzen';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { useSilinenKayitlar, type SilinenKayitlarModeli } from './useSilinenKayitlar';

function Icerik({ model }: { model: SilinenKayitlarModeli }) {
  const { t } = useTranslation();
  const sonucKutusu = useRef<HTMLDivElement>(null);
  const kaydaGiden = useRef<HTMLAnchorElement>(null);
  const { sonuc } = model;
  // Geri alınan satır düğmesiyle birlikte kaybolur. Odak sonuca geçer.
  useLayoutEffect(() => {
    if (sonuc) (kaydaGiden.current ?? sonucKutusu.current)?.focus();
  }, [sonuc]);
  return (
    <>
      <section className={stiller.suzgecSatiri} aria-label={t('crm:silinenler.suzgecBasligi')}>
        {/* Liste sanal değildir. Böylece bütün seçenekler klavyeyle ve ekran okuyucuyla okunur. */}
        <MarkaliSecim
          etiket={t('crm:silinenler.turEtiketi')}
          kisaEtiket={t('crm:silinenler.turKisa')}
          value={model.seciliTur}
          onChange={(deger) => model.turSec(deger)}
          options={model.turSecenekleri}
          virtual={false}
        />
      </section>
      <Bolum baslik={t('crm:silinenler.liste')} gizliBaslik>
        <p role="status" className={stiller.cumle}>
          {model.cumle}
        </p>
        <div ref={sonucKutusu} tabIndex={-1}>
          <IslemDurumu sonuc={model.sonuc?.cumle ?? null} hata={model.hata} />
          {model.sonuc?.adres ? (
            <Link ref={kaydaGiden} to={model.sonuc.adres} className={stiller.kayitBaglantisi}>
              {t('crm:silme.kaydiAc')}
            </Link>
          ) : null}
        </div>
        {model.satirlar.length > 0 ? (
          <AyarSatirlari etiket={t('crm:silinenler.liste')}>
            {model.satirlar.map((satir) => (
              <AyarSatiri
                key={satir.kod}
                kod={satir.kod}
                ad={satir.ad}
                durum={<span className={stiller.ikincilCumle}>{satir.turAdi}</span>}
                altBilgi={<p className={stiller.ikincilCumle}>{satir.cumle}</p>}
                eylemler={
                  satir.engel === null ? (
                    <IkincilDugme
                      aria-label={t('crm:silme.geriAlAdi', { ad: satir.ad })}
                      icon={<ArrowCounterClockwiseIcon aria-hidden size="1.25em" />}
                      loading={satir.bekliyor}
                      onClick={() => model.geriAl(satir.kod, satir.ad)}
                    >
                      {t('crm:silme.geriAl')}
                    </IkincilDugme>
                  ) : null
                }
                alt={satir.engel ? <p className={stiller.cumle}>{satir.engel}</p> : null}
              />
            ))}
          </AyarSatirlari>
        ) : null}
        {model.oncekiSayfa || model.sonrakiSayfa ? (
          <nav className={stiller.eylemler} aria-label={t('crm:silinenler.sayfalar')}>
            {model.oncekiSayfa ? (
              <Link to={model.adres} search={model.oncekiSayfa} className={stiller.kayitBaglantisi}>
                <LeftOutlined aria-hidden="true" />
                {t('crm:denetim.onceki')}
              </Link>
            ) : null}
            {model.sonrakiSayfa ? (
              <Link
                to={model.adres}
                search={model.sonrakiSayfa}
                className={stiller.kayitBaglantisi}
              >
                {t('crm:denetim.sonraki')}
                <RightOutlined aria-hidden="true" />
              </Link>
            ) : null}
          </nav>
        ) : null}
      </Bolum>
    </>
  );
}

/**
 * "Silinen kayıtlar" sayfası. İşletme sahibi ve operasyon ekibi görür.
 * Silinen kayıt burada durur. Geri alınan kayıt notları, görevleri ve dosyalarıyla döner.
 */
export default function SilinenKayitlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useSilinenKayitlar();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
      altBilgi={t('crm:silinenler.aciklama')}
    >
      <Icerik model={model} />
    </AyarSayfasi>
  );
}
