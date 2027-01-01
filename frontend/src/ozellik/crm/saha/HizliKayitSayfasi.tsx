import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SecimDugmesi } from '@/katalog/SecimDugmesi';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  BuildingsIcon,
  CalendarBlankIcon,
  CalendarCheckIcon,
  CalendarPlusIcon,
  CheckIcon,
  IdentificationCardIcon,
  NoteIcon,
  PencilSimpleIcon,
  TrashIcon,
  UserIcon,
  UserPlusIcon,
  UsersIcon,
} from '@/tasarim/simge';
import { KartAcDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { useIzinler } from '../ortak/useIzinler';
import { Bekleyenler, YazilmayanKisiler } from './Bekleyenler';
import { AltAlan, BaglantiDurumu, Cerceve, Govde } from './Cerceve';
import { randevuCumlesi } from './gunler';
import { CekilenKartlar } from './CekilenKartlar';
import { kartliMi } from './kartlar';
import { cihazKarti } from './KartYuzleri';
import { IletisimAdimi, KiminleAdimi, KontrolAdimi } from './KontrolAdimi';
import { Notlar } from './Notlar';
import { RandevuSorulari, useRandevuSorusu } from './Randevu';
import { TelefonAdimi } from './TelefonAdimi';
import { useHizliKayit, type HizliKayitModeli } from './useHizliKayit';
import { useKartOkuyucu, type KartOkuyucu } from './useKartOkuyucu';
import { useRandevuSecimi } from './useRandevuSecimi';
import kart from './kartlar.module.css';
import stiller from './saha.module.css';

/** Kaydedilen kartvizitte sorun çıktıysa sonraki adımlar bunu söyler ve düzeltmeye götürür. */
function KartUyarisi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  if (!model.kartHatasi) return null;
  return (
    <div role="alert" className={stiller.dikey}>
      <p className={stiller.hata}>
        <strong>{t('saha:kart.kaydedilemedi')}</strong> {model.kartHatasi.mesaj}
      </p>
      <IkincilDugme
        block
        icon={<PencilSimpleIcon aria-hidden size={20} />}
        onClick={() => model.gec('kartvizit')}
      >
        {t('saha:kart.duzeltin')}
      </IkincilDugme>
    </div>
  );
}

/** Not ve randevunun kimin için yazıldığı. Birden çok kişi varsa kişi değiştirilir. */
function IcinSatiri({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  if (!model.anaAdi) return null;
  return (
    <div className={kart.icin} data-parca="kimin-icin">
      <strong>{t('saha:kontrol.icin', { ad: model.anaAdi })}</strong>
      {model.taslak.kisiler.length > 1 && !model.taslak.mevcut ? (
        <SecimDugmesi aria-haspopup={false} onClick={() => model.ekranAc({ tur: 'kim' })}>
          {t('saha:kontrol.kisiyiDegistirin')}
        </SecimDugmesi>
      ) : null}
    </div>
  );
}

function NotAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.adim}>
      <Govde baslik={t('saha:not.baslik')}>
        <KartUyarisi model={model} />
        {model.taslak.kisiler.length > 1 && !model.kartHatasi ? (
          <p className={stiller.yardim}>
            {t('saha:kontrol.kisiKaydedildi', { sayi: model.taslak.kisiler.length })}
          </p>
        ) : null}
        <IcinSatiri model={model} />
        <Notlar
          musteri={model.taslak.musteri}
          hazir={model.secenek?.hazir_notlar ?? []}
          metin={model.taslak.notMetni}
          metinYaz={(notMetni) => model.degistir({ notMetni })}
          ekle={model.notEkle}
        />
      </Govde>
      <AltAlan>
        <BaglantiDurumu
          bekleyen={model.isler.some((i) => i.durum === 'bekliyor' && i.govde.tur === 'not')}
          not
          kapatilabilir
        />
        {model.randevuOlur ? (
          <>
            <IkincilDugme
              block
              icon={<CheckIcon aria-hidden size={20} />}
              onClick={() => model.notlariBitir('ozet')}
            >
              {t('saha:randevu.istemiyor')}
            </IkincilDugme>
            <AnaDugme
              block
              icon={<CalendarPlusIcon aria-hidden size={20} />}
              onClick={() => model.notlariBitir('randevu')}
            >
              {t('saha:not.randevuVerin')}
            </AnaDugme>
          </>
        ) : (
          <AnaDugme
            block
            icon={<CheckIcon aria-hidden size={20} />}
            onClick={() => model.notlariBitir('ozet')}
          >
            {t('saha:not.bitir')}
          </AnaDugme>
        )}
      </AltAlan>
    </div>
  );
}

