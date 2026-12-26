import { CameraOutlined, CheckCircleOutlined, EditOutlined } from '@ant-design/icons';
import { useCallback, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { fotoEkle, useSahaFotosu } from '@/baglanti/saha';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { fotografiKucult } from './fotograf';
import type { AlanIsareti } from './okunanKart';
import type { HizliKayitModeli } from './useHizliKayit';
import type { KartvizitOkuma } from './useKartvizitOkuma';
import stiller from './saha.module.css';

function KucukResim({ foto, ad }: { foto: string; ad: string }) {
  const blob = useSahaFotosu(foto);
  const bagla = useCallback(
    (resim: HTMLImageElement | null) => {
      if (!resim || !blob) return undefined;
      const adres = URL.createObjectURL(blob);
      resim.src = adres;
      return () => URL.revokeObjectURL(adres);
    },
    [blob],
  );
  return <img ref={bagla} alt={ad} className={stiller.onizleme} />;
}

/** Kartvizitin fotoğrafı. Telefonda arka kamera açılır, bilgisayarda dosya seçilir. */
export function KartFotografi({
  model,
  okuma,
  onSecildi,
}: {
  model: HizliKayitModeli;
  okuma: KartvizitOkuma;
  /** Yeni fotoğraf seçildi. Kapatılan alanlar karttan dolarsa yeniden açılır. */
  onSecildi: () => void;
}) {
  const { t } = useTranslation();
  const girdi = useRef<HTMLInputElement>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState(false);
  const { foto, fotoEklendi } = model.taslak;
  const { durum } = okuma;

  async function secildi(olay: ChangeEvent<HTMLInputElement>) {
    const dosya = olay.target.files?.[0];
    olay.target.value = '';
    if (!dosya) return;
    setBekliyor(true);
    setHata(false);
    try {
      const veri = await fotografiKucult(dosya);
      model.degistir({ foto: { foto: await fotoEkle(veri) } });
      onSecildi();
      void okuma.oku(veri);
    } catch {
      setHata(true);
    } finally {
      setBekliyor(false);
    }
  }

  function kameraAc() {
    // Kişi yazmayı bıraktı. İmleç eski alanda kalırsa o alan karttan dolmaz.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    girdi.current?.click();
  }

  function sil() {
    okuma.birak();
    model.degistir({ foto: null });
  }

  function cumle(): string | null {
    if (hata) return t('saha:kart.fotografHatasi');
    switch (durum.tur) {
      case 'okunuyor':
        return t('saha:okuma.okunuyor');
      case 'okundu':
        return t(durum.sayi > 0 ? 'saha:okuma.okundu' : 'saha:okuma.yeniYok');
      case 'cevrimdisi':
        return t('saha:okuma.cevrimdisi');
      case 'kapali':
        return t('saha:okuma.kapali');
      case 'okunmadi':
        return durum.cumle ?? t('saha:okuma.okunmadi');
      case 'bos':
        return !foto && fotoEklendi ? t('saha:kart.fotografEklendi') : null;
    }
  }

  return (
    <div className={stiller.fotograf}>
      <input
        ref={girdi}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-alan="fotograf"
        onChange={(olay) => void secildi(olay)}
      />
      {foto ? (
        <div className={stiller.fotografSatiri}>
          <KucukResim foto={foto.foto} ad={t('saha:kart.fotografAdi')} />
          <IkincilDugme className={stiller.dugme} loading={bekliyor} onClick={kameraAc}>
            {t('saha:kart.fotografYenile')}
          </IkincilDugme>
          <IkincilDugme
            className={stiller.dugme}
            aria-label={t('saha:kart.fotografSil')}
            onClick={sil}
          >
            {t('saha:kart.silKisa')}
          </IkincilDugme>
        </div>
      ) : (
        <IkincilDugme
          block
          className={stiller.dugme}
          icon={<CameraOutlined aria-hidden />}
          loading={bekliyor}
          onClick={kameraAc}
        >
          {t('saha:kart.fotografCekin')}
        </IkincilDugme>
      )}
      {okuma.acik && !foto && !fotoEklendi ? (
        <p className={stiller.yardim}>{t('saha:okuma.bilgi')}</p>
      ) : null}
      <p role="status" className={hata ? stiller.hata : stiller.yardim} data-alan="okuma">
        {cumle()}
      </p>
    </div>
  );
}

/** Alanın altındaki kısa işaret. Renk tek başına anlam taşımaz: simge ve cümle birliktedir. */
export function KartIsareti({ kimlik, isaret }: { kimlik: string; isaret: AlanIsareti }) {
  const { t } = useTranslation();
  if (!isaret) return null;
  return (
    <p id={kimlik} className={stiller.isaret} data-isaret={isaret}>
      {isaret === 'okundu' ? <CheckCircleOutlined aria-hidden /> : <EditOutlined aria-hidden />}
      {t(isaret === 'okundu' ? 'saha:okuma.alanOkundu' : 'saha:okuma.alanKontrol')}
    </p>
  );
}

/** Formda yeri olmayan adres ve internet adresi. Kişi isterse not alanına koyar, sonraki adımda görür. */
export function KartEki({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const [eklendi, setEklendi] = useState(false);
  const { kartEki } = model.taslak;
  if (!kartEki && !eklendi) return null;

  function ekle() {
    const { notMetni } = model.guncel();
    const yeni = kartEki?.split('\n').join(', ') ?? '';
    model.degistir({ notMetni: [notMetni.trim(), yeni].filter(Boolean).join(' '), kartEki: '' });
    setEklendi(true);
  }

  return (
    <div className={stiller.dikey}>
      {kartEki ? (
        <>
          <p className={stiller.yardim}>{t('saha:okuma.ekBaslik')}</p>
          {kartEki.split('\n').map((satir) => (
            <p key={satir} className={stiller.kartEki}>
              {satir}
            </p>
          ))}
          <IkincilDugme block className={stiller.dugme} onClick={ekle}>
            {t('saha:okuma.notaEkle')}
          </IkincilDugme>
        </>
      ) : null}
      <p role="status" className={stiller.yardim}>
        {eklendi && !kartEki ? t('saha:okuma.notaEklendi') : null}
      </p>
    </div>
  );
}
