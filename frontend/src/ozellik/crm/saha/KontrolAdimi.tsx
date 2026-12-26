import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { SahaKisisi } from '@/baglanti/saha';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import {
  ArrowRightIcon,
  BuildingsIcon,
  CheckIcon,
  FloppyDiskIcon,
  ListChecksIcon,
  NoteIcon,
  PencilSimpleIcon,
  PhoneIcon,
  PlusIcon,
  UserIcon,
  UsersIcon,
  WarningIcon,
  XIcon,
} from '@/tasarim/simge';
import { YuzAdi } from '../ortak/kartvizit/KartSablonu';
import { AltAlan, BaglantiDurumu, Govde } from './Cerceve';
import { OkumaCumlesi } from './CekilenKartlar';
import { eksikIletisim, kartliMi, kisiAdi, okunuyorMu, yazi, type KartSorusu } from './kartlar';
import { CekimIletileri, KameraDugmesi, KartiAcin, KucukKart, OkumaSorunu } from './KartYuzleri';
import { useKisiAlanlari, type KisiHatalari } from './KisiAlanlari';
import { FirmaAlani, useOrtakAlanlar } from './OrtakAlanlar';
import { TekSecim } from './SecimSatiri';
import { useKayitliMusteriler } from './sorgular';
import { KayitliMusteri } from './TelefonAdimi';
import type { KartOkuyucu } from './useKartOkuyucu';
import type { HizliKayitModeli } from './useHizliKayit';
import stiller from './kartlar.module.css';
import saha from './saha.module.css';

interface Ozellikler {
  model: HizliKayitModeli;
  okuyucu: KartOkuyucu;
}

const kisiNo = (model: HizliKayitModeli, kisi: SahaKisisi): number =>
  model.taslak.kisiler.findIndex((k) => k.kimlik === kisi.kimlik) + 1;

/** "Bu iki fotoğraf aynı kişinin mi?" İki fotoğraf yan yana durur, cevap tek dokunuştur. */
function CiftSorusu({ model, soru }: { model: HizliKayitModeli; soru: KartSorusu }) {
  const { t } = useTranslation();
  const { ilk, ikinci, tur } = soru;
  const ikinciYuz = tur === 'arka' ? 'arka' : ikinci.yuzler.on ? 'on' : 'arka';
  const ikinciAdi =
    tur === 'arka'
      ? [ikinci.yuzler.arka?.sonuc?.ad, ikinci.yuzler.arka?.sonuc?.soyad].filter(Boolean).join(' ')
      : kisiAdi(ikinci);
  const taraflar = [
    { kisi: ilk, yuz: ilk.yuzler.on ? ('on' as const) : ('arka' as const), ad: kisiAdi(ilk) },
    { kisi: ikinci, yuz: ikinciYuz, ad: ikinciAdi },
  ];
  return (
    <div className={saha.adim}>
      <Govde baslik={t('saha:kontrol.ayniKisiMi')}>
        <div className={stiller.yuzler}>
          {taraflar.map(({ kisi, yuz, ad }, sira) => (
            <div key={sira} className={stiller.yuz}>
              {tur === 'arka' ? (
                <YuzAdi yuz={yuz as 'on' | 'arka'} />
              ) : (
                <span className={stiller.bolumAdi}>
                  {t('saha:kartlar.kart', { no: kisiNo(model, kisi) })}
                </span>
              )}
              <KucukKart kisi={kisi} yuz={yuz as 'on' | 'arka'} />
              <span>{ad || t('saha:kontrol.adYok')}</span>
            </div>
          ))}
        </div>
      </Govde>
      <AltAlan>
        <IkincilDugme
          block
          className={saha.dugme}
          icon={<UserIcon aria-hidden size={20} />}
          onClick={() => model.soruyuCevapla(soru, true)}
        >
          {t('saha:kontrol.evetAyni')}
        </IkincilDugme>
        <IkincilDugme
          block
          className={saha.dugme}
          icon={<UsersIcon aria-hidden size={20} />}
          onClick={() => model.soruyuCevapla(soru, false)}
        >
          {t('saha:kontrol.hayirBaska')}
        </IkincilDugme>
      </AltAlan>
    </div>
  );
}

