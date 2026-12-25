import { useNavigate, useParams } from '@tanstack/react-router';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { adresEtkinMi, CRM_KIPI } from '@/baglanti/kip';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { TarihMetni } from '@/katalog/TarihMetni';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { DestekTalepleri } from '../ortak/DestekTalepleri';
import { Dosyalar } from '../ortak/Dosyalar';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { Gecmis, KayitSayfasi, Oneriler } from '../ortak/KayitSayfasi';
import {
  ADIM_ETIKETI,
  adayDurumAdi,
  adayDurumuCoz,
  SECILEBILIR_ADAY_DURUMLARI,
} from '../ortak/model';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { Bilgiler, Bolum, Iletisim, IsBilgisi } from '../ortak/parcalar';
import type { Aday } from '../sorgular';
import { DurumSecici } from './DurumSecici';
import { useAday, type AdayModeli } from './useAday';
import { useRandevuBaglantisi, type RandevuBaglantisiModeli } from './useRandevuBaglantisi';

function kaynakAdi(t: TFunction, kaynak: Aday['kaynak']): string {
  switch (kaynak) {
    case 'web-formu':
      return t('crm:kaynak.webFormu');
    case 'tavsiye':
      return t('crm:kaynak.tavsiye');
    case 'fuar':
      return t('crm:kaynak.fuar');
    case 'telefon':
      return t('crm:kaynak.telefon');
    case 'diger':
      return t('crm:kaynak.diger');
  }
}

/** Randevu bağlantısının adresi ve sonucu. Bağlantı kopyalanmadan önce bölüm boştur. */
function RandevuBaglantisi({ model }: { model: RandevuBaglantisiModeli }) {
  const { t } = useTranslation();
  return (
    <>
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
          <div className={stiller.eylemler}>
            <IkincilDugme disabled={model.bekliyor} onClick={model.iptalEt}>
              {t('crm:randevu.iptal')}
            </IkincilDugme>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function AdayIcerigi({ model, aday }: { model: AdayModeli; aday: Aday }) {
  const { t } = useTranslation();
  const gezin = useNavigate();
  const [donusumAcik, setDonusumAcik] = useState(false);
  const randevu = useRandevuBaglantisi(aday.kod);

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
            {model.donustu ||
            !model.izin.sorumluAtayabilir ||
            model.sorumlular.length === 0 ? null : (
              <Bolum baslik={t('crm:alan.sorumlu')}>
                <MarkaliSecim
                  etiket={t('crm:aday.sorumluEtiketi')}
                  value={aday.sahip_kodu}
                  disabled={model.durumBekliyor}
                  onChange={(deger) => model.sorumluDegistir(deger)}
                  options={model.sorumlular.map((s) => ({ value: s.kod, label: s.ad }))}
                />
                {!CRM_KIPI ? (
                  <p className={stiller.ikincilCumle}>{t('crm:aday.sorumluYardimi')}</p>
                ) : null}
                {CRM_KIPI ? null : (
                  <IslemDurumu sonuc={model.durumSonucu} hata={model.durumHatasi} />
                )}
              </Bolum>
            )}

            <Bolum baslik={t('crm:aday.bilgilerBasligi')}>
              <Bilgiler
                bilgiler={[
                  { etiket: t('crm:alan.kurum'), deger: aday.kurum_adi || t('crm:alan.yok') },
                  { etiket: t('crm:alan.sorumlu'), deger: aday.sahip_adi },
                  { etiket: t('crm:alan.telefon'), deger: aday.telefon ?? t('crm:alan.yok') },
                  { etiket: t('crm:alan.eposta'), deger: aday.eposta ?? t('crm:alan.yok') },
                  { etiket: t('crm:alan.kaynak'), deger: kaynakAdi(t, aday.kaynak) },
                  { etiket: t('crm:alan.ihtiyac'), deger: aday.ihtiyac ?? t('crm:alan.yok') },
                  { etiket: t('crm:alan.kayit'), deger: <TarihMetni deger={aday.kayit_tarihi} /> },
                  {
                    etiket: t('crm:alan.sonTemas'),
                    deger: aday.son_temas_tarihi ? (
                      <TarihMetni deger={aday.son_temas_tarihi} />
                    ) : (
                      t('crm:alan.sonTemasYok')
                    ),
                  },
                  // Şirketin kendi alanları. Etiketi ve değeri sunucu verir. Yeni alan için kod değişmez.
                  ...aday.ozel_alanlar.map((alan) => ({ etiket: alan.etiket, deger: alan.deger })),
                ]}
              />
            </Bolum>

            <Oneriler oneriler={model.oneriler} />

            <DestekTalepleri
              talepler={model.destekTalepleri}
              kayitTuru="aday"
              kayitKodu={aday.kod}
            />

            <Dosyalar kayitTuru="aday" kayitKodu={aday.kod} />
          </>
        }
      >
        <section className={stiller.yuzey} aria-label={aday.ad}>
          <h2 className={stiller.kayitAdi}>{aday.ad}</h2>
          {aday.kurum_adi ? (
            <p className={stiller.cumle}>{t('crm:aday.kurum', { kurum: aday.kurum_adi })}</p>
          ) : null}
          {aday.ihtiyac ? (
            <p className={stiller.cumle}>{t('crm:aday.ihtiyac', { ihtiyac: aday.ihtiyac })}</p>
          ) : null}
          <div className={stiller.etiketler}>
            <DurumEtiketi durum={ADIM_ETIKETI[aday.adim]} metin={model.durumMetni} />
          </div>
          {model.suruyor ? (
            <IsBilgisi
              is={aday.siradaki_is}
              zaman={aday.siradaki_is_zamani}
              gun={aday.siradaki_is_tarihi}
            />
          ) : null}
          <Iletisim
            telefon={model.aramayin ? null : model.telefon}
            eposta={model.aramayin ? null : model.eposta}
            araMetni={t('crm:aday.ara')}
            epostaMetni={t('crm:aday.eposta')}
            telefonYokMetni={model.aramayin ? t('crm:aday.aramayin') : t('crm:aday.telefonYok')}
          />
        </section>

        {model.donustu ? <BilgiKutusu>{t('crm:aday.donustu')}</BilgiKutusu> : null}

        {/* Not, görüşme sürerken yazılır. Bu yüzden kaydın hemen altındadır. */}
        <Bolum baslik={t('crm:notlar.baslik')}>
          <NotGunlugu notlar={model.notlar} islem={model.notIslemi} />
        </Bolum>

        {CRM_KIPI || !model.izin.yazabilir ? null : (
          <DurumSecici aday={aday} personel={model.personel} />
        )}

        <KayitIslemleri
          kayitTuru="aday"
          kayitKodu={aday.kod}
          kapali={!model.suruyor}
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
                  ...(adresEtkinMi('crm-eposta-aday')
                    ? [
                        {
                          kimlik: 'eposta',
                          etiket: t('crm:eposta.hazirla'),
                          ac: () => void gezin({ to: `/crm/adaylar/${aday.kod}/eposta` }),
                        },
                      ]
                    : []),
                  {
                    kimlik: 'donustur',
                    etiket: t('crm:islem.donustur'),
                    ac: () => setDonusumAcik(true),
                  },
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
          form="donusum"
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
  return (
    <KayitSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      geri={{ adres: '/crm/adaylar', metin: t('crm:geri.adaylar') }}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.aday ? <AdayIcerigi model={model} aday={model.aday} /> : null}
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
  return <AdayGovdesi key={kod} kod={kod} adresKimligi={adresKimligi} />;
}
