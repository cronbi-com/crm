import { Link } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { sayi } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import { IslemDurumu, kayitAdresi } from '../ortak/GorevListesi';
import { Sayfali } from '../ortak/Sayfali';
import { KarsilastirmaPenceresi } from './KarsilastirmaPenceresi';
import { GRUP_PARCASI, type KayitCifti, type MukerrerGrubu, type MukerrerTuru } from './sorgular';
import { useMukerrerler } from './useMukerrerler';

function turAdi(t: TFunction, tur: MukerrerTuru): string {
  switch (tur) {
    case 'aday':
      return t('crm:mukerrer.aday');
    case 'kisi':
      return t('crm:mukerrer.kisi');
    case 'kurum':
      return t('crm:mukerrer.kurum');
  }
}

function Grup({
  grup,
  karsilastir,
}: {
  grup: MukerrerGrubu;
  karsilastir: ((cift: KayitCifti) => void) | null;
}) {
  const { t } = useTranslation();
  const ilk = grup.kayitlar[0]?.kayit_kodu ?? '';
  const kalan = grup.kayit_sayisi - grup.kayitlar.length;
  return (
    <li className={stiller.yuzey} data-grup={grup.kimlik}>
      <div className={stiller.etiketler}>
        <DurumEtiketi durum="uyari" metin={turAdi(t, grup.kayit_turu)} />
      </div>
      <p className={stiller.cumle}>{grup.neden}</p>
      <ul className={stiller.gorevler} aria-label={grup.neden}>
        {grup.kayitlar.map((kayit, sira) => (
          <li key={kayit.kayit_kodu} className={stiller.gorev} data-kod={kayit.kayit_kodu}>
            <Link
              to={kayitAdresi(kayit.kayit_turu, kayit.kayit_kodu)}
              className={stiller.kayitBaglantisi}
            >
              {`${kayit.ad}, ${kayit.kayit_kodu}`}
            </Link>
            <span className={stiller.ikincilCumle}>{kayit.aciklama}</span>
            {kayit.telefon ? <span className={stiller.ikincilCumle}>{kayit.telefon}</span> : null}
            {kayit.eposta ? <span className={stiller.ikincilCumle}>{kayit.eposta}</span> : null}
            {kayit.sorumlu_adi ? (
              <span className={stiller.ikincilCumle}>
                {t('crm:mukerrer.sorumlu', { ad: kayit.sorumlu_adi })}
              </span>
            ) : null}
            {sira === 0 || !karsilastir ? null : (
              <EylemSatiri>
                <IkincilDugme
                  aria-label={t('crm:mukerrer.karsilastirEtiketi', {
                    bir: ilk,
                    iki: kayit.kayit_kodu,
                  })}
                  onClick={() =>
                    karsilastir({ tur: grup.kayit_turu, bir: ilk, iki: kayit.kayit_kodu })
                  }
                >
                  {t('crm:mukerrer.karsilastir', { kod: ilk })}
                </IkincilDugme>
              </EylemSatiri>
            )}
          </li>
        ))}
      </ul>
      {kalan > 0 ? (
        <p className={stiller.ikincilCumle}>{t('crm:mukerrer.dahaVar', { sayi: sayi(kalan) })}</p>
      ) : null}
    </li>
  );
}

/**
 * "Mükerrer kayıtlar" sayfası. Sistem aynı aday, aynı kişi ya da aynı kurum olabilecek kayıtları gruplar.
 * Kullanıcı iki kaydı karşılaştırır, kalacak kaydı ve bilgileri seçer, sonra onaylar.
 */
export default function MukerrerlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useMukerrerler();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {/* Birleştiremeyen kullanıcı grupları görür. Düğmelerin yerine tek cümle okur. */}
      {model.yalnizGorur ? <BilgiKutusu>{t('crm:izin.birlestiremez')}</BilgiKutusu> : null}
      {model.sekmeler.length > 0 ? (
        <SekmeGrubu<string>
          aria-label={t('crm:mukerrer.sekme.etiket')}
          value={model.tur}
          onChange={model.turSec}
          options={model.sekmeler}
        />
      ) : null}
      <SorguDurumu sorgu={model.sorgu}>
        {(gruplar) =>
          gruplar.length === 0 ? (
            <BosDurum
              baslik={t('crm:mukerrer.bosBaslik')}
              aciklama={t('crm:mukerrer.bosAciklama')}
            />
          ) : (
            <Sayfali
              satirlar={gruplar}
              kodu={(grup) => grup.kimlik}
              boyut={GRUP_PARCASI}
              tur="grup"
              uzak={model.uzak}
            >
              {(gorunen) => (
                <ul className={stiller.liste} aria-label={t('crm:mukerrer.liste')}>
                  {gorunen.map((grup) => (
                    <Grup
                      key={grup.kimlik}
                      grup={grup}
                      karsilastir={model.birlestirebilir ? model.karsilastir : null}
                    />
                  ))}
                </ul>
              )}
            </Sayfali>
          )
        }
      </SorguDurumu>
      <BilgiKutusu>{t('crm:mukerrer.aciklama')}</BilgiKutusu>
      <IslemDurumu sonuc={model.sonuc} hata={null} />
      {model.cift ? (
        <KarsilastirmaPenceresi
          key={`${model.cift.bir}-${model.cift.iki}`}
          cift={model.cift}
          acik
          kapat={model.kapat}
          bitti={model.bitti}
        />
      ) : null}
    </div>
  );
}
