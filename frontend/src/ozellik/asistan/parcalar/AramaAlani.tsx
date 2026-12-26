import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KAYIT_TURLERI } from '../model/crmKayitlari';
import type { NiyetYuzeyiModeli } from '../model/useNiyetYuzeyi';
import { AramaSonuclari, KayitBaglantilari } from './AramaSonuclari';
import { kayitTurAdi } from './kayitTurAdi';
import { RadyoSecimi } from './RadyoSecimi';
import stiller from './parcalar.module.css';

/** Tür seçiminde bütün türler. */
const HEPSI = 'hepsi';

/**
 * "Ara" kipinde mesajların yerinde duran alan: aranan kaydın türü ve sonuçlar.
 * Sonuç yokken kısa bir ipucu ve son açılan kayıtlar görünür.
 */
export function AramaAlani({ vm, secildi }: { vm: NiyetYuzeyiModeli; secildi?: () => void }) {
  const { t } = useTranslation();
  const turAdi = (tur: string) => kayitTurAdi(t, tur);
  const sonucVar = vm.aramaSonuclari !== null || vm.aramaKayitlari !== null;
  return (
    <div className={stiller.arama}>
      {vm.kayitTuruSecilir ? (
        <RadyoSecimi
          bicim="sarili"
          etiket={t('asistan:niyet.turEtiketi')}
          deger={vm.kayitTuru ?? HEPSI}
          secenekler={[
            { deger: HEPSI, etiket: t('asistan:niyet.turHepsi') },
            ...CRM_KAYIT_TURLERI.map((tur) => ({ deger: tur, etiket: turAdi(tur) })),
          ]}
          sec={(tur) => vm.kayitTuruSec(tur === HEPSI ? null : tur)}
        />
      ) : null}
      {sonucVar ? (
        <AramaSonuclari
          sonuclar={vm.aramaSonuclari}
          kayitlar={vm.aramaKayitlari}
          tumu={vm.aramaSorgusu}
          tur={vm.kayitTuru}
          turAdi={turAdi}
          secildi={secildi}
        />
      ) : (
        <>
          <p className={stiller.aciklama}>{vm.kipAciklamasi}</p>
          {vm.kayitAramasiVar ? (
            <p className={stiller.aciklama}>{t('asistan:niyet.kayitIpucu')}</p>
          ) : null}
          <SonBakilanlar vm={vm} secildi={secildi} />
        </>
      )}
    </div>
  );
}

/** Kullanıcının son açtığı kayıtlar. Kutu boşken görünür. */
export function SonBakilanlar({ vm, secildi }: { vm: NiyetYuzeyiModeli; secildi?: () => void }) {
  const { t } = useTranslation();
  if (vm.sonBakilanlar.length === 0) return null;
  return (
    <KayitBaglantilari
      baslik={t('asistan:niyet.sonBakilanlar')}
      kayitlar={vm.sonBakilanlar}
      turAdi={(tur) => kayitTurAdi(t, tur)}
      secildi={secildi}
    />
  );
}

/**
 * Yazarken bulunan kayıtlar. Mesajların sonunda, soru kutusunun hemen üstünde durur.
 * Liste kutunun arkasında kalmışsa sayfa en az mesafe kadar kayar.
 */
export function YazilanKayitlar({ vm, secildi }: { vm: NiyetYuzeyiModeli; secildi?: () => void }) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  const kayitlar = vm.yazilanKayitlar;
  const anahtar = kayitlar.map((k) => `${k.tur}:${k.kimlik}`).join('|');
  useEffect(() => {
    if (anahtar) kap.current?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
  }, [anahtar]);
  if (kayitlar.length === 0) return null;
  return (
    <div ref={kap} className={stiller.yazilanKayitlar}>
      <KayitBaglantilari
        baslik={t('asistan:niyet.kayitlarBasligi')}
        kayitlar={kayitlar}
        turAdi={(tur) => kayitTurAdi(t, tur)}
        secildi={secildi}
      />
    </div>
  );
}