/** Kartlarda birden çok firma yazıyor. Kişi ayrı müşteri mi, tek firma mı olduğunu söyler. */
function FirmaSorusu({
  model,
  kumeler,
}: {
  model: HizliKayitModeli;
  kumeler: { kurum: string; kisiler: SahaKisisi[] }[];
}) {
  const { t } = useTranslation();
  return (
    <div className={saha.adim}>
      <Govde baslik={t('saha:kontrol.firmalar', { sayi: kumeler.length })}>
        <ul className={stiller.kisiler}>
          {kumeler.map(({ kurum, kisiler }) => (
            <li key={kisiler[0]?.kimlik} className={stiller.bolum}>
              <h3 className={stiller.bolumAdi}>
                <BuildingsIcon aria-hidden size={24} /> {kurum || t('saha:kontrol.firmaYok')}
              </h3>
              {kisiler.map((k) => (
                <span key={k.kimlik}>
                  {kisiAdi(k) || t('saha:kartlar.kart', { no: kisiNo(model, k) })}
                </span>
              ))}
            </li>
          ))}
        </ul>
      </Govde>
      <AltAlan>
        <IkincilDugme
          block
          className={saha.dugme}
          icon={<UsersIcon aria-hidden size={20} />}
          onClick={() => model.firmalariAyir(true)}
        >
          {t('saha:kontrol.ayriAyri')}
        </IkincilDugme>
        <IkincilDugme
          block
          className={saha.dugme}
          icon={<BuildingsIcon aria-hidden size={20} />}
          onClick={() => model.firmalariAyir(false)}
        >
          {t('saha:kontrol.ayniFirma')}
        </IkincilDugme>
      </AltAlan>
    </div>
  );
}

/** Kaydetme sonucunda bulunan kayıtlı müşteri ve "Yine de yeni kayıt açın". */
function BenzerKayitlar({ model, kimlik }: { model: HizliKayitModeli; kimlik: string }) {
  const { t } = useTranslation();
  return (
    <>
      <KayitliMusteri
        liste={model.benzerler}
        cumle={(ad) => t('saha:kayitli.bilgi', { ad })}
        sec={model.kayitlaSurdur}
      />
      {model.kartHatasi?.kod === 'mukerrer' ? (
        <IkincilDugme
          block
          className={saha.dugme}
          icon={<PlusIcon aria-hidden size={20} />}
          onClick={() => void model.kaydet(kimlik, true)}
        >
          {t('saha:kayitli.yeniAc')}
        </IkincilDugme>
      ) : null}
    </>
  );
}

function KayitDurumu({ model }: { model: HizliKayitModeli }) {
  return (
    <>
      {model.kartHatasi ? (
        <p role="alert" className={saha.hata}>
          {model.kartHatasi.mesaj}
        </p>
      ) : null}
      <BaglantiDurumu bekleyen={model.kaydediliyor} />
    </>
  );
}

/** Formda yeri olmayan adres ve internet adresi. Kişi isterse not alanına koyar, sonraki adımda görür. */
function KartEki({ model, kisi }: { model: HizliKayitModeli; kisi: SahaKisisi }) {
  const { t } = useTranslation();
  const [eklendi, setEklendi] = useState(false);
  const { kartEki } = kisi;
  if (!kartEki && !eklendi) return null;

  function ekle() {
    const { notMetni } = model.guncel();
    const yeni = kartEki?.split('\n').join(', ') ?? '';
    model.degistir({ notMetni: [notMetni.trim(), yeni].filter(Boolean).join(' ') });
    model.kisiyiYaz(kisi.kimlik, (k) => ({ ...k, kartEki: '' }));
    setEklendi(true);
  }

  return (
    <div className={saha.dikey}>
      {kartEki ? (
        <>
          <p className={saha.yardim}>{t('saha:okuma.ekBaslik')}</p>
          {kartEki.split('\n').map((satir) => (
            <p key={satir} className={saha.kartEki}>
              {satir}
            </p>
          ))}
          <IkincilDugme
            block
            className={saha.dugme}
            icon={<NoteIcon aria-hidden size={20} />}
            onClick={ekle}
          >
            {t('saha:okuma.notaEkle')}
          </IkincilDugme>
        </>
      ) : null}
      <p role="status" className={saha.yardim}>
        {eklendi && !kartEki ? t('saha:okuma.notaEklendi') : null}
      </p>
    </div>
  );
}

