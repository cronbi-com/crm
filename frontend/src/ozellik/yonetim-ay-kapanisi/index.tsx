import { Link, useNavigate, useParams } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ay as ayMetni, sayi, tarihGunu, tutar } from '@/uygulama/bicim';
import type { AyKapanisi } from './model';
import { FarkGorunumu } from './parcalar/FarkGorunumu';
import { OnayPenceresi } from './parcalar/OnayPenceresi';
import {
  adimSozu,
  basariSozu,
  dugmeSozu,
  gecmisSozu,
  izinSozu,
  type KapanisAsamasi,
} from './parcalar/sozler';
import { useAyKapanisi } from './useAyKapanisi';
import stiller from './AyKapanisi.module.css';

/** Kapanış durumunu katalogdaki durum etiketiyle gösterir. */
function KapanisDurumu({ durum, t }: { durum: KapanisAsamasi; t: TFunction }) {
  switch (durum) {
    case 'acik':
      return <DurumEtiketi durum="acik" />;
    case 'on_kapanis':
      return <DurumEtiketi durum="bekliyor" metin={t('yonetim-ay-kapanisi:ozet.durumOnKapanis')} />;
    case 'onayli':
      return <DurumEtiketi durum="onayli" />;
    case 'odeme_talebi_acildi':
      return (
        <DurumEtiketi durum="kapandi" metin={t('yonetim-ay-kapanisi:ozet.durumOdemeTalebi')} />
      );
  }
}

function Ozet({ kapanis, ayAdi, t }: { kapanis: AyKapanisi; ayAdi: string; t: TFunction }) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {t('yonetim-ay-kapanisi:ozet.baslik', { ay: ayAdi })}
      </h2>
      <p className={stiller.cumle}>
        {t('yonetim-ay-kapanisi:ozet.hakedis', {
          sayi: sayi(kapanis.ortak_sayisi),
          tutar: tutar(kapanis.toplam_hakedis),
        })}
      </p>
      {kapanis.duzeltme_toplami !== 0 ? (
        <p className={stiller.cumle}>
          {t('yonetim-ay-kapanisi:ozet.duzeltme', { tutar: tutar(kapanis.duzeltme_toplami) })}
        </p>
      ) : null}
      <p className={stiller.durumSatiri}>
        <span>{t('yonetim-ay-kapanisi:ozet.durumGiris')}</span>
        <KapanisDurumu durum={kapanis.durum} t={t} />
      </p>
    </section>
  );
}

