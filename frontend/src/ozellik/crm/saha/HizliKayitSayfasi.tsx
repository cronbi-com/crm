import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useIzinler } from '../ortak/useIzinler';
import { Bekleyenler } from './Bekleyenler';
import { AltAlan, BaglantiDurumu, Cerceve, Govde } from './Cerceve';
import { randevuCumlesi } from './gunler';
import { KartvizitAdimi } from './KartvizitAdimi';
import { Notlar } from './Notlar';
import { RandevuSorulari, useRandevuSorusu } from './Randevu';
import { TelefonAdimi } from './TelefonAdimi';
import { useHizliKayit, type HizliKayitModeli } from './useHizliKayit';
import { useRandevuSecimi } from './useRandevuSecimi';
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
      <IkincilDugme block className={stiller.dugme} onClick={() => model.gec('kartvizit')}>
        {t('saha:kart.duzeltin')}
      </IkincilDugme>
    </div>
  );
}

function NotAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.adim}>
      <Govde baslik={t('saha:not.baslik')}>
        <KartUyarisi model={model} />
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
        />
        <AnaDugme block className={stiller.dugme} onClick={model.notlariBitir}>
          {t(model.sonNot ? 'saha:not.bitir' : 'saha:not.randevuyaGec')}
        </AnaDugme>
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
        <RandevuSorulari
          model={randevu}
          bugun={bugun}
          turler={model.secenek?.randevu_turleri ?? []}
        />
      </Govde>
      <AltAlan>
        {randevu.soru === 'onay' ? (
          <AnaDugme
            block
            className={stiller.dugme}
            loading={randevu.kaydediliyor}
            onClick={() => void randevu.kaydet()}
          >
            {t('saha:randevu.kaydet')}
          </AnaDugme>
        ) : null}
        <IkincilDugme
          block
          className={stiller.dugme}
          disabled={randevu.kaydediliyor}
          onClick={() => model.gec('ozet', { randevu: {} })}
        >
          {t('saha:randevu.istemiyor')}
        </IkincilDugme>
      </AltAlan>
    </div>
  );
}

function OzetAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const { isler, kayit } = model;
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
          <li>
            <strong>{kayit?.ad}</strong>
          </li>
          <li>{notSayisi > 0 ? t('saha:ozet.not', { sayi: notSayisi }) : t('saha:ozet.notYok')}</li>
          <li>
            {verilen?.tur === 'randevu'
              ? randevuCumlesi(verilen.randevu.tarih, verilen.randevu.saat, isAdi)
              : t('saha:ozet.randevuYok')}
          </li>
        </ul>
        <BaglantiDurumu bekleyen={kalan.some((i) => i.durum === 'bekliyor')} />
        <Bekleyenler
          isler={kalan.filter(
            (i) => i.durum === 'hata' && i.govde.tur !== 'aday' && i.govde.tur !== 'aday-duzelt',
          )}
          musteriler={model.musteriler}
          turler={turler}
        />
      </Govde>
      <AltAlan>
        <AnaDugme block className={stiller.dugme} onClick={model.yeniMusteri}>
          {t('saha:ozet.siradaki')}
        </AnaDugme>
        {kayit?.kod ? (
          <IkincilDugme block className={stiller.dugme} onClick={model.kaydiAc}>
            {t('saha:ozet.kaydiAcin')}
          </IkincilDugme>
        ) : null}
      </AltAlan>
    </div>
  );
}

function Akis({ baslik }: { baslik: string }) {
  const { t } = useTranslation();
  const model = useHizliKayit();
  const { adim } = model.taslak;
  const { adimSayisi: toplam, oncekiAdim, secenek } = model;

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
      adim={secenek || adim === 'telefon' ? adim : 'yukleniyor'}
      geri={oncekiAdim ? () => model.gec(oncekiAdim) : null}
      kapat={model.kapat}
    >
      {adim === 'telefon' ? (
        <>
          {model.digerleri.length > 0 ? (
            <Bekleyenler
              isler={model.digerleri}
              musteriler={model.musteriler}
              turler={secenek?.randevu_turleri ?? []}
            />
          ) : null}
          <TelefonAdimi model={model} />
        </>
      ) : null}
      {adim !== 'telefon' && !secenek ? (
        <Govde baslik={t('saha:yukleniyor')}>
          {model.secenekHatasi ? (
            <div role="alert" className={stiller.dikey}>
              <p className={stiller.hata}>{t('saha:secenekHatasi')}</p>
              <IkincilDugme block className={stiller.dugme} onClick={model.secenekHatasi}>
                {t('saha:randevu.tekrar')}
              </IkincilDugme>
            </div>
          ) : null}
        </Govde>
      ) : null}
      {secenek && adim !== 'telefon' ? (
        <>
          {model.taslak.yarim ? (
            <div className={stiller.yarim} role="status">
              <span>{t('saha:yarim.cumle')}</span>
              <button type="button" className={stiller.yaziDugme} onClick={model.yeniMusteri}>
                {t('saha:yarim.yeni')}
              </button>
            </div>
          ) : null}
          {adim === 'kartvizit' ? <KartvizitAdimi model={model} /> : null}
          {adim === 'not' ? <NotAdimi model={model} /> : null}
          {adim === 'randevu' ? <RandevuAdimi model={model} bugun={secenek.bugun} /> : null}
          {adim === 'ozet' ? <OzetAdimi model={model} /> : null}
        </>
      ) : null}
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
