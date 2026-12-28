import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { CRM_KIPI } from '@/baglanti/kip';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { useSonBakilan } from '../arama/useSonBakilan';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { KayitKisileri } from '../ortak/kisiler/KayitKisileri';
import { KayitBasi } from '../ortak/KayitBasi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { KayitGecisi } from '../ortak/KayitGecisi';
import { Gecmis, KayitSayfasi, Oneriler } from '../ortak/KayitSayfasi';
import {
  ADIM_ETIKETI,
  adayDurumAdi,
  adayDurumuCoz,
  SECILEBILIR_ADAY_DURUMLARI,
} from '../ortak/model';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bolum, IsBilgisi, useIletisim } from '../ortak/parcalar';
import { useKayitEylemleri } from '../saha/KayitEylemleri';
import { SorumluSecimi } from '../ortak/SorumluSecimi';
import type { Aday } from '../sorgular';
import { AdayBilgileri } from './AdayBilgileri';
import { AdayDuzenle } from './AdayDuzenle';
import { GorusmeSonucu } from './GorusmeSonucu';
import { IlkAramaOnerisi } from './IlkAramaOnerisi';
import { izlenenEpostaAdresi, useAday, type AdayModeli } from './useAday';
import { useAdayGecisi } from './useAdayGecisi';
import { useRandevuBaglantisi, type RandevuBaglantisiModeli } from './useRandevuBaglantisi';

