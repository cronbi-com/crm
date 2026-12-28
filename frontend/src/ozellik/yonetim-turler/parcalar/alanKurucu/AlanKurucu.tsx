import { Input, Switch } from 'antd';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { ALAN_TURLERI, alanKimligi, type AlanTaslagi, type AlanTuru } from './alanlar';
import { turEtiketi } from './metinler';
import stiller from './AlanKurucu.module.css';

export interface AlanHatalari {
  baslik?: string;
  secenekler?: string;
}

export interface AlanKurucuOzellikleri {
  alanlar: readonly AlanTaslagi[];
  hatalar?: Readonly<Record<string, AlanHatalari>>;
  /** Yeni alanı ekler ve kimliğini döndürür. */
  alanEkle: () => string;
  alanSil: (kimlik: string) => void;
  alanTasi: (kimlik: string, yon: -1 | 1) => void;
  alanGuncelle: (
    kimlik: string,
    yama: Partial<Pick<AlanTaslagi, 'baslik' | 'tur' | 'zorunlu' | 'aciklama'>>,
  ) => void;
  /** Yeni seçeneği ekler ve kimliğini döndürür. */
  secenekEkle: (alanKimligi: string) => string;
  secenekSil: (alanKimligi: string, kimlik: string) => void;
  secenekGuncelle: (alanKimligi: string, kimlik: string, etiket: string) => void;
}

/** Çizimden sonra öğeye odaklanır. Öğe yoksa yedeğe odaklanır. */
function sonraOdakla(kimlik: string, yedek?: string) {
  requestAnimationFrame(() => {
    const oge = document.getElementById(kimlik) as HTMLElement | null;
    const hedef =
      oge && !(oge as HTMLButtonElement).disabled
        ? oge
        : yedek
          ? document.getElementById(yedek)
          : null;
    hedef?.focus();
  });
}

/**
 * Tür alanlarını kod yazmadan kurar.
 * Her satır bir alandır. Alanlar eklenir, silinir ve sıralanır.
 */
