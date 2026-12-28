import { Drawer, Input } from 'antd';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { Gecis } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { TaslakInceleme, type TaslakIncelemeVerisi } from './TaslakInceleme';
import stiller from './TaslakInceleme.module.css';
import { aiOznitelikleri } from '@/katalog/ai';

export type TaslakCekmecesiAsamasi = 'istek' | 'inceleme' | 'sonuc';

export interface TaslakCekmecesiOzellikleri {
  acik: boolean;
  /** Telefonda çekmece alttan, masaüstünde sağdan açılır. */
  yerlesim: 'telefon' | 'masaustu';
  /** Taslağın hedefi, örneğin kararın başlığı. */
  hedefAdi: string;
  asama: TaslakCekmecesiAsamasi;
  /** İstek boş gönderilemiyorsa doğrudur. Kural taslağında istek zorunludur. */
  istekZorunlu?: boolean;
  /** İsteğin ne olabileceğini anlatan cümle. */
  istekAciklamasi: string;
  /** Dokununca isteğe yazılan örnekler. */
  ornekIstekler?: readonly string[];
  hazirlaniyor: boolean;
  /** Sunucunun cümlesi. Mesaj yoksa boş metin. Hata yoksa `null`. */
  hazirlamaHatasi: string | null;
  taslak: TaslakIncelemeVerisi | null;
  onaySuruyor: boolean;
  retSuruyor: boolean;
  uyari: string | null;
  sonuc: 'onaylandi' | 'reddedildi' | null;
  ornek?: boolean;
  kaynakBaglantisi?: (kaynak: { adres: string; baslik: string }) => ReactNode;
  hazirla: (istek: string) => void;
  onayla: () => void;
  reddet: () => void;
  yenidenBasla: () => void;
  kapat: () => void;
  /** Çekmece tamamen kapanınca çalışır. Odak açan düğmeye dönebilir. */
  kapandi?: () => void;
}

/**
 * "Taslak hazırlayın" çekmecesi: istek, inceleme ve sonuç adımları.
 * Adımlar Gecis parçasıyla yer değiştirir. Çekmece onayı kendisi göndermez.
 * Onayı ekran verir. Ekran onayı normal uçtan, taslağın sürümüyle gönderir.
 */
