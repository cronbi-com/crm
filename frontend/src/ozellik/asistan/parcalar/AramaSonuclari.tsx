import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { AsistanKayitSonucu } from '@/baglanti/asistan';
import { adresEtkinMi } from '@/baglanti/kip';
import type { SayfaSonucu } from '../model/sayfaArama';
import { IcBaglanti } from './IcBaglanti';
import stiller from './parcalar.module.css';

/**
 * "Ara" kipinin sonuçları. Önce sayfalar, sonra kayıtlar listelenir.
 * Her sonuç bir ekrana gider. Kayıtlar sunucudan gelir. Kullanıcı yalnız görebildiğini görür.
 */
export function AramaSonuclari({
  sonuclar,
  kayitlar,
  turAdi,
  secildi,
  tumu = null,
  tur = null,
}: {
  /** Sayfa sonuçları. Kullanıcı kayıt türü seçtiyse `null` olur ve bölüm çizilmez. */
  sonuclar: SayfaSonucu[] | null;
  /** Kayıt sonuçları. `null` ise kayıt araması yoktur ya da sürüyordur. */
  kayitlar: AsistanKayitSonucu[] | null;
  turAdi: (tur: string) => string;
  secildi?: () => void;
  /** Aranan metin. Verilirse bütün müşteri kayıtlarını gösteren sayfanın bağlantısı çizilir. */
  tumu?: string | null;
  /** Seçili kayıt türü. Bağlantı arama sayfasını aynı türle açar. */
  tur?: string | null;
}) {
  const { t } = useTranslation();
  const baslik = useId();
  return (
    <div className={stiller.arama} aria-live="polite">
      {sonuclar ? (
        <section aria-labelledby={baslik} className={stiller.arama}>
          <h3 id={baslik} className={stiller.altBaslik}>
            {t('asistan:niyet.aramaBasligi')}
          </h3>
          {sonuclar.length === 0 ? (
            <p className={stiller.aciklama}>{t('asistan:niyet.aramaBos')}</p>
          ) : (
            <>
              <p className={stiller.aciklama}>{t('asistan:niyet.aramaIpucu')}</p>
              <ul className={stiller.aramaListesi}>
                {sonuclar.map((s) => (
                  <li key={s.kimlik}>
                    <span onClickCapture={secildi}>
                      <IcBaglanti adres={s.yol} className={stiller.aramaBaglantisi}>
                        <span className={stiller.aramaBasligi}>{s.baslik}</span>
                        <span className={stiller.aramaSorusu}>{s.soru}</span>
                      </IcBaglanti>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ) : null}
      {kayitlar ? (
        <KayitBaglantilari
          baslik={t('asistan:niyet.kayitlarBasligi')}
          kayitlar={kayitlar}
          turAdi={turAdi}
          secildi={secildi}
          bosMetni={t('asistan:niyet.kayitlarBos')}
          tumu={tumu}
          tur={tur}
        />
      ) : null}
    </div>
  );
}

/** Kayıt bağlantıları. Her bağlantı kaydın sayfasını açar. */
export function KayitBaglantilari({
  baslik,
  kayitlar,
  turAdi,
  secildi,
  bosMetni,
  tumu = null,
  tur = null,
}: {
  baslik: string;
  kayitlar: readonly AsistanKayitSonucu[];
  turAdi: (tur: string) => string;
  secildi?: () => void;
  /** Kayıt yoksa yazan cümle. */
  bosMetni?: string;
  tumu?: string | null;
  tur?: string | null;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  return (
    <section aria-labelledby={kimlik} className={stiller.arama} aria-live="polite">
      <h3 id={kimlik} className={stiller.altBaslik}>
        {baslik}
      </h3>
      {kayitlar.length === 0 ? (
        <p className={stiller.aciklama}>{bosMetni}</p>
      ) : (
        <ul className={stiller.aramaListesi}>
          {kayitlar.map((k) => (
            <li key={`${k.tur}:${k.kimlik}`}>
              <span onClickCapture={secildi}>
                <IcBaglanti adres={k.adres} className={stiller.aramaBaglantisi}>
                  <span className={stiller.aramaBasligi}>{k.baslik}</span>
                  <span className={stiller.aramaSorusu}>
                    {turAdi(k.tur)}. {k.aciklama}
                  </span>
                </IcBaglanti>
              </span>
            </li>
          ))}
        </ul>
      )}
      {tumu && adresEtkinMi('crm-ara') ? (
        <span onClickCapture={secildi}>
          <IcBaglanti
            adres={`/crm/ara?${new URLSearchParams({ ara: tumu, ...(tur ? { tur } : {}) }).toString()}`}
            className={stiller.aramaBaglantisi}
          >
            <span className={stiller.aramaBasligi}>{t('asistan:niyet.butunKayitlar')}</span>
          </IcBaglanti>
        </span>
      ) : null}
    </section>
  );
}