export function AlanKurucu({
  alanlar,
  hatalar,
  alanEkle,
  alanSil,
  alanTasi,
  alanGuncelle,
  secenekEkle,
  secenekSil,
  secenekGuncelle,
}: AlanKurucuOzellikleri) {
  const { t } = useTranslation();
  const [duyuru, setDuyuru] = useState('');
  const ekleKimligi = `alan-ekle-${useId()}`;

  const turSecenekleri = ALAN_TURLERI.map((tur) => ({ value: tur, label: turEtiketi(t, tur) }));

  function ekle() {
    const kimlik = alanEkle();
    setDuyuru(t('yonetim-turler:alanKurucu.duyuru.eklendi', { sira: alanlar.length + 1 }));
    sonraOdakla(alanKimligi.baslik(kimlik));
  }

  function sil(kimlik: string) {
    alanSil(kimlik);
    setDuyuru(t('yonetim-turler:alanKurucu.duyuru.silindi'));
    sonraOdakla(ekleKimligi);
  }

  function tasi(kimlik: string, yer: number, yon: -1 | 1) {
    alanTasi(kimlik, yon);
    setDuyuru(t('yonetim-turler:alanKurucu.duyuru.tasindi', { sira: yer + yon + 1 }));
    const ayni = yon === -1 ? alanKimligi.yukari(kimlik) : alanKimligi.asagi(kimlik);
    const diger = yon === -1 ? alanKimligi.asagi(kimlik) : alanKimligi.yukari(kimlik);
    sonraOdakla(ayni, diger);
  }

  function secenekEkleVeOdakla(alan: string) {
    const kimlik = secenekEkle(alan);
    sonraOdakla(alanKimligi.secenek(alan, kimlik));
  }

  function secenekSilVeOdakla(alan: string, kimlik: string) {
    secenekSil(alan, kimlik);
    sonraOdakla(alanKimligi.secenekler(alan));
  }

  return (
    <div className={stiller.kurucu}>
      <p className={stiller.aciklama}>{t('yonetim-turler:alanKurucu.aciklama')}</p>

      {alanlar.length === 0 ? (
        <p className={stiller.bos}>{t('yonetim-turler:alanKurucu.bos')}</p>
      ) : (
        <ol className={stiller.satirlar}>
          {alanlar.map((alan, yer) => {
            const sira = yer + 1;
            const hata = hatalar?.[alan.kimlik];
            const k = alan.kimlik;
            const baslikHataKimligi = `${alanKimligi.baslik(k)}-hata`;
            const secenekHataKimligi = `${alanKimligi.secenekler(k)}-hata`;
            const zorunluEtiketi = `${alanKimligi.zorunlu(k)}-etiket`;
            const aciklamaYardimi = `${alanKimligi.aciklama(k)}-yardim`;
            return (
              <li key={k} className={stiller.satir}>
                <fieldset className={stiller.grup}>
                  <legend className={stiller.satirBasligi}>
                    {t('yonetim-turler:alanKurucu.satirBasligi', { sira })}
                  </legend>

                  <div className={stiller.alan}>
                    <label htmlFor={alanKimligi.baslik(k)} className={stiller.etiket}>
                      {t('yonetim-turler:alanKurucu.baslik')}
                    </label>
                    <Input
                      id={alanKimligi.baslik(k)}
                      value={alan.baslik}
                      maxLength={80}
                      aria-required="true"
                      aria-invalid={hata?.baslik ? true : undefined}
                      aria-describedby={hata?.baslik ? baslikHataKimligi : undefined}
                      onChange={(e) => alanGuncelle(k, { baslik: e.target.value })}
                    />
                    {hata?.baslik ? (
                      <p id={baslikHataKimligi} className={stiller.hata}>
                        {hata.baslik}
                      </p>
                    ) : null}
                  </div>

                  <MarkaliSecim
                    etiket={t('yonetim-turler:alanKurucu.tur')}
                    id={alanKimligi.tur(k)}
                    value={alan.tur}
                    options={turSecenekleri}
                    onChange={(deger) => alanGuncelle(k, { tur: deger as AlanTuru })}
                  />

                  <label className={stiller.anahtar}>
                    <Switch
                      id={alanKimligi.zorunlu(k)}
                      checked={alan.zorunlu}
                      aria-labelledby={zorunluEtiketi}
                      onChange={(zorunlu) => alanGuncelle(k, { zorunlu })}
                    />
                    <span id={zorunluEtiketi}>{t('yonetim-turler:alanKurucu.zorunlu')}</span>
                  </label>

                  <div className={stiller.alan}>
                    <label htmlFor={alanKimligi.aciklama(k)} className={stiller.etiket}>
                      {t('yonetim-turler:alanKurucu.aciklamaEtiketi')}
                    </label>
                    <p id={aciklamaYardimi} className={stiller.yardim}>
                      {t('yonetim-turler:alanKurucu.aciklamaYardim')}
                    </p>
                    <Input
                      id={alanKimligi.aciklama(k)}
                      value={alan.aciklama}
                      maxLength={200}
                      aria-describedby={aciklamaYardimi}
                      onChange={(e) => alanGuncelle(k, { aciklama: e.target.value })}
                    />
                  </div>

                  {alan.tur === 'secenek' ? (
                    <div className={stiller.secenekler}>
                      <h3 className={stiller.altBaslik}>
                        {t('yonetim-turler:alanKurucu.secenekler')}
                      </h3>
                      <p className={stiller.yardim}>
                        {t('yonetim-turler:alanKurucu.seceneklerAciklama')}
                      </p>
                      {alan.secenekler.length === 0 ? (
                        <p className={stiller.bos}>{t('yonetim-turler:alanKurucu.secenekBos')}</p>
                      ) : (
                        <ol className={stiller.secenekListesi}>
                          {alan.secenekler.map((secenek, sYer) => {
                            const sSira = sYer + 1;
                            const girdi = alanKimligi.secenek(k, secenek.kimlik);
                            return (
                              <li key={secenek.kimlik} className={stiller.secenek}>
                                <div className={stiller.alan}>
                                  <label htmlFor={girdi} className={stiller.etiket}>
                                    {t('yonetim-turler:alanKurucu.secenekEtiketi', {
                                      sira: sSira,
                                    })}
                                  </label>
                                  <Input
                                    id={girdi}
                                    value={secenek.etiket}
                                    maxLength={60}
                                    onChange={(e) =>
                                      secenekGuncelle(k, secenek.kimlik, e.target.value)
                                    }
                                  />
                                </div>
                                <IkincilDugme
                                  className={stiller.secenekSil}
                                  aria-label={t('yonetim-turler:alanKurucu.secenekSilinErisim', {
                                    sira: sSira,
                                  })}
                                  onClick={() => secenekSilVeOdakla(k, secenek.kimlik)}
                                >
                                  {t('yonetim-turler:alanKurucu.secenekSilin')}
                                </IkincilDugme>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                      {hata?.secenekler ? (
                        <p id={secenekHataKimligi} className={stiller.hata}>
                          {hata.secenekler}
                        </p>
                      ) : null}
                      <IkincilDugme
                        id={alanKimligi.secenekler(k)}
                        aria-describedby={hata?.secenekler ? secenekHataKimligi : undefined}
                        onClick={() => secenekEkleVeOdakla(k)}
                      >
                        {t('yonetim-turler:alanKurucu.secenekEkleyin')}
                      </IkincilDugme>
                    </div>
                  ) : null}

                  <EylemSatiri>
                    <IkincilDugme
                      id={alanKimligi.yukari(k)}
                      disabled={yer === 0}
                      aria-label={t('yonetim-turler:alanKurucu.erisim.yukariTasiyin', { sira })}
                      onClick={() => tasi(k, yer, -1)}
                    >
                      {t('yonetim-turler:alanKurucu.yukariTasiyin')}
                    </IkincilDugme>
                    <IkincilDugme
                      id={alanKimligi.asagi(k)}
                      disabled={yer === alanlar.length - 1}
                      aria-label={t('yonetim-turler:alanKurucu.erisim.asagiTasiyin', { sira })}
                      onClick={() => tasi(k, yer, 1)}
                    >
                      {t('yonetim-turler:alanKurucu.asagiTasiyin')}
                    </IkincilDugme>
                    <IkincilDugme
                      aria-label={t('yonetim-turler:alanKurucu.erisim.silin', { sira })}
                      onClick={() => sil(k)}
                    >
                      {t('yonetim-turler:alanKurucu.silin')}
                    </IkincilDugme>
                  </EylemSatiri>
                </fieldset>
              </li>
            );
          })}
        </ol>
      )}

      <IkincilDugme id={ekleKimligi} className={stiller.ekle} onClick={ekle}>
        {t('yonetim-turler:alanKurucu.alanEkleyin')}
      </IkincilDugme>

      <p className={stiller.duyuru} aria-live="polite">
        {duyuru}
      </p>
    </div>
  );
}