/** Kişinin kartı: küçük resim ve "Kartı açın". Kart yoksa çekme düğmesi durur. */
function KisininKarti({ model, kisi }: { model: HizliKayitModeli; kisi: SahaKisisi }) {
  if (!kartliMi(kisi)) return model.kilitli ? null : <KameraDugmesi model={model} kisi={kisi} />;
  return (
    <>
      <div className={stiller.kisi}>
        <span className={stiller.kucukKart}>
          <KucukKart kisi={kisi} yuz={kisi.yuzler.on ? 'on' : 'arka'} />
        </span>
        <KartiAcin model={model} kisi={kisi} no={kisiNo(model, kisi)} />
      </div>
      <OkumaSorunu model={model} kisi={kisi} yuz="on" />
    </>
  );
}

/** Ana kişide ad ve bir iletişim bilgisi zorunludur. Öteki kişide eksik bilgi engel olmaz. */
function useDenetim(kisi: SahaKisisi, zorunlu: boolean) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [denetlendi, setDenetlendi] = useState(false);
  const eksik = eksikIletisim(kisi, zorunlu);
  const hatalar: KisiHatalari = {};
  if (denetlendi && zorunlu && !kisiAdi(kisi)) hatalar.ad = t('saha:kart.adBos');
  if (denetlendi && eksik === 'telefonYanlis') hatalar.telefon = t('saha:telefon.yanlis');
  if (denetlendi && eksik === 'epostaYanlis') hatalar.eposta = t('saha:eposta.yanlis');
  if (denetlendi && eksik === 'bos')
    hatalar.telefon = kisiAdi(kisi)
      ? t('saha:kontrol.iletisimYazin', { ad: kisiAdi(kisi) })
      : t('saha:kontrol.iletisimBos');
  return {
    kimlik,
    denetlendi,
    hatalar,
    tamam: eksik === null && (!zorunlu || kisiAdi(kisi) !== ''),
    /** Eksik alanı gösterir ve imleci oraya koyar. */
    goster() {
      setDenetlendi(true);
      const alan =
        !kisiAdi(kisi) && zorunlu ? 'ad' : eksik === 'epostaYanlis' ? 'eposta' : 'telefon';
      document.getElementById(`${kimlik}-${alan}`)?.focus();
    },
  };
}

