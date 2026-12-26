import { Sender } from '@ant-design/x';
import { useRouter } from '@tanstack/react-router';
import type { SenderRef } from './parcalar/senderRef';
import { useCallback, useId, type ReactElement, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { KayitArama, type KayitAramaSonucu, type KayitAramaTusu } from '@/katalog/KayitArama';
import { CRM_KAYIT_TURLERI } from './model/crmKayitlari';
import type { NiyetYuzeyiModeli } from './model/useNiyetYuzeyi';
import { adresiAyir } from './parcalar/adres';
import { AramaSonuclari, KayitBaglantilari } from './parcalar/AramaSonuclari';
import { KapsamCipleri } from './parcalar/KapsamCipleri';
import { KipSecimi } from './parcalar/KipSecimi';
import { RadyoSecimi } from './parcalar/RadyoSecimi';
import { SoruAlani } from './parcalar/SoruAlani';
import stiller from './parcalar/parcalar.module.css';

/** Tür seçiminde bütün türler. */
const HEPSI = 'hepsi';

/**
 * Niyet yüzeyi: kip, kapsam ve soru kutusu.
 * Kipler Ara, Sor, Taslak hazırla ve İşlem yap'tır. Soru kutusu Ant Design X Sender'dır.
 * "Ara" kipinde kutu katalogdaki KayitArama parçasına sarılır. Yazarken gerçek kayıtlar çıkar.
 * Kutu boşken son açılan kayıtlar görünür. Kullanıcı aradığı kaydın türünü seçebilir.
 * Enter etkin kaydı açar. Liste kapalıyken Enter sayfaları ve kayıtları listeler.
 */
export function NiyetYuzeyi({
  vm,
  girdiRef,
  aramaSecildi,
}: {
  vm: NiyetYuzeyiModeli;
  girdiRef?: Ref<SenderRef>;
  aramaSecildi?: () => void;
}) {
  const { t } = useTranslation();
  const baslik = useId();
  const aciklama = useId();
  const router = useRouter();
  const kayitAc = useCallback(
    (sonuc: KayitAramaSonucu) => {
      const { yol, arama } = adresiAyir(sonuc.adres);
      vm.metinDegistir('');
      aramaSecildi?.();
      void router.navigate({ to: yol, search: arama });
    },
    [aramaSecildi, router, vm],
  );
  const turAdi = useCallback((tur: string) => kayitTurAdi(t, tur), [t]);

  const soruKutusu = (tusBasildi?: KayitAramaTusu): ReactElement => (
    <Sender
      ref={girdiRef}
      value={vm.metin}
      onChange={(deger) => vm.metinDegistir(deger)}
      onSubmit={() => void vm.gonder()}
      onCancel={vm.durdur}
      {...(tusBasildi ? { onKeyDown: tusBasildi } : {})}
      loading={vm.yukleniyor}
      placeholder={vm.yerTutucu}
      autoSize={{ minRows: 1, maxRows: 4 }}
      components={{ input: SoruAlani }}
      rootClassName={stiller.sender}
      classNames={{ input: stiller.senderGirdi }}
      suffix={(_, { components: { SendButton, LoadingButton } }) =>
        vm.yukleniyor ? (
          <LoadingButton className={stiller.gonder} aria-label={t('asistan:niyet.durdurun')} />
        ) : (
          <SendButton className={stiller.gonder} aria-label={t('asistan:niyet.gonder')} />
        )
      }
    />
  );

  return (
    <section aria-labelledby={baslik} className={stiller.niyet}>
      <h2 id={baslik} className={stiller.bolumBasligi}>
        {t('asistan:niyet.baslik')}
      </h2>
      <KipSecimi kip={vm.kip} kipler={vm.kipler} kipSec={vm.kipSec} />
      {vm.kip === 'ara' && vm.kayitAramasiVar ? (
        <>
          <KayitArama
            sonuclar={vm.kayitOnerileri}
            acik={vm.kayitListesiAcik}
            acikDegisti={vm.kayitListesiAyarla}
            sec={kayitAc}
            turAdi={turAdi}
          >
            {({ tusBasildi }) => soruKutusu(tusBasildi)}
          </KayitArama>
          <p className={stiller.aciklama}>{t('asistan:niyet.kayitIpucu')}</p>
          {vm.kayitTuruSecilir ? (
            <RadyoSecimi
              etiket={t('asistan:niyet.turEtiketi')}
              deger={vm.kayitTuru ?? HEPSI}
              secenekler={[
                { deger: HEPSI, etiket: t('asistan:niyet.turHepsi') },
                ...CRM_KAYIT_TURLERI.map((tur) => ({ deger: tur, etiket: turAdi(tur) })),
              ]}
              sec={(tur) => vm.kayitTuruSec(tur === HEPSI ? null : tur)}
            />
          ) : null}
        </>
      ) : (
        soruKutusu()
      )}
      {vm.sonBakilanlar.length > 0 ? (
        <KayitBaglantilari
          baslik={t('asistan:niyet.sonBakilanlar')}
          kayitlar={vm.sonBakilanlar}
          turAdi={turAdi}
          secildi={aramaSecildi}
        />
      ) : null}
      {vm.yazilanKayitlar.length > 0 ? (
        <KayitBaglantilari
          baslik={t('asistan:niyet.kayitlarBasligi')}
          kayitlar={vm.yazilanKayitlar}
          turAdi={turAdi}
          secildi={aramaSecildi}
        />
      ) : null}
      <p id={aciklama} className={stiller.aciklama}>
        {vm.kipAciklamasi}
      </p>
      <KapsamCipleri cipler={vm.cipler} cipDegistir={vm.cipDegistir} />
      {(vm.aramaSonuclari ?? vm.aramaKayitlari) ? (
        <AramaSonuclari
          sonuclar={vm.aramaSonuclari}
          kayitlar={vm.aramaKayitlari}
          tumu={vm.aramaSorgusu}
          tur={vm.kayitTuru}
          turAdi={turAdi}
          secildi={aramaSecildi}
        />
      ) : null}
    </section>
  );
}

/** Kayıt türünün adı. Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function kayitTurAdi(t: (anahtar: string) => string, tur: string): string {
  switch (tur) {
    case 'ortak':
      return t('asistan:niyet.kayitTur.ortak');
    case 'musteri':
      return t('asistan:niyet.kayitTur.musteri');
    case 'aday':
      return t('asistan:niyet.kayitTur.aday');
    case 'firsat':
      return t('asistan:niyet.kayitTur.firsat');
    case 'kisi':
      return t('asistan:niyet.kayitTur.kisi');
    case 'kurum':
      return t('asistan:niyet.kayitTur.kurum');
    case 'teklif':
      return t('asistan:niyet.kayitTur.teklif');
    case 'odeme':
      return t('asistan:niyet.kayitTur.odeme');
    case 'karar':
      return t('asistan:niyet.kayitTur.karar');
    default:
      return t('asistan:niyet.kayitTur.diger');
  }
}
