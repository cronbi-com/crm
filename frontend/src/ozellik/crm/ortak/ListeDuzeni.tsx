import { Input } from 'antd';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { GorunumSecici, type GorunumSecenegi } from './GorunumSecici';
import stiller from './ListeDuzeni.module.css';

export interface ListeSuzgeci {
  /** Bölümün adı. Ekran okuyucu okur. */
  baslik: string;
  araEtiketi: string;
  ara: string | undefined;
  aramaYap: (ara: string) => void;
  /** Süzgeç seçiliyse temizleme düğmesi görünür. */
  secili: boolean;
  temizle: () => void;
  /** Temizleme düğmesinin adı. Verilmezse "Süzgeci temizleyin" yazar. */
  temizleEtiketi?: string;
  /** Ek seçimler. Geniş ekranda aramanın yanında, telefonda ayar bölümünde durur. */
  secimler?: readonly ReactNode[];
  /**
   * Etkin seçimlerin kısa metni. Örnek: "Adayın durumu: Kayıp".
   * Telefonda seçimler kapalı bölümdedir. Liste neden kısa, kullanıcı buradan anlar.
   */
  etkinSecimler?: readonly string[];
}

export interface ListeGorunumSecimi {
  etiket: string;
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  sec: (kod: string) => void;
}

export interface ListeDuzeniOzellikleri {
  baslik: string;
  soru: string;
  /** Listenin kısa özeti. İlk cümle öne çıkar, ötekiler yanında durur. */
  ozet?: { baslik: string; cumleler: readonly ReactNode[] } | null;
  /** Sayfanın tek ana düğmesi. Geniş ekranda başlığın sağında durur. */
  anaEylem?: ReactNode;
  /** Kullanıcı yazamıyorsa nedenini söyleyen cümle. */
  bilgi?: ReactNode;
  suzgec?: ListeSuzgeci | null;
  gorunum?: ListeGorunumSecimi | null;
  /** Dosyadan alma ve dosyaya verme işleri. Seyrek kullanılır, bu yüzden kapalı başlar. */
  dosya?: ReactNode;
  /** Ek bağlantı. Örneğin mükerrer kayıtlar. */
  baglanti?: ReactNode;
  /** Listenin üstündeki sonuç cümlesi. */
  sonuc?: ReactNode;
  /** Sayfanın sonundaki açıklama. */
  altBilgi?: ReactNode;
  children: ReactNode;
}

function AramaAlani({ suzgec }: { suzgec: ListeSuzgeci }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [metin, setMetin] = useState(suzgec.ara ?? '');
  // Arama adresten değişirse (geri tuşu, temizleme) kutu da değişir. Form sökülmez, odak kaybolmaz.
  const [sonAra, setSonAra] = useState(suzgec.ara);
  if (suzgec.ara !== sonAra) {
    setSonAra(suzgec.ara);
    setMetin(suzgec.ara ?? '');
  }
  function gonder(olay: FormEvent<HTMLFormElement>) {
    olay.preventDefault();
    suzgec.aramaYap(metin);
  }
  return (
    <form className={stiller.arama} role="search" aria-label={suzgec.baslik} onSubmit={gonder}>
      <label htmlFor={kimlik} className={stiller.etiket}>
        {suzgec.araEtiketi}
      </label>
      <div className={stiller.aramaSatiri}>
        <Input
          id={kimlik}
          type="search"
          enterKeyHint="search"
          className={stiller.kutu}
          value={metin}
          placeholder={t('crm:suzgec.araIpucu')}
          autoComplete="off"
          onChange={(olay) => setMetin(olay.target.value)}
        />
        <IkincilDugme htmlType="submit">{t('crm:suzgec.bul')}</IkincilDugme>
      </div>
    </form>
  );
}

/**
 * Liste sayfalarının ortak düzeni: başlık, kısa özet, araçlar ve kayıtlar.
 *
 * Kullanıcı bu sayfaya bir kayıt bulmak için gelir. Bu yüzden kayıtlar ilk ekranda başlar.
 * - Geniş ekran: ana düğme başlığın sağındadır. Arama, seçimler ve dosya işleri tek satırdadır.
 * - Telefon: arama hep görünür. Süzgeç, görünüm ve dosya işleri "Listeyi ayarlayın"
 *   düğmesinin altında açılır.
 * Adaylar, Fırsatlar, Kişiler, Kurumlar, Görevler ve Destek talepleri bu düzeni kullanır.
 */