/** Tek kişinin formu. Ad, telefon ve firma önce gelir. Adımın sonunda müşteri kaydedilir. */
function TekKisi({ model, okuyucu, kisi }: Ozellikler & { kisi: SahaKisisi }) {
  const { t } = useTranslation();
  const denetim = useDenetim(kisi, true);
  const { kimlik } = denetim;
  const alanlar = useKisiAlanlari(model, kisi, kimlik, denetim.hatalar);
  const [secim, setSecim] = useState<boolean | null>(null);
  const { iletisim } = model.taslak;
  const kartli = kartliMi(kisi);
  // Kartsız yolda numara ilk adımda yazıldı. Aynı bilgi burada yeniden sorulmaz.
  const yazilan = kartli ? null : iletisim;
  const gizli = kartli || yazilan === 'telefon' ? 'eposta' : 'telefon';
  // Karttan dolan alan gizli kalmaz. Kişi görmediği bilgiyi kaydetmez.
  const gizliDoldu = ['unvan', gizli].some((ad) => kisi.okunan?.[ad] || kisi.kontrol?.includes(ad));
  const acik = (secim ?? gizliDoldu) || Boolean(denetim.hatalar[gizli]);
  const ortak = useOrtakAlanlar({
    model,
    kimlik,
    acik,
    denetlendi: denetim.denetlendi,
    surdur: () => void model.kaydet(kisi.kimlik),
  });

  function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (!denetim.tamam || ortak.eksik) denetim.goster();
    else if (!okuyucu.yeniDoldu()) ortak.gonder();
  }

  return (
    <div className={saha.adim}>
      <Govde baslik={t(kartli ? 'saha:kart.baslik' : 'saha:kart.kartsizBaslik')}>
        <CekimIletileri model={model} />
        <KisininKarti model={model} kisi={kisi} />
        {kartli ? <OkumaCumlesi model={model} form /> : null}
        <form className={saha.alanlar} onSubmit={gonder} {...alanlar.form}>
          {alanlar.ad}
          {yazilan ? null : alanlar.telefon}
          <FirmaAlani model={model} kimlik={kimlik} okunuyor={okunuyorMu(kisi)} son={!acik} />
          {ortak.temsilci}
          {acik ? (
            <>
              {alanlar.unvan}
              {alanlar[gizli]}
              {ortak.diger}
            </>
          ) : null}
          {/* Enter son alanda formu gönderir. Görünen düğme formun dışındadır. */}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
        {ortak.ozel}
        <IkincilDugme
          block
          className={saha.dugme}
          icon={acik ? <XIcon aria-hidden size={20} /> : <PlusIcon aria-hidden size={20} />}
          aria-expanded={acik}
          onClick={() => setSecim(!acik)}
        >
          {t(acik ? 'saha:kart.digerKapat' : 'saha:kart.diger')}
        </IkincilDugme>
        <KartEki model={model} kisi={kisi} />
        <BenzerKayitlar model={model} kimlik={kisi.kimlik} />
      </Govde>
      <AltAlan>
        <KayitDurumu model={model} />
        <AnaDugme
          block
          className={saha.dugme}
          icon={
            denetim.tamam ? (
              <FloppyDiskIcon aria-hidden size={20} />
            ) : (
              <ArrowRightIcon aria-hidden size={20} />
            )
          }
          loading={model.kaydediliyor}
          onClick={() => gonder()}
        >
          {t(denetim.tamam ? 'saha:kart.kaydet' : 'saha:devam')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** Birden çok kişiden birinin formu. Firma burada sorulmaz. */
function KisiFormu({ model, kisi }: { model: HizliKayitModeli; kisi: SahaKisisi }) {
  const { t } = useTranslation();
  const denetim = useDenetim(kisi, false);
  const alanlar = useKisiAlanlari(model, kisi, denetim.kimlik, denetim.hatalar);
  function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (denetim.tamam) model.ekranAc();
    else denetim.goster();
  }
  return (
    <div className={saha.adim}>
      <Govde baslik={kisiAdi(kisi) || t('saha:kontrol.kisiyiYazin')}>
        <CekimIletileri model={model} />
        <KisininKarti model={model} kisi={kisi} />
        {okunuyorMu(kisi) ? <OkumaCumlesi model={model} form /> : null}
        <form className={saha.alanlar} onSubmit={gonder} {...alanlar.form}>
          {alanlar.ad}
          {alanlar.telefon}
          {alanlar.unvan}
          {alanlar.eposta}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
        <KartEki model={model} kisi={kisi} />
      </Govde>
      <AltAlan>
        <AnaDugme
          block
          className={saha.dugme}
          icon={<CheckIcon aria-hidden size={20} />}
          onClick={() => gonder()}
        >
          {t('saha:aday.tamam')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** Listedeki kişi. Eksik bilgi yazı ve simgeyle söylenir, satır yerinden oynamaz. */
function KisiSatiri({ model, kisi }: { model: HizliKayitModeli; kisi: SahaKisisi }) {
  const { t } = useTranslation();
  const no = kisiNo(model, kisi);
  const ad = kisiAdi(kisi);
  const okunuyor = okunuyorMu(kisi);
  const telefon = yazi(kisi.alanlar.telefon);
  const eposta = yazi(kisi.alanlar.eposta);
  const kaydedildi = model.kaydedilenler.has(kisi.kimlik);
  const kayitli = useKayitliMusteriler(
    telefon ? 'telefon' : 'eposta',
    kaydedildi || okunuyor || eksikIletisim(kisi, false) ? null : telefon || eposta || null,
  );
  const bulunan = kaydedildi ? undefined : kayitli.data?.[0];
  return (
    <li className={stiller.kisi} data-kisi={kisi.kimlik}>
      <span className={stiller.kucukKart}>
        <KucukKart kisi={kisi} yuz={kisi.yuzler.on || !kisi.yuzler.arka ? 'on' : 'arka'} />
      </span>
      <span className={stiller.kisiYazisi}>
        <strong>{ad || t('saha:kartlar.kart', { no })}</strong>
        {okunuyor ? <span>{t('saha:kontrol.okunuyor')}</span> : null}
        {!okunuyor && !ad ? (
          <span className={stiller.uyari}>
            <WarningIcon aria-hidden size={20} /> {t('saha:kontrol.adYok')}
          </span>
        ) : null}
        {telefon || eposta ? <span>{telefon || eposta}</span> : null}
        {!telefon && !okunuyor ? (
          <span className={stiller.uyari}>
            <PhoneIcon aria-hidden size={20} /> {t('saha:kontrol.telefonYok')}
          </span>
        ) : null}
        {bulunan ? <span>{t('saha:kontrol.kayitli', { ad: bulunan.ad })}</span> : null}
        {kaydedildi ? <span>{t('saha:kontrol.kaydedildi')}</span> : null}
      </span>
      {kaydedildi ? null : (
        <IkincilDugme
          className={saha.dugme}
          icon={
            ad && !telefon ? (
              <PhoneIcon aria-hidden size={20} />
            ) : (
              <PencilSimpleIcon aria-hidden size={20} />
            )
          }
          aria-label={
            ad
              ? t(telefon ? 'saha:kontrol.duzeltinAd' : 'saha:kontrol.telefonEkleyinAd', { ad })
              : t('saha:kontrol.yazinNo', { no })
          }
          onClick={() => model.ekranAc({ tur: 'kisi', kimlik: kisi.kimlik })}
        >
          {ad
            ? t(telefon ? 'saha:kontrol.duzeltin' : 'saha:kontrol.telefonEkleyin')
            : t('saha:kontrol.yazin')}
        </IkincilDugme>
      )}
    </li>
  );
}

/** "3 kişinin bilgisi doğru mu?" Firma bir kez sorulur. Sıra çekim sırasıdır. */
function KisiListesi({ model, okuyucu }: Ozellikler) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [acik, setAcik] = useState(false);
  const [denetlendi, setDenetlendi] = useState(false);
  const { kisiler } = model.taslak;
  const ortak = useOrtakAlanlar({
    model,
    kimlik,
    acik,
    denetlendi,
    surdur: () => model.ekranAc({ tur: 'kim' }),
  });
  const tamam = kisiler.every((k) => kisiAdi(k) && yazi(k.alanlar.telefon));

  function surdur(olay?: FormEvent) {
    olay?.preventDefault();
    if (ortak.eksik) setDenetlendi(true);
    else if (!okuyucu.yeniDoldu()) ortak.gonder();
  }

  return (
    <div className={saha.adim}>
      <Govde baslik={t('saha:kontrol.dogruMu', { sayi: kisiler.length })}>
        <CekimIletileri model={model} />
        <OkumaCumlesi model={model} />
        <ul className={stiller.kisiler}>
          {kisiler.map((kisi) => (
            <KisiSatiri key={kisi.kimlik} model={model} kisi={kisi} />
          ))}
        </ul>
        <form className={saha.alanlar} onSubmit={surdur} noValidate>
          <FirmaAlani model={model} kimlik={kimlik} okunuyor={kisiler.some(okunuyorMu)} son />
          {ortak.temsilci}
          {ortak.diger}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
        {ortak.ozel}
        <IkincilDugme
          block
          className={saha.dugme}
          icon={acik ? <XIcon aria-hidden size={20} /> : <PlusIcon aria-hidden size={20} />}
          aria-expanded={acik}
          onClick={() => setAcik(!acik)}
        >
          {t(acik ? 'saha:kart.digerKapat' : 'saha:kart.diger')}
        </IkincilDugme>
      </Govde>
      <AltAlan>
        <AnaDugme
          block
          className={saha.dugme}
          icon={
            tamam ? (
              <ListChecksIcon aria-hidden size={20} />
            ) : (
              <ArrowRightIcon aria-hidden size={20} />
            )
          }
          onClick={() => surdur()}
        >
          {t(tamam ? 'saha:kontrol.dogruDevam' : 'saha:devam')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** "En çok kiminle konuştunuz?" Not ve randevu seçilen kişi için yazılır. Hazır seçim yoktur. */
export function KiminleAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const { kisiler } = model.taslak;
  const degisiyor = model.taslak.adim !== 'kartvizit' || model.kilitli;
  const [secili, setSecili] = useState(degisiyor ? model.taslak.ana : undefined);
  const [sorulur, setSorulur] = useState(false);
  const kisi = kisiler.find((k) => k.kimlik === secili);
  const eksik = kisi ? !kisiAdi(kisi) || eksikIletisim(kisi, true) !== null : false;

  function dugme(): string {
    if (degisiyor) return t('saha:kontrol.buKisiIcin');
    return eksik ? t('saha:devam') : t('saha:kontrol.kaydedin', { sayi: kisiler.length });
  }

  return (
    <div className={saha.adim}>
      <Govde baslik={t('saha:kontrol.kiminle')}>
        {model.taslak.adim === 'kartvizit' ? <OkumaCumlesi model={model} /> : null}
        <p className={saha.yardim}>{t('saha:kontrol.kiminleYardim')}</p>
        <TekSecim
          etiket={t('saha:kontrol.kiminle')}
          secenekler={kisiler.map((k, sira) => ({
            kod: k.kimlik,
            simge: UserIcon,
            ad: (
              <span className={stiller.secimKarti}>
                <span>{kisiAdi(k) || t('saha:kartlar.kart', { no: sira + 1 })}</span>
                {!kisiAdi(k) && kartliMi(k) ? (
                  <span>
                    <KucukKart kisi={k} yuz={k.yuzler.on ? 'on' : 'arka'} />
                  </span>
                ) : null}
              </span>
            ),
          }))}
          secili={secili}
          sec={(kod) => {
            setSecili(kod);
            setSorulur(false);
          }}
        />
        {secili ? <BenzerKayitlar model={model} kimlik={secili} /> : null}
      </Govde>
      <AltAlan>
        <KayitDurumu model={model} />
        {sorulur ? (
          <p role="alert" className={saha.hata}>
            {t('saha:kontrol.kisiSecin')}
          </p>
        ) : null}
        <AnaDugme
          block
          className={saha.dugme}
          icon={
            eksik || degisiyor ? (
              <ArrowRightIcon aria-hidden size={20} />
            ) : (
              <UsersIcon aria-hidden size={20} />
            )
          }
          loading={model.kaydediliyor}
          onClick={() => (secili ? model.kisiyiSec(secili) : setSorulur(true))}
        >
          {dugme()}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** Ana kişinin eksik adı, telefonu ya da e-postası kaydetmeden önce sorulur. */
export function IletisimAdimi({ model, kisi }: { model: HizliKayitModeli; kisi: SahaKisisi }) {
  const { t } = useTranslation();
  const denetim = useDenetim(kisi, true);
  const alanlar = useKisiAlanlari(model, kisi, denetim.kimlik, denetim.hatalar);
  // Alan yazarken yerinde kalsın diye adın eksik olduğu ekran açılırken bir kez bakılır.
  const [ilkAd] = useState(kisiAdi(kisi));
  function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (denetim.tamam) model.kisiyiSec(kisi.kimlik);
    else denetim.goster();
  }
  return (
    <div className={saha.adim}>
      <Govde
        baslik={
          ilkAd
            ? t('saha:kontrol.iletisimYazin', { ad: ilkAd })
            : t('saha:kontrol.adVeIletisimYazin')
        }
      >
        {model.taslak.adim === 'kartvizit' ? <OkumaCumlesi model={model} form /> : null}
        {kartliMi(kisi) ? <KisininKarti model={model} kisi={kisi} /> : null}
        <form className={saha.alanlar} onSubmit={gonder} {...alanlar.form}>
          {ilkAd ? null : alanlar.ad}
          {alanlar.telefon}
          {alanlar.eposta}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
        <BenzerKayitlar model={model} kimlik={kisi.kimlik} />
      </Govde>
      <AltAlan>
        <KayitDurumu model={model} />
        <AnaDugme
          block
          className={saha.dugme}
          icon={<ArrowRightIcon aria-hidden size={20} />}
          loading={model.kaydediliyor}
          onClick={() => gonder()}
        >
          {t('saha:devam')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}

/** İkinci adım: kartlardan okunan bilgi kontrol edilir. Ekranda her zaman tek soru vardır. */
export function KontrolAdimi({ model, okuyucu }: Ozellikler) {
  const { ekran } = model;
  switch (ekran.tur) {
    case 'soru':
      return <CiftSorusu model={model} soru={ekran.soru} />;
    case 'firma':
      return <FirmaSorusu model={model} kumeler={ekran.kumeler} />;
    case 'tek':
      return <TekKisi key={ekran.kisi.kimlik} model={model} okuyucu={okuyucu} kisi={ekran.kisi} />;
    case 'liste':
      return <KisiListesi model={model} okuyucu={okuyucu} />;
    case 'kisi':
      return <KisiFormu key={ekran.kisi.kimlik} model={model} kisi={ekran.kisi} />;
    case 'kim':
      return <KiminleAdimi model={model} />;
    case 'iletisim':
      return <IletisimAdimi key={ekran.kisi.kimlik} model={model} kisi={ekran.kisi} />;
  }
}
