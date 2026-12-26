import { Sender } from '@ant-design/x';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useId, useState, type ReactElement, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { Acilir } from '@/katalog/Gecis';
import { KayitArama, type KayitAramaSonucu, type KayitAramaTusu } from '@/katalog/KayitArama';
import type { NiyetYuzeyiModeli } from './model/useNiyetYuzeyi';
import { AcDugmesi } from './parcalar/AcDugmesi';
import { adresiAyir } from './parcalar/adres';
import { KapsamCipleri } from './parcalar/KapsamCipleri';
import { kayitTurAdi } from './parcalar/kayitTurAdi';
import { RadyoSecimi } from './parcalar/RadyoSecimi';
import type { SenderRef } from './parcalar/senderRef';
import { SoruAlani } from './parcalar/SoruAlani';
import stiller from './parcalar/parcalar.module.css';

/**
 * Soru kutusu: kip seçimi, kapsam ve yazı alanı. Panelin altında sabit durur.
 * Kipler Ara, Sor, Taslak hazırla ve İşlem yap'tır. Yazı alanı Ant Design X Sender'dır.
 * "Ara" kipinde alan katalogdaki KayitArama parçasına sarılır. Yazarken gerçek kayıtlar çıkar.
 * Enter etkin kaydı açar. Liste kapalıyken Enter sayfaları ve kayıtları mesaj alanında listeler.
 */
export function NiyetYuzeyi({
  vm,
  kutuRef,
  girdiRef,
  aramaSecildi,
  kabukCubugu,
}: {
  vm: NiyetYuzeyiModeli;
  kutuRef: Ref<HTMLElement>;
  girdiRef?: Ref<SenderRef>;
  aramaSecildi?: () => void;
  /** Kutu sayfanın altında duruyorsa doğrudur. Klavyeyle odaklanan öğe o zaman kutunun üstüne kayar. */
  kabukCubugu: boolean;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [kapsamAcik, kapsamAyarla] = useState(false);
  // Soru gidince "Kapsam" kapanır. Açık kalırsa telefonda cevabın üstünü örter.
  const [soruGidiyordu, soruGidiyorduAyarla] = useState(vm.yukleniyor);
  if (soruGidiyordu !== vm.yukleniyor) {
    soruGidiyorduAyarla(vm.yukleniyor);
    if (vm.yukleniyor) kapsamAyarla(false);
  }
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
  const acikKapsam = vm.cipler.filter((cip) => cip.acik).length;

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
      classNames={{ input: stiller.senderGirdi, content: stiller.senderIci }}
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
    <section
      ref={kutuRef}
      aria-label={t('asistan:niyet.kutuEtiketi')}
      className={stiller.soru}
      data-kabuk-cubugu={kabukCubugu ? 'alt' : undefined}
    >
      <p id={`${kimlik}-kip`} className={stiller.gizli}>
        {vm.kipAciklamasi}
      </p>
      <div className={stiller.kipSatiri}>
        <RadyoSecimi
          bicim="satir"
          etiket={t('asistan:niyet.kipEtiketi')}
          aciklama={`${kimlik}-kip`}
          deger={vm.kip}
          secenekler={vm.kipler}
          sec={vm.kipSec}
        />
        <AcDugmesi acik={kapsamAcik} degistir={kapsamAyarla} parca={`${kimlik}-kapsam`}>
          {t('asistan:niyet.kapsamBasligi')}
          {/* Kullanıcı bir kapsamı kapattıysa bunu parça kapalıyken de görür. */}
          {acikKapsam < vm.cipler.length ? ` ${acikKapsam}/${vm.cipler.length}` : null}
        </AcDugmesi>
      </div>
      <div id={`${kimlik}-kapsam`}>
        <Acilir acik={kapsamAcik}>
          {kapsamAcik ? <KapsamCipleri cipler={vm.cipler} cipDegistir={vm.cipDegistir} /> : null}
        </Acilir>
      </div>
      {vm.kip === 'ara' && vm.kayitAramasiVar ? (
        <KayitArama
          sonuclar={vm.kayitOnerileri}
          acik={vm.kayitListesiAcik}
          acikDegisti={vm.kayitListesiAyarla}
          sec={kayitAc}
          turAdi={turAdi}
        >
          {({ tusBasildi }) => soruKutusu(tusBasildi)}
        </KayitArama>
      ) : (
        soruKutusu()
      )}
      <p className={stiller.sinir}>
        {t('asistan:etiket.yalnizTaslak')}{' '}
        <span className={stiller.sinirDevami}>{t('asistan:etiket.yasakIsler')}</span>
      </p>
    </section>
  );
}