function RandevuAdimi({ model, bugun }: { model: HizliKayitModeli; bugun: string }) {
  const { t } = useTranslation();
  const randevu = useRandevuSecimi({
    musteri: model.taslak.musteri,
    secim: model.taslak.randevu,
    degistir: (secim) => model.degistir({ randevu: secim }),
    verildi: () => model.gec('ozet'),
  });
  return (
    <div className={stiller.adim}>
      <Govde baslik={useRandevuSorusu(randevu.soru)}>
        <KartUyarisi model={model} />
        <IcinSatiri model={model} />
        <RandevuSorulari
          model={randevu}
          bugun={bugun}
          turler={model.secenek?.randevu_turleri ?? []}
        />
      </Govde>
      <AltAlan>
        <IkincilDugme
          block
          icon={<CheckIcon aria-hidden size={20} />}
          disabled={randevu.kaydediliyor}
          onClick={() => model.gec('ozet', { randevu: {} })}
        >
          {t('saha:randevu.istemiyor')}
        </IkincilDugme>
        {randevu.soru === 'onay' ? (
          <AnaDugme
            block
            icon={<CalendarCheckIcon aria-hidden size={20} />}
            loading={randevu.kaydediliyor}
            onClick={() => void randevu.kaydet()}
          >
            {t('saha:randevu.kaydet')}
          </AnaDugme>
        ) : null}
      </AltAlan>
    </div>
  );
}

function OzetAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const { isler, kayit } = model;
  const { kisiler, sirada: [sirada] = [] } = model.taslak;
  const notSayisi = isler.filter((i) => i.govde.tur === 'not' && !i.silinecek).length;
  const verilen = isler.findLast((i) => i.govde.tur === 'randevu')?.govde;
  const turler = model.secenek?.randevu_turleri ?? [];
  const kalan = isler.filter((i) => i.durum !== 'bitti');
  const isAdi =
    verilen?.tur === 'randevu' ? (turler.find((x) => x.kod === verilen.randevu.tur)?.is ?? '') : '';
  return (
    <div className={stiller.adim}>
      <Govde baslik={t(kalan.length > 0 ? 'saha:ozet.bekleyenBaslik' : 'saha:ozet.baslik')}>
        <KartUyarisi model={model} />
        <ul className={stiller.ozet}>
          <li className={stiller.simgeli}>
            <UserIcon aria-hidden size={20} /> <strong>{model.anaAdi}</strong>
          </li>
          {kisiler.length > 1 ? (
            <li className={stiller.simgeli}>
              <UsersIcon aria-hidden size={20} />
              <span>{t('saha:kontrol.kisiKaydedildi', { sayi: kisiler.length })}</span>
            </li>
          ) : null}
          <li className={stiller.simgeli}>
            <NoteIcon aria-hidden size={20} />
            <span>
              {notSayisi > 0 ? t('saha:ozet.not', { sayi: notSayisi }) : t('saha:ozet.notYok')}
            </span>
          </li>
          <li className={stiller.simgeli}>
            <CalendarBlankIcon aria-hidden size={20} />
            <span>
              {verilen?.tur === 'randevu'
                ? randevuCumlesi(verilen.randevu.tarih, verilen.randevu.saat, isAdi)
                : t('saha:ozet.randevuYok')}
            </span>
          </li>
        </ul>
        <KartAcDugmesi
          yer="ozet"
          ad={model.anaAdi}
          kartlar={kisiler.filter(kartliMi).map(cihazKarti)}
        />
        {sirada ? (
          <p className={stiller.vurgu}>
            {t('saha:ozet.siradakiFirma', {
              firma: sirada.kurum || t('saha:kontrol.firmaYok'),
              sayi: model.taslak.sirada?.length ?? 0,
            })}
          </p>
        ) : null}
        <BaglantiDurumu bekleyen={kalan.some((i) => i.durum === 'bekliyor')} kapatilabilir />
        <YazilmayanKisiler isler={model.yazilmayan} />
        <Bekleyenler
          isler={kalan.filter(
            (i) => i.durum === 'hata' && i.govde.tur !== 'aday' && i.govde.tur !== 'aday-duzelt',
          )}
          musteriler={model.musteriler}
          turler={turler}
        />
      </Govde>
      <AltAlan>
        {kayit?.kod ? (
          <IkincilDugme
            block
            icon={<IdentificationCardIcon aria-hidden size={20} />}
            onClick={model.kaydiAc}
          >
            {t('saha:ozet.kaydiAcin')}
          </IkincilDugme>
        ) : null}
        <AnaDugme
          block
          icon={
            sirada ? (
              <BuildingsIcon aria-hidden size={20} />
            ) : (
              <UserPlusIcon aria-hidden size={20} />
            )
          }
          onClick={sirada ? model.siradaki : model.yeniMusteri}
        >
          {t(sirada ? 'saha:ozet.siradakiFirmayaGec' : 'saha:ozet.siradaki')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** Yarım kalan kayıt. Yazı ya da kart varsa yeni müşteriye başlamadan önce sorulur. */
function YarimKayit({ model, kartli }: { model: HizliKayitModeli; kartli: boolean }) {
  const { t } = useTranslation();
  const [soruyor, setSoruyor] = useState(false);
  const soruldu = useRef(false);
  const yeni = useRef<HTMLButtonElement>(null);
  // Kişi vazgeçince klavye odağı bastığı düğmeye döner.
  useEffect(() => {
    if (!soruyor && soruldu.current) yeni.current?.focus();
    soruldu.current = soruyor;
  }, [soruyor]);
  const { kaydedilmeyenKart: sayi, yaziVar } = model;
  if (model.taslak.adim === 'telefon' && !kartli) return null;
  if (soruyor && (sayi > 0 || yaziVar)) {
    const soru = !yaziVar
      ? t('saha:yarim.kartlar', { sayi })
      : sayi > 0
        ? t('saha:yarim.kartVeYazi', { sayi })
        : t('saha:yarim.yazi');
    return (
      <div className={stiller.yarim} role="group" aria-label={soru}>
        <strong>{soru}</strong>
        <IkincilDugme
          autoFocus
          icon={<ArrowRightIcon aria-hidden size={20} />}
          onClick={() => setSoruyor(false)}
        >
          {t(yaziVar ? 'saha:yarim.kaydaDevam' : 'saha:yarim.devam')}
        </IkincilDugme>
        <IkincilDugme icon={<TrashIcon aria-hidden size={20} />} onClick={model.yeniMusteri}>
          {t(
            !yaziVar
              ? 'saha:yarim.silin'
              : sayi > 0
                ? 'saha:yarim.hepsiniSilin'
                : 'saha:yarim.yaziyiSilin',
          )}
        </IkincilDugme>
      </div>
    );
  }
  return (
    <div className={stiller.yarim} role="status">
      <span>{t('saha:yarim.cumle')}</span>
      <IkincilDugme
        ref={yeni}
        icon={<UserPlusIcon aria-hidden size={20} />}
        onClick={() => (sayi > 0 || yaziVar ? setSoruyor(true) : model.yeniMusteri())}
      >
        {t('saha:yarim.yeni')}
      </IkincilDugme>
    </div>
  );
}

/** Birinci adımdan sonraki ekran. "Kişiyi değiştirin" not ve randevu adımının yerine açılır. */
function SonrakiAdim({
  model,
  okuyucu,
  bugun,
}: {
  model: HizliKayitModeli;
  okuyucu: KartOkuyucu;
  bugun: string;
}) {
  const { adim, ekran, kisiler } = model.taslak;
  if (adim === 'telefon') return null;
  if (adim === 'kartvizit') return <KontrolAdimi model={model} okuyucu={okuyucu} />;
  if (adim === 'ozet') return <OzetAdimi model={model} />;
  if (ekran?.tur === 'kim') return <KiminleAdimi model={model} />;
  const eksik =
    ekran?.tur === 'iletisim' ? kisiler.find((k) => k.kimlik === ekran.kimlik) : undefined;
  if (eksik) return <IletisimAdimi model={model} kisi={eksik} />;
  if (adim === 'not') return <NotAdimi model={model} />;
  return <RandevuAdimi model={model} bugun={bugun} />;
}

function Akis({ baslik }: { baslik: string }) {
  const { t } = useTranslation();
  const model = useHizliKayit();
  const { adim } = model.taslak;
  const okuyucu = useKartOkuyucu(model);
  const { adimSayisi: toplam, secenek } = model;
  const kartli = model.taslak.kisiler.some(kartliMi);

  function ilerleme(): string {
    switch (model.adimNo) {
      case 1:
        return t('saha:ilerleme.1', { toplam });
      case 2:
        return t('saha:ilerleme.2', { toplam });
      case 3:
        return t('saha:ilerleme.3', { toplam });
      default:
        return t('saha:ilerleme.4', { toplam });
    }
  }

  return (
    <Cerceve
      baslik={baslik}
      ilerleme={adim === 'ozet' ? null : ilerleme()}
      adim={secenek || adim === 'telefon' ? `${adim}-${model.odakEkrani}` : 'yukleniyor'}
      geri={model.geri}
      kapat={model.kapat}
    >
      {model.taslak.yarim ? <YarimKayit model={model} kartli={kartli} /> : null}
      {adim === 'telefon' ? (
        <>
          <YazilmayanKisiler isler={model.yazilmayan} />
          {model.digerleri.length > 0 ? (
            <Bekleyenler
              isler={model.digerleri}
              musteriler={model.musteriler}
              turler={secenek?.randevu_turleri ?? []}
            />
          ) : null}
          {kartli ? (
            <CekilenKartlar model={model} />
          ) : (
            <TelefonAdimi model={model} kartOkunur={okuyucu.acik} />
          )}
        </>
      ) : null}
      {adim !== 'telefon' && !secenek ? (
        <Govde
          baslik={
            model.isler.some((is) => is.durum === 'bekliyor')
              ? t('saha:ozet.bekleyenBaslik')
              : t('saha:yukleniyor')
          }
        >
          <BaglantiDurumu bekleyen kapatilabilir />
          {model.secenekHatasi ? (
            <div role="alert" className={stiller.dikey}>
              <p className={stiller.hata}>{t('saha:secenekHatasi')}</p>
              <IkincilDugme
                block
                icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
                onClick={model.secenekHatasi}
              >
                {t('saha:randevu.tekrar')}
              </IkincilDugme>
            </div>
          ) : null}
        </Govde>
      ) : null}
      {secenek ? <SonrakiAdim model={model} okuyucu={okuyucu} bugun={secenek.bugun} /> : null}
    </Cerceve>
  );
}

/** Hızlı kayıt: sahada müşteriyle görüşen kişi numarayı, kartviziti, notları ve randevuyu yazar. */
export default function HizliKayitSayfasi() {
  const { t } = useTranslation();
  const izin = useIzinler();
  const baslik = t('crm:rotalar.crm-hizli-kayit.baslik');
  if (izin.yazabilir) return <Akis baslik={baslik} />;
  return (
    <div className={stiller.sutun}>
      <SayfaBasligi baslik={baslik} aciklama={t('crm:rotalar.crm-hizli-kayit.soru')} />
      {izin.okunamadi ? <HataDurumu /> : null}
      {izin.saltOkur ? <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu> : null}
      {!izin.hazir && !izin.okunamadi ? <YukleniyorDurumu /> : null}
    </div>
  );
}