export default function YonetimAyKapanisiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { ay = '' } = useParams({ strict: false });
  const vm = useAyKapanisi(ay);
  const gecmisKimligi = useId();
  const eylemKimligi = useId();
  const farkKimligi = useId();
  const dugmeKabiRef = useRef<HTMLDivElement>(null);
  const durumRef = useRef<HTMLParagraphElement>(null);

  /** Adım bittiyse odak sonuç cümlesine, yoksa açan düğmeye döner. */
  const adimBitti = vm.diyalogIslemi !== null && vm.kapanis?.sonraki_islem !== vm.diyalogIslemi;
  const pencereKapandi = useCallback(() => {
    const dugme = dugmeKabiRef.current?.querySelector('button');
    if (adimBitti || !dugme) durumRef.current?.focus();
    else dugme.focus();
  }, [adimBitti]);

  useEffect(() => {
    if (vm.yetkiYok) void navigate({ to: '/yetki-yok', replace: true });
  }, [vm.yetkiYok, navigate]);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-ay-kapanisi:rotalar.${adresKimligi}.soru`)}
    />
  );

  const { kapanis } = vm;
  if (!kapanis) {
    let durum = <YukleniyorDurumu metin={t('yonetim-ay-kapanisi:yukleniyor')} />;
    if (vm.kayitYok) {
      durum = (
        <BosDurum
          baslik={t('yonetim-ay-kapanisi:kayitYok.baslik')}
          aciklama={t('yonetim-ay-kapanisi:kayitYok.aciklama')}
        />
      );
    } else if (vm.hata) {
      durum = <HataDurumu tekrarDene={vm.tekrarDene} />;
    }
    return (
      <div className={stiller.kok}>
        {baslik}
        {durum}
      </div>
    );
  }

  const ayAdi = ayMetni(kapanis.ay);
  const { eylem } = vm;

  return (
    <div className={stiller.kok}>
      {baslik}
      <Ozet kapanis={kapanis} ayAdi={ayAdi} t={t} />

      {kapanis.engeller.length > 0 ? (
        <UyariKutusu baslik={t('yonetim-ay-kapanisi:engel.baslik')}>
          <ul className={stiller.liste}>
            {kapanis.engeller.map((engel) => (
              <li key={engel}>{engel}</li>
            ))}
          </ul>
        </UyariKutusu>
      ) : null}

      <section className={stiller.bolum}>
        <NumaraliAdimlar
          baslik={t('yonetim-ay-kapanisi:adimlar.baslik')}
          adimlar={vm.adimlar.map((a) => ({ metin: adimSozu(t, a.asama), durum: a.durum }))}
        />
        <h3 id={gecmisKimligi} className={stiller.altBaslik}>
          {t('yonetim-ay-kapanisi:gecmis.baslik')}
        </h3>
        <ul className={stiller.liste} aria-labelledby={gecmisKimligi}>
          {kapanis.gecmis.map((adim) => (
            <li key={`${adim.durum}-${adim.tarih}`}>
              {gecmisSozu(t, adim.durum, tarihGunu(adim.tarih), adim.kisi)}
            </li>
          ))}
        </ul>
      </section>

      <section className={stiller.bolum} aria-labelledby={eylemKimligi}>
        <h2 id={eylemKimligi} className={stiller.baslik}>
          {t('yonetim-ay-kapanisi:eylem.baslik')}
        </h2>
        <p role="status" className={stiller.cumle} ref={durumRef} tabIndex={-1}>
          {vm.sonIslem ? basariSozu(t, vm.sonIslem) : null}
        </p>
        {vm.islemHatasi ? (
          <UyariKutusu>
            {vm.islemHatasi.mesaj ?? t('yonetim-ay-kapanisi:eylem.genelHata')}
          </UyariKutusu>
        ) : null}
        {eylem?.yapabilir ? (
          <div ref={dugmeKabiRef}>
            <AnaDugme className={stiller.eylem} onClick={vm.diyaloguAc} disabled={vm.bekliyor}>
              {dugmeSozu(t, eylem.islem)}
            </AnaDugme>
          </div>
        ) : null}
        {vm.diyalogIslemi ? (
          <OnayPenceresi
            islem={vm.diyalogIslemi}
            ayAdi={ayAdi}
            acik={vm.diyalogAcik}
            bekliyor={vm.bekliyor}
            onayla={vm.onayla}
            vazgec={vm.diyaloguKapat}
            kapandi={pencereKapandi}
          />
        ) : null}
        {eylem && !eylem.yapabilir ? <BilgiKutusu>{izinSozu(t, eylem.islem)}</BilgiKutusu> : null}
        {!eylem && kapanis.engeller.length > 0 ? (
          <BilgiKutusu>{t('yonetim-ay-kapanisi:eylem.beklemede')}</BilgiKutusu>
        ) : null}
        {vm.odemeBaglantisi ? (
          <>
            <p className={stiller.cumle}>{t('yonetim-ay-kapanisi:eylem.bitti')}</p>
            <Link className={stiller.baglanti} to="/yonetim/odemeler" search={{ ay: kapanis.ay }}>
              {t('yonetim-ay-kapanisi:eylem.odemelereGit')}
            </Link>
          </>
        ) : null}
      </section>

      <section className={stiller.bolum} aria-labelledby={farkKimligi}>
        <h2 id={farkKimligi} className={stiller.baslik}>
          {t('yonetim-ay-kapanisi:farklar.baslik')}
        </h2>
        {vm.farkGorunumu === 'oncesi' ? (
          <BilgiKutusu>{t('yonetim-ay-kapanisi:farklar.oncesi')}</BilgiKutusu>
        ) : null}
        {vm.farkGorunumu === 'yok' ? (
          <p className={stiller.cumle}>{t('yonetim-ay-kapanisi:farklar.yok')}</p>
        ) : null}
        {vm.farkGorunumu === 'liste' ? (
          <FarkGorunumu farklar={kapanis.farklar} ay={kapanis.ay} ayAdi={ayAdi} />
        ) : null}
      </section>
    </div>
  );
}
