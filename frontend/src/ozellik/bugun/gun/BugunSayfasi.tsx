import { useNavigate } from '@tanstack/react-router';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { useHizliKayitIzni } from '@/baglanti/saha';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { BolumHatasi, BolumYukleniyor } from '../ortak/BolumDurumu';
import { IsSatirlari } from '../ortak/IsSatirlari';
import { SayfaBasi } from '../ortak/SayfaBasi';
import { SayfaLinki, useSayfayaGit } from '../ortak/SayfaLinki';
import { useGecikme } from '../ortak/useGecikme';
import { GorevKutusu, SatirEylemleri } from './SatirEylemleri';
import { TakipCekmecesi } from './TakipCekmecesi';
import { useBugun, type BolumTanimi, type BosGun } from './useBugun';
import { useBugunBolumu } from './useBugunBolumu';
import { useGunIslemi, type GunIslemi } from './useGunIslemi';
import ortak from '../ortak/ortak.module.css';
import stiller from './bugun.module.css';

/**
 * Tek bölüm. Bölüm kendi sorgusunu yapar. Başlık çerçeveden gelir ve hemen görünür.
 * Bölüm hata verirse yalnız bu bölüm hata gösterir. Öteki bölümler çalışır.
 */
function Bolum({ bolum, islem }: { bolum: BolumTanimi; islem: GunIslemi }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const model = useBugunBolumu(bolum.kimlik);
  // İşlem yapılan satır yerinde durur. Böylece liste kaymaz ve odak kaybolmaz.
  const satirlar = model.durum === 'hazir' ? islem.satirlar(bolum.kimlik, model.satirlar) : [];
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik} data-bolum={bolum.kimlik}>
      <header className={stiller.bolumBasi}>
        <h2 id={kimlik} className={stiller.bolumBasligi}>
          {bolum.baslik}
        </h2>
        {model.durum === 'hazir' ? <p className={stiller.bolumCumlesi}>{model.cumle}</p> : null}
      </header>
      {model.durum === 'yukleniyor' ? (
        <BolumYukleniyor metin={t('bugun:bolum.yukleniyor')} />
      ) : null}
      {model.durum === 'hata' ? (
        <BolumHatasi
          baslik={t('bugun:bolum.hataBaslik')}
          aciklama={t('bugun:bolum.hataAciklama')}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      {model.durum === 'hazir' && satirlar.length > 0 ? (
        <>
          <IsSatirlari
            baslik={bolum.baslik}
            satirlar={satirlar}
            saatli={model.saatli}
            kutu={(satir, sira) =>
              satir.gorev ? (
                <GorevKutusu
                  satir={satir}
                  islemi={islem.islemi(satir)}
                  degis={() => islem.bitir(satir, bolum, sira)}
                />
              ) : null
            }
            islemler={(satir, sira) =>
              satir.gorev || satir.ara ? (
                <SatirEylemleri satir={satir} bolum={bolum} sira={sira} islem={islem} />
              ) : null
            }
          />
          {model.fazlasi || model.tumu ? (
            <footer className={stiller.bolumSonu}>
              {model.fazlasi ? <p className={stiller.fazlasi}>{model.fazlasi}</p> : null}
              {model.tumu ? (
                <SayfaLinki baglanti={model.tumu} className={stiller.tumu}>
                  {model.tumu.metin}
                </SayfaLinki>
              ) : null}
            </footer>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

/** Günün hiç işi yoksa görünen sakin boş durum. Sıradaki işi adıyla söyler. */
function BosGunBolumu({ bosGun }: { bosGun: BosGun }) {
  const { t } = useTranslation();
  const git = useSayfayaGit();
  const baglanti = bosGun.baglanti;
  return (
    <section className={stiller.bosGun} aria-label={t('bugun:bosGun.bolge')} data-bolum="bos-gun">
      <BosDurum
        baslik={bosGun.baslik}
        aciklama={[bosGun.cumle, bosGun.siradaki].filter(Boolean).join(' ')}
        eylem={
          baglanti ? (
            <IkincilDugme onClick={() => git(baglanti)}>{baglanti.metin}</IkincilDugme>
          ) : undefined
        }
      />
    </section>
  );
}

/**
 * "Bugün" sayfası: "Bugün ne yapmalıyım?" sorusuna cevap verir. Rapor değildir.
 * Üstte gün başlığı, altında işler durur. Hangi bölümün görüneceğine sunucu karar verir.
 * Telefonda tek sütundur. Geniş ekranda işler solda, gelenler ve para sağda durur.
 */
export default function BugunSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  const islem = useGunIslemi();
  const model = useBugun(islem.tutulanBolumler);
  const git = useSayfayaGit();
  const gezin = useNavigate();
  const gecikti = useGecikme(model.durum === 'yukleniyor');
  // Telefonda ekleme düğmesi alt menüdedir. Masaüstünde sayfanın başında durur.
  const masaustu = useYerlesim() === 'masaustu';
  const hizliKayit = useHizliKayitIzni(masaustu);
  const anaEylem = model.durum === 'hazir' ? model.anaEylem : null;
  return (
    <div className={stiller.kok} data-sayfa="bugun">
      <SayfaBasi
        baslik={baslik}
        soru={soru}
        tarih={model.durum === 'hazir' ? model.tarih : undefined}
      >
        {model.durum === 'hazir' && !model.bosGun ? (
          <div className={stiller.gunOzeti} data-alan="ozet">
            <p className={stiller.ozet}>{model.ozet}</p>
            {anaEylem ? (
              <AnaDugme className={stiller.anaEylem} onClick={() => git(anaEylem)}>
                {anaEylem.metin}
              </AnaDugme>
            ) : null}
          </div>
        ) : null}
        {masaustu && hizliKayit ? (
          <IkincilDugme
            className={stiller.anaEylem}
            onClick={() => void gezin({ to: '/crm/hizli-kayit' })}
          >
            {t('saha:giris.ekle')}
          </IkincilDugme>
        ) : null}
      </SayfaBasi>
      {gecikti ? <YukleniyorDurumu metin={t('bugun:yukleniyor')} /> : null}
      {model.durum === 'hata' ? (
        <HataDurumu
          baslik={t('bugun:hata.baslik')}
          aciklama={t('bugun:hata.aciklama')}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      <p className={ortak.gorunmez} role="status">
        {islem.sonuc}
      </p>
      {islem.hata ? (
        <p className={stiller.islemHatasi} role="alert">
          {islem.hata}
        </p>
      ) : null}
      {model.durum === 'hazir' ? (
        <>
          {model.bosGun ? <BosGunBolumu bosGun={model.bosGun} /> : null}
          {model.anaSutun.length + model.yanSutun.length > 0 ? (
            <div className={stiller.duzen} data-iki-sutun={model.ikiSutun ? 'evet' : 'hayir'}>
              {[model.anaSutun, model.yanSutun]
                .filter((sutun) => sutun.length > 0)
                .map((sutun) => (
                  <div key={sutun[0]?.kimlik} className={stiller.sutun}>
                    {sutun.map((bolum) => (
                      <Bolum key={bolum.kimlik} bolum={bolum} islem={islem} />
                    ))}
                  </div>
                ))}
            </div>
          ) : null}
        </>
      ) : null}
      <TakipCekmecesi takip={islem.takip} />
    </div>
  );
}