/** Bekleyen randevu, çalışan bağlantı ve son işlemin sonucu. İkisi de yoksa bölüm boştur. */
function RandevuBaglantisi({ model }: { model: RandevuBaglantisiModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {model.randevuCumlesi ? <p className={stiller.cumle}>{model.randevuCumlesi}</p> : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      {model.baglanti ? (
        <div className={stiller.cumleler} data-bolum="randevu-baglantisi">
          <p className={stiller.cumle}>{t('crm:randevu.aciklama')}</p>
          {/* Bağlantının hangi güne kadar çalıştığını sunucu söyler. */}
          <p className={stiller.cumle}>{model.baglanti.cumle}</p>
          <p className={stiller.ikincilCumle}>{t('crm:randevu.adres')}</p>
          <p className={stiller.ucAdresi}>{model.baglanti.adres}</p>
          {ORNEK_VERI_ETKIN ? (
            <p className={stiller.ikincilCumle}>{t('crm:randevu.ornekVeri')}</p>
          ) : null}
          <EylemSatiri>
            <IkincilDugme disabled={model.bekliyor} onClick={model.iptalEt}>
              {t('crm:randevu.iptal')}
            </IkincilDugme>
          </EylemSatiri>
        </div>
      ) : null}
    </>
  );
}

/** Fırsata dönüşen adayın uyarısı. Fırsatı doğrudan açar. Kullanıcı göremiyorsa nedenini yazar. */
function DonusenFirsat({ firsat }: { firsat: AdayModeli['donusenFirsat'] }) {
  const { t } = useTranslation();
  return (
    <BilgiKutusu>
      <p className={stiller.cumle}>
        {firsat?.kod ? t('crm:aday.donustu') : t('crm:aday.donustuKapali')}
      </p>
      {firsat?.kod ? (
        <Link to={`/crm/firsatlar/${firsat.kod}`} className={stiller.kayitBaglantisi}>
          {t('crm:aday.firsatiAcin', { ad: firsat.ad ?? firsat.kod })}
        </Link>
      ) : null}
      {firsat?.cumle ? <p className={stiller.cumle}>{firsat.cumle}</p> : null}
    </BilgiKutusu>
  );
}

export function AdayIcerigi({
  model,
  aday,
  siradakineGec = null,
}: {
  model: AdayModeli;
  aday: Aday;
  /** Listede sıradaki aday varsa oraya gider. */
  siradakineGec?: (() => void) | null;
}) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const [donusumAcik, setDonusumAcik] = useState(false);
  const randevu = useRandevuBaglantisi(aday.kod);
  // Sonuç alanı not da yazar. Bu alan yoksa not kendi kutusunda yazılır.
  const sonucAlani = !CRM_KIPI && model.izin.yazabilir;
  // CRM kendi e-postasını gönderebiliyorsa tek giriş odur. Gönderilen e-posta kayıtta izlenir.
  const izlenen = izlenenEpostaAdresi(aday, model.izin.yazabilir);
  const epostaSayfasi = izlenen !== undefined;
  const disEposta = model.aramayin ? null : model.eposta;
  const epostaAdresi = epostaSayfasi ? izlenen : disEposta;
  const hizli = useKayitEylemleri({ tur: 'aday', kod: aday.kod, ad: aday.ad });
  const hizliAcik = sonucAlani && model.suruyor;
  const iletisim = useIletisim({
    telefon: model.aramayin ? null : model.telefon,
    // CRM'in kendi sayfası uygulama içinde açılır. Tarayıcı sayfayı yeniden yüklemez.
    eposta: epostaSayfasi && epostaAdresi ? () => void gezin({ to: epostaAdresi }) : epostaAdresi,
    araMetni: t('crm:aday.ara'),
    epostaMetni: epostaSayfasi ? t('crm:aday.epostaHazirla') : t('crm:aday.eposta'),
  });
  const temsilciSecilir =
    !model.donustu && model.izin.sorumluAtayabilir && model.sorumlular.length > 0;

  return (
    <>
      <IkiSutun
        yan={
          <>
            {!CRM_KIPI || model.donustu || !model.izin.yazabilir ? null : (
              <Bolum baslik={t('crm:aday.durumBasligi')}>
                <MarkaliSecim
                  etiket={t('crm:aday.durumEtiketi')}
                  value={aday.durum}
                  disabled={model.durumBekliyor}
                  onChange={(deger) => {
                    const durum = adayDurumuCoz(deger);
                    if (durum) model.durumDegistir(durum);
                  }}
                  options={SECILEBILIR_ADAY_DURUMLARI.map((durum) => ({
                    value: durum,
                    label: adayDurumAdi(t, durum),
                  }))}
                />
                <IslemDurumu sonuc={model.durumSonucu} hata={model.durumHatasi} />
              </Bolum>
            )}
            {/* Sıradaki adım en üstte durur. Kullanıcı önce ne yapacağını okur. */}
            <Oneriler oneriler={model.oneriler} />

            <AdayBilgileri
              aday={aday}
              telefon={model.aramayin ? null : model.telefon}
              eposta={epostaAdresi}
              temsilciGoster={!temsilciSecilir}
            >
              <AdayDuzenle model={model} aday={aday} />
            </AdayBilgileri>

            {temsilciSecilir ? (
              <SorumluSecimi
                sahipKodu={aday.sahip_kodu}
                sahipAdi={aday.sahip_adi}
                sorumlular={model.sorumlular}
                bekliyor={model.durumBekliyor}
                degistir={model.sorumluDegistir}
              >
                {CRM_KIPI ? null : (
                  <>
                    <p className={stiller.ikincilCumle}>{t('crm:aday.sorumluYardimi')}</p>
                    <IslemDurumu sonuc={model.durumSonucu} hata={model.durumHatasi} />
                  </>
                )}
              </SorumluSecimi>
            ) : null}

            <DestekTalepleri
              talepler={model.destekTalepleri}
              kayitTuru="aday"
              kayitKodu={aday.kod}
            />

            <Dosyalar kayitTuru="aday" kayitKodu={aday.kod} />
          </>
        }
      >
        <KayitBasi
          ad={aday.ad}
          durum={<DurumEtiketi durum={ADIM_ETIKETI[aday.adim]} metin={model.durumMetni} />}
          ana={iletisim.ana}
          // Not ve randevu tek dokunuştadır. Parçalar hızlı kayıtla aynıdır.
          eylemler={[...(hizliAcik ? hizli.eylemler : []), ...iletisim.eylemler]}
        >
          {aday.kurum_adi || aday.ihtiyac ? (
            <div className={stiller.cumleler}>
              {aday.kurum_adi ? (
                <p className={stiller.cumle}>{t('crm:aday.kurum', { kurum: aday.kurum_adi })}</p>
              ) : null}
              {aday.ihtiyac ? (
                <p className={stiller.cumle}>{t('crm:aday.ihtiyac', { ihtiyac: aday.ihtiyac })}</p>
              ) : null}
            </div>
          ) : null}
          {model.suruyor ? (
            <IsBilgisi
              is={aday.siradaki_is}
              zaman={aday.siradaki_is_zamani}
              gun={aday.siradaki_is_tarihi}
            />
          ) : null}
          {model.aramayin || model.telefon === null ? (
            <p className={stiller.ikincilCumle}>
              {model.aramayin ? t('crm:aday.aramayin') : t('crm:aday.telefonYok')}
            </p>
          ) : null}
        </KayitBasi>
        {hizliAcik ? hizli.pencere : null}

        {CRM_KIPI ? null : (
          <KayitKisileri
            tur="aday"
            kod={aday.kod}
            ad={aday.ad}
            kisiler={model.kisiler}
            kartlar={aday.kartvizitler}
            kapali={!model.suruyor}
          />
        )}

        {model.donustu ? <DonusenFirsat firsat={model.donusenFirsat} /> : null}

        <IlkAramaOnerisi
          kod={aday.kod}
          onerilen={model.takipOnerileri?.ilk_arama ?? null}
          yazabilir={sonucAlani}
        />

        {/* Arama, sonuç, not, takip günü ve sıradaki aday aynı yerde ve sırayla durur. */}
        {sonucAlani ? (
          <GorusmeSonucu
            aday={aday}
            personel={model.personel}
            gorevler={model.gorevler}
            notIslemi={model.notIslemi}
            takipOnerileri={model.takipOnerileri}
            siradakineGec={siradakineGec}
          >
            <NotGunlugu notlar={model.notlar} islem={model.notIslemi} yazmaAlani={false} />
          </GorusmeSonucu>
        ) : (
          <Bolum baslik={t('crm:notlar.baslik')}>
            <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
          </Bolum>
        )}

        <KayitIslemleri
          kayitTuru="aday"
          kayitKodu={aday.kod}
          kapali={!model.suruyor}
          gorusmeDugmesi={!sonucAlani}
          ekIslemler={
            model.suruyor
              ? [
                  ...(model.randevuVerilebilir
                    ? [
                        {
                          kimlik: 'randevu',
                          etiket: t('crm:randevu.kopyala'),
                          ac: () => void randevu.kopyala(),
                          bekliyor: randevu.bekliyor,
                        },
                      ]
                    : []),
                  // Dönüştürmek fırsat açmaktır. Fırsat yazamayan kullanıcı düğmeyi görmez.
                  ...(model.izin.firsatYazabilir
                    ? [
                        {
                          kimlik: 'donustur',
                          etiket: t('crm:islem.donustur'),
                          ac: () => setDonusumAcik(true),
                        },
                      ]
                    : []),
                ]
              : []
          }
        >
          <RandevuBaglantisi model={randevu} />
        </KayitIslemleri>
        <FormCekmecesi
          acik={donusumAcik}
          kapat={() => setDonusumAcik(false)}
          baslik={t('crm:islem.donusturBasligi')}
          // Fırsat bir kuruma bağlıdır. Kurumu yazılmamış adayda form kurumu da sorar.
          form={aday.kurum_adi ? 'donusum' : 'donusum-kurumsuz'}
          baslangic={{ firsat_adi: aday.kurum_adi || aday.ad }}
          gonderEtiketi={t('crm:islem.donusturKaydet')}
          gonder={async (alanlar) => {
            const firsatKodu = await model.donustur(alanlar);
            await gezin({ to: `/crm/firsatlar/${firsatKodu}` });
          }}
        />

        <Bolum baslik={t('crm:gorevler.baslik')}>
          {model.gorevler.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:gorevler.bos')}</p>
          ) : (
            <>
              {model.gorevIslemi.yazabilir ? (
                <p className={stiller.ikincilCumle}>{t('crm:gorevler.aciklama')}</p>
              ) : null}
              <GorevListesi
                gorevler={model.gorevler}
                islem={model.gorevIslemi}
                etiket={t('crm:gorevler.baslik')}
              />
            </>
          )}
          <IslemDurumu sonuc={model.gorevIslemi.sonuc} hata={model.gorevIslemi.hata} />
        </Bolum>
      </IkiSutun>
      <Gecmis hareketler={model.hareketler} />
    </>
  );
}

/** Kayda özel durum bu bileşende durur. Kod değişince bileşen yeniden kurulur. */
function AdayGovdesi({ kod, adresKimligi }: { kod: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useAday(kod);
  const gecis = useAdayGecisi(kod, model.aday !== null);
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: gecis.listeAdresi, metin: t('crm:geri.adaylar') }}
      gezinti={<KayitGecisi gecis={gecis} />}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.aday ? (
        <AdayIcerigi model={model} aday={model.aday} siradakineGec={gecis.sonrakineGec} />
      ) : null}
    </KayitSayfasi>
  );
}

/**
 * Bir adayın sayfası. Önce sıradaki iş ve arama düğmesi, sonra işlemler, görevler ve notlar gelir.
 * Yönlendirici aynı adres için bileşeni yeniden kurmaz. Bu yüzden gövde kayıt koduyla anahtarlanır.
 * Böylece bir adayın taslağı ve sonuç cümlesi başka adaya taşınmaz.
 */
export default function AdaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.adayKodu ?? '';
  useSonBakilan('aday', kod);
  return <AdayGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