export function ListeDuzeni({
  baslik,
  soru,
  ozet,
  anaEylem,
  bilgi,
  suzgec,
  gorunum,
  dosya,
  baglanti,
  sonuc,
  altBilgi,
  children,
}: ListeDuzeniOzellikleri) {
  const { t } = useTranslation();
  const masaustu = useYerlesim() === 'masaustu';
  const [acik, setAcik] = useState(false);
  const bolumKimligi = useId();
  const gorunumBasligi = useId();
  const secimler = suzgec?.secimler ?? [];
  // Telefonda ayar bölümünde bir şey yoksa düğme çizilmez.
  const ayarVar = masaustu
    ? Boolean(dosya)
    : Boolean(dosya || gorunum || baglanti || secimler.length > 0);

  const temizle = suzgec?.secili ? (
    <IkincilDugme onClick={suzgec.temizle}>
      {suzgec.temizleEtiketi ?? t('crm:suzgec.temizle')}
    </IkincilDugme>
  ) : null;
  const ayarDugmesi = ayarVar ? (
    <IkincilDugme
      className={masaustu ? undefined : stiller.ayarDugmesi}
      aria-expanded={acik}
      aria-controls={bolumKimligi}
      onClick={() => setAcik((onceki) => !onceki)}
    >
      {masaustu ? t('crm:duzen.dosyaAktar') : t('crm:duzen.ayarla')}
    </IkincilDugme>
  ) : null;

  const ilkGorunum = gorunum?.secili === gorunum?.secenekler[0]?.kod;
  const aciklama = gorunum?.secenekler.find((s) => s.kod === gorunum.secili)?.aciklama;
  // Araması olmayan listede dosya düğmesi başlığın yanına gelir. Tek düğme için satır açılmaz.
  const basliktaAyar = masaustu && !suzgec ? ayarDugmesi : null;
  const kayitlar = (
    <div className={stiller.govde}>
      {sonuc}
      {children}
    </div>
  );

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={baslik}
        aciklama={soru}
        eylem={
          basliktaAyar ? (
            <>
              {basliktaAyar}
              {anaEylem}
            </>
          ) : (
            anaEylem
          )
        }
      />
      {ozet && ozet.cumleler.length > 0 ? (
        <CevapBolumu baslik={ozet.baslik} yogun>
          {ozet.cumleler.map((cumle, sira) => (
            <p key={sira}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {bilgi}
      {suzgec || ayarVar ? (
        <div className={stiller.araclar} data-parca="liste-araclari" data-suzgec-secimleri>
          {basliktaAyar ? null : (
            <div className={stiller.satir}>
              {suzgec ? <AramaAlani suzgec={suzgec} /> : null}
              {masaustu
                ? secimler.map((secim, sira) => (
                    <div key={sira} className={stiller.secim}>
                      {secim}
                    </div>
                  ))
                : null}
              {!masaustu && !acik && suzgec?.etkinSecimler?.length ? (
                <p className={stiller.cumle}>{suzgec.etkinSecimler.join(', ')}</p>
              ) : null}
              {temizle}
              {masaustu ? (
                <div className={`${stiller.satir} ${stiller.sagda}`}>
                  {baglanti}
                  {ayarDugmesi}
                </div>
              ) : (
                ayarDugmesi
              )}
            </div>
          )}
          {ayarVar ? (
            <div id={bolumKimligi}>
              <Acilir acik={acik}>
                <div className={stiller.ayarlar}>
                  {masaustu ? null : (
                    <>
                      {secimler.length > 0 || gorunum ? (
                        <div className={stiller.secimler}>
                          {gorunum ? (
                            <MarkaliSecim
                              etiket={gorunum.etiket}
                              value={gorunum.secili}
                              onChange={gorunum.sec}
                              options={gorunum.secenekler.map((s) => ({
                                value: s.kod,
                                label: s.ad,
                              }))}
                            />
                          ) : null}
                          {secimler.map((secim, sira) => (
                            <div key={sira}>{secim}</div>
                          ))}
                        </div>
                      ) : null}
                      {aciklama && ilkGorunum ? <p className={stiller.cumle}>{aciklama}</p> : null}
                      {baglanti}
                    </>
                  )}
                  {dosya ? <div className={stiller.dosya}>{dosya}</div> : null}
                </div>
              </Acilir>
            </div>
          ) : null}
        </div>
      ) : null}
      {gorunum && masaustu ? (
        <GorunumSecici {...gorunum}>{kayitlar}</GorunumSecici>
      ) : gorunum ? (
        <section className={stiller.govde} aria-labelledby={gorunumBasligi}>
          <h2 id={gorunumBasligi} className={stiller.gizli}>
            {gorunum.etiket}
          </h2>
          {/* İlk görünüm kendini anlatır. Öteki görünümde neyin gösterildiği burada yazar. */}
          {aciklama && !ilkGorunum ? <p className={stiller.cumle}>{aciklama}</p> : null}
          {kayitlar}
        </section>
      ) : (
        kayitlar
      )}
      {altBilgi}
    </div>
  );
}