export function TaslakCekmecesi({
  acik,
  yerlesim,
  hedefAdi,
  asama,
  istekZorunlu = false,
  istekAciklamasi,
  ornekIstekler = [],
  hazirlaniyor,
  hazirlamaHatasi,
  taslak,
  onaySuruyor,
  retSuruyor,
  uyari,
  sonuc,
  ornek = false,
  kaynakBaglantisi,
  hazirla,
  onayla,
  reddet,
  yenidenBasla,
  kapat,
  kapandi,
}: TaslakCekmecesiOzellikleri) {
  const { t } = useTranslation();
  const istekKimligi = useId();
  const aciklamaKimligi = useId();
  const [istek, setIstek] = useState('');
  const [bosUyarisi, setBosUyarisi] = useState(false);
  const mesgul = hazirlaniyor || onaySuruyor || retSuruyor;

  function gonder() {
    const temiz = istek.trim();
    if (istekZorunlu && temiz.length === 0) {
      setBosUyarisi(true);
      return;
    }
    setBosUyarisi(false);
    hazirla(temiz);
  }

  const istekAdimi = (
    <form
      className={stiller.form}
      onSubmit={(olay) => {
        olay.preventDefault();
        gonder();
      }}
    >
      <p className={stiller.metin}>{t('taslak:cekmece.hedef', { hedef: hedefAdi })}</p>
      <BilgiKutusu yuzey="yok">{t('taslak:cekmece.insanOnayi')}</BilgiKutusu>
      <label htmlFor={istekKimligi} className={stiller.etiket}>
        {t('taslak:cekmece.istekEtiketi')}
      </label>
      <p id={aciklamaKimligi} className={stiller.ikincil}>
        {istekAciklamasi}
      </p>
      <Input.TextArea
        id={istekKimligi}
        value={istek}
        onChange={(olay) => setIstek(olay.target.value)}
        autoSize={{ minRows: 2, maxRows: 5 }}
        maxLength={500}
        aria-describedby={aciklamaKimligi}
        aria-invalid={bosUyarisi || undefined}
        className={stiller.istekAlani}
      />
      {bosUyarisi ? (
        <UyariKutusu yuzey="yok">{t('taslak:cekmece.istekZorunlu')}</UyariKutusu>
      ) : null}
      {hazirlamaHatasi !== null ? (
        <UyariKutusu yuzey="yok">
          {hazirlamaHatasi || t('taslak:cekmece.hazirlamaHatasi')}
        </UyariKutusu>
      ) : null}
      {ornekIstekler.length > 0 ? (
        <div className={stiller.ornekler}>
          <p className={stiller.etiket}>{t('taslak:cekmece.orneklerBasligi')}</p>
          <ul className={stiller.ornekListesi}>
            {ornekIstekler.map((o) => (
              <li key={o}>
                <button
                  type="button"
                  className={stiller.ornekDugmesi}
                  aria-label={t('taslak:cekmece.ornekSecin', { ornek: o })}
                  onClick={() => {
                    setIstek(o);
                    setBosUyarisi(false);
                  }}
                >
                  {o}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={stiller.eylemler}>
        <AnaDugme htmlType="submit" loading={hazirlaniyor} disabled={hazirlaniyor}>
          {t('taslak:cekmece.hazirlayin')}
        </AnaDugme>
      </div>
    </form>
  );

  const sonucAdimi = (
    <div className={stiller.form}>
      <p role="status" className={stiller.vurguluMetin}>
        {sonuc === 'reddedildi'
          ? t('taslak:cekmece.sonuc.reddedildi')
          : t('taslak:cekmece.sonuc.onaylandi')}
      </p>
      <div className={stiller.eylemler}>
        <IkincilDugme onClick={yenidenBasla}>{t('taslak:cekmece.yeniTaslak')}</IkincilDugme>
        <AnaDugme onClick={kapat}>{t('taslak:cekmece.kapatin')}</AnaDugme>
      </div>
    </div>
  );

  let icerik: ReactNode;
  if (asama === 'istek') icerik = istekAdimi;
  else if (asama === 'sonuc') icerik = sonucAdimi;
  else {
    icerik = (
      <>
        <TaslakInceleme
          taslak={taslak}
          onayla={onayla}
          reddet={reddet}
          onaySuruyor={onaySuruyor}
          retSuruyor={retSuruyor}
          uyari={uyari}
          ornek={ornek}
          kaynakBaglantisi={kaynakBaglantisi}
        />
        {taslak && taslak.durum !== 'taslak' ? (
          <div className={stiller.eylemler}>
            <AnaDugme onClick={yenidenBasla}>{t('taslak:cekmece.yeniTaslak')}</AnaDugme>
          </div>
        ) : null}
      </>
    );
  }

  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (!acildi) kapandi?.();
  });

  return (
    <Drawer
      open={acik}
      placement={yerlesim === 'telefon' ? 'bottom' : 'right'}
      size={yerlesim === 'telefon' ? 'auto' : 640}
      styles={yerlesim === 'telefon' ? altSayfaStilleri('icerik') : undefined}
      title={t('taslak:cekmece.baslik')}
      onClose={mesgul ? undefined : kapat}
      closable={!mesgul}
      keyboard={!mesgul}
      mask={{ closable: !mesgul }}
      classNames={{ body: stiller.cekmeceGovdesi }}
      {...yasam}
      {...aiOznitelikleri('taslak-cekmecesi')}
    >
      <Gecis anahtar={asama}>{icerik}</Gecis>
    </Drawer>
  );
}
