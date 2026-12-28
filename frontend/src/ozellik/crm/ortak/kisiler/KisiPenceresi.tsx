import { Drawer } from 'antd';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import type { KaydedilenKisi } from '@/baglanti/saha';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ArrowLeftIcon, ArrowsClockwiseIcon, FloppyDiskIcon, TrashIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { kartliMi } from '../../saha/kartlar';
import { CekimIletileri, KisininKarti } from '../../saha/KartYuzleri';
import { OkumaCumlesi } from '../../saha/CekilenKartlar';
import { useDenetim, useKisiAlanlari } from '../../saha/KisiAlanlari';
import cekmece from '../crm.module.css';
import stiller from './kisiler.module.css';
import { useKisiYazma, type KisiKaydi } from './useKisiYazma';

interface Ozellikler {
  kayit: KisiKaydi;
  /** Kişisi yazılmamış kart. `null` ise yeni kişi eklenir. */
  kart: Sema<'CrmKartvizit'> | null;
  bitti: (kisi: KaydedilenKisi) => void;
  /** Kişi yazdıklarını ya da çektiği kartı sildi. */
  silindi: (silinen: 'yazi' | 'kart') => void;
  /** Aynı kişi öteki sekmede kaydedildi ya da silindi. */
  otekindeBitti: () => void;
}

/** Yazılanları silen düğme. Silmeden önce sorar, çünkü yazı ve fotoğraf geri gelmez. */
function SilmeDugmesi({
  ad,
  soru,
  onay,
  gerekliMi,
  sil,
  bekliyor,
}: {
  ad: string;
  /** Neyin silineceğini ve neyin kalacağını söyler. */
  soru: string;
  /** Silen düğmenin adı. Verilmezse genel ad yazar. */
  onay?: string;
  /** Silinecek bir şey kalmadıysa `false` döner. O zaman sorulmaz. */
  gerekliMi?: () => Promise<boolean>;
  sil: () => void;
  bekliyor: boolean;
}) {
  const { t } = useTranslation();
  const [soruyor, setSoruyor] = useState(false);
  const soruldu = useRef(false);
  const dugme = useRef<HTMLButtonElement>(null);
  // Kişi vazgeçince klavye odağı bastığı düğmeye döner.
  useEffect(() => {
    if (!soruyor && soruldu.current) dugme.current?.focus();
    soruldu.current = soruyor;
  }, [soruyor]);

  async function sor() {
    if (gerekliMi && !(await gerekliMi())) sil();
    else setSoruyor(true);
  }

  if (!soruyor || bekliyor)
    return (
      <IkincilDugme
        ref={dugme}
        block
        disabled={bekliyor}
        icon={<TrashIcon aria-hidden size={20} />}
        onClick={() => void sor()}
      >
        {ad}
      </IkincilDugme>
    );
  return (
    <div role="group" aria-label={ad} className={stiller.alt}>
      <p className={stiller.soru}>{soru}</p>
      <EylemSatiri>
        <IkincilDugme
          autoFocus
          icon={<ArrowLeftIcon aria-hidden size={20} />}
          onClick={() => setSoruyor(false)}
        >
          {t('saha:bekleyen.silmeyin')}
        </IkincilDugme>
        <IkincilDugme data-ton="tehlike" icon={<TrashIcon aria-hidden size={20} />} onClick={sil}>
          {onay ?? t('saha:bekleyen.silOnay')}
        </IkincilDugme>
      </EylemSatiri>
    </div>
  );
}

/** Silme sorusu duruma göre değişir. Yalnız gerçekten silinecek şeyi söyler. */
function silmeSorusu(
  t: TFunction,
  {
    model,
    kisi,
    belirsiz,
    duzeltilecek,
  }: Pick<ReturnType<typeof useKisiYazma>, 'model' | 'kisi' | 'belirsiz' | 'duzeltilecek'>,
): string {
  if (duzeltilecek) return t('kayitkisileri:silSorusu.duzeltme');
  if (belirsiz) return t('kayitkisileri:silSorusu.belirsiz');
  if (model.kilitli) return t('kayitkisileri:silSorusu.kayitliKart');
  if (!kartliMi(kisi) && !model.taslak.silinen) return t('kayitkisileri:silSorusu.yazi');
  return model.yazili ? t('kayitkisileri:silSorusu.ikisi') : t('kayitkisileri:silSorusu.kart');
}

