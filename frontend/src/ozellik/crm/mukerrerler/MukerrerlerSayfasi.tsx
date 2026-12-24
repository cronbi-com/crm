import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import { IslemDurumu, kayitAdresi } from '../ortak/GorevListesi';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { useIzinler } from '../ortak/useIzinler';
import { hataMesaji } from '../ortak/model';
import { useBirlestir, useMukerrerlerSorgusu, type MukerrerGrubu } from '../sorgular';

interface Onay {
  grup: string;
  tur: 'kisi' | 'kurum';
  kaynak: { kod: string; ad: string };
  hedef: { kod: string; ad: string };
}

/**
 * "Mükerrer kayıtlar" sayfası. Sistem aynı kişi ya da aynı kurum olabilecek kayıtları gruplar.
 * Grubun en eski kaydı kalır. Kullanıcı öteki kaydı onunla birleştirir.
 * Birleştirme geri alınmaz. Bu yüzden kullanıcı önce ne olacağını okur, sonra onaylar.
 */
export default function MukerrerlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const sorgu = useMukerrerlerSorgusu();
  const birlestirme = useBirlestir();
  const izin = useIzinler();
  const [onay, setOnay] = useState<Onay | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function birlestir() {
    if (!onay || birlestirme.isPending || !izin.birlestirebilir) return;
    setHata(null);
    birlestirme.mutate(
      { kayit_turu: onay.tur, kaynak_kodu: onay.kaynak.kod, hedef_kodu: onay.hedef.kod },
      {
        onSuccess: () => {
          setOnay(null);
          setSonuc(t('crm:mukerrer.birlesti'));
        },
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
      },
    );
  }

  function grupCiz(grup: MukerrerGrubu): ReactNode {
    const hedef = grup.kayitlar[0];
    if (!hedef || (grup.kayit_turu !== 'kisi' && grup.kayit_turu !== 'kurum')) return null;
    const tur = grup.kayit_turu;
    return (
      <li key={grup.kimlik} className={stiller.yuzey} data-grup={grup.kimlik}>
        <div className={stiller.etiketler}>
          <DurumEtiketi
            durum="uyari"
            metin={tur === 'kisi' ? t('crm:mukerrer.kisi') : t('crm:mukerrer.kurum')}
          />
        </div>
        <p className={stiller.cumle}>{grup.neden}</p>
        <ul className={stiller.gorevler} aria-label={grup.neden}>
          {grup.kayitlar.map((kayit, sira) => (
            <li key={kayit.kayit_kodu} className={stiller.gorev} data-kod={kayit.kayit_kodu}>
              <Link
                to={kayitAdresi(kayit.kayit_turu, kayit.kayit_kodu)}
                className={stiller.kayitBaglantisi}
              >
                {kayit.ad}
              </Link>
              <span className={stiller.ikincilCumle}>{kayit.aciklama}</span>
              {sira === 0 ? (
                <span className={stiller.ikincilCumle}>{t('crm:mukerrer.kalan')}</span>
              ) : !izin.birlestirebilir ? null : (
                <div className={stiller.eylemler}>
                  <IkincilDugme
                    onClick={() => {
                      setSonuc(null);
                      setHata(null);
                      setOnay({
                        grup: grup.kimlik,
                        tur,
                        kaynak: { kod: kayit.kayit_kodu, ad: kayit.ad },
                        hedef: { kod: hedef.kayit_kodu, ad: hedef.ad },
                      });
                    }}
                  >
                    {t('crm:mukerrer.birlestir', { kaynak: kayit.ad, hedef: hedef.ad })}
                  </IkincilDugme>
                </div>
              )}
            </li>
          ))}
        </ul>
        {onay?.grup === grup.kimlik ? (
          <UyariKutusu
            baslik={t('crm:mukerrer.onayBaslik')}
            yuzey="yok"
            eylem={
              <div className={stiller.eylemler}>
                <AnaDugme onClick={birlestir} loading={birlestirme.isPending}>
                  {t('crm:mukerrer.onayla')}
                </AnaDugme>
                <IkincilDugme onClick={() => setOnay(null)} disabled={birlestirme.isPending}>
                  {t('crm:mukerrer.vazgec')}
                </IkincilDugme>
              </div>
            }
          >
            <p className={stiller.cumle}>
              {t('crm:mukerrer.onayAciklama', { kaynak: onay.kaynak.ad, hedef: onay.hedef.ad })}
            </p>
          </UyariKutusu>
        ) : null}
      </li>
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {/* Birleştiremeyen kullanıcı grupları görür. Düğmelerin yerine tek cümle okur. */}
      {izin.hazir && !izin.birlestirebilir ? (
        <BilgiKutusu>{t('crm:izin.birlestiremez')}</BilgiKutusu>
      ) : null}
      <SorguDurumu sorgu={sorgu}>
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
              boyut={SAYFA_BOYUTU.kart}
              tur="grup"
            >
              {(gorunen) => (
                <ul className={stiller.liste} aria-label={t('crm:mukerrer.liste')}>
                  {gorunen.map(grupCiz)}
                </ul>
              )}
            </Sayfali>
          )
        }
      </SorguDurumu>
      <BilgiKutusu>{t('crm:mukerrer.aciklama')}</BilgiKutusu>
      <IslemDurumu sonuc={sonuc} hata={hata} />
    </div>
  );
}