/** Kişinin kartı ve bilgileri. Kart çekilince alanlar dolar, kart yoksa kişi yazar. */
function KisiFormu({
  kayit,
  kart,
  bitti,
  silindi,
  otekindeBitti,
  acik,
  kapat,
}: Ozellikler & PencereOzellikleri) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const yazma = useKisiYazma(kayit, kart, { acik, otekindeBitti });
  const { model, kisi, kayitli } = yazma;
  // Fotoğraf hazırlanırken kayıt başlamaz. Yoksa kişi fotoğrafsız kaydolur.
  const hazirlaniyor = model.cekim.bekliyor;
  const silinen = model.yazili ? 'yazi' : 'kart';
  const denetim = useDenetim(kisi, true, false);
  const alanlar = useKisiAlanlari(
    model,
    kisi,
    denetim.kimlik,
    denetim.hatalar,
    yazma.bekliyor || kayitli !== undefined,
  );

  async function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (hazirlaniyor) return;
    if (!kayitli && !denetim.tamam) denetim.goster();
    else if (kayitli || !yazma.yeniDoldu()) {
      const sonuc = await yazma.kaydet();
      if (!sonuc) return;
      yazma.birak();
      bitti(sonuc);
    }
  }

  return (
    <Drawer
      open={acik}
      onClose={yazma.bekliyor ? undefined : kapat}
      keyboard={!yazma.bekliyor}
      mask={{ closable: !yazma.bekliyor }}
      placement={telefonda ? 'bottom' : 'right'}
      size={telefonda ? 'auto' : 'min(100vw, 30rem)'}
      styles={telefonda ? altSayfaStilleri('icerik') : undefined}
      title={t(kart ? 'saha:kontrol.kisiyiYazin' : 'kayitkisileri:ekle')}
      closable={{ 'aria-label': t('crm:islem.kapat'), disabled: yazma.bekliyor }}
      classNames={{ close: cekmece.cekmeceKapat }}
      footer={
        <div className={stiller.alt}>
          {yazma.hata ? (
            <p role="alert" className={stiller.hata}>
              {yazma.hata}
            </p>
          ) : null}
          <AnaDugme
            block
            disabled={hazirlaniyor}
            loading={yazma.bekliyor}
            icon={
              kayitli ? (
                <ArrowsClockwiseIcon aria-hidden size={20} />
              ) : (
                <FloppyDiskIcon aria-hidden size={20} />
              )
            }
            onClick={() => void gonder()}
          >
            {t(kayitli ? 'kayitkisileri:fotografiGonder' : 'kayitkisileri:kaydet')}
          </AnaDugme>
          {kayitli ? (
            <SilmeDugmesi
              key="fotografsiz"
              ad={t('kayitkisileri:fotografsizBitir')}
              soru={t('kayitkisileri:silSorusu.fotograf')}
              onay={t('kayitkisileri:fotografiSil')}
              gerekliMi={yazma.fotografDuruyorMu}
              bekliyor={yazma.bekliyor}
              sil={() => {
                yazma.birak();
                bitti(kayitli);
              }}
            />
          ) : model.dolu ? (
            <SilmeDugmesi
              key="sil"
              ad={t(silinen === 'yazi' ? 'kayitkisileri:sil' : 'kayitkisileri:kartiSil')}
              soru={silmeSorusu(t, yazma)}
              bekliyor={yazma.bekliyor || hazirlaniyor}
              sil={() => {
                yazma.birak();
                silindi(silinen);
              }}
            />
          ) : null}
        </div>
      }
    >
      <div className={stiller.form}>
        <p role="status" className={stiller.yardim}>
          {kayitli
            ? t('kayitkisileri:kilitli')
            : model.yarim && model.dolu
              ? t('saha:yarim.cumle')
              : null}
        </p>
        <p role="status" className={stiller.yardim}>
          {hazirlaniyor ? t('kayitkisileri:hazirlaniyor') : null}
        </p>
        <CekimIletileri model={model} />
        {yazma.fotografYok ? (
          <p role="alert" className={stiller.hata}>
            {t('kayitkisileri:fotografAcilamadi')}
          </p>
        ) : null}
        <KisininKarti model={model} kisi={kisi} />
        {kartliMi(kisi) ? (
          <OkumaCumlesi model={model} form />
        ) : yazma.okuyorMu && !kart ? (
          <p className={stiller.yardim}>
            {t('saha:okuma.bilgi')} {t('kartvizit:saklama')}
          </p>
        ) : null}
        <form
          className={stiller.alanlar}
          data-kilitli={kayitli ? true : undefined}
          onSubmit={(olay) => void gonder(olay)}
          {...alanlar.form}
        >
          {alanlar.ad}
          {alanlar.telefon}
          {alanlar.unvan}
          {alanlar.eposta}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
      </div>
    </Drawer>
  );
}

interface PencereOzellikleri {
  acik: boolean;
  kapat: () => void;
}

/** Kişi yazma penceresi. Yanlışlıkla kapanırsa yazılanlar durur, yeniden açınca geri gelir. */
export function KisiPenceresi(ozellikler: Ozellikler & PencereOzellikleri) {
  return <KisiFormu {...ozellikler} />;
}
