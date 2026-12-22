import { CheckOutlined, LinkOutlined, RobotOutlined } from '@ant-design/icons';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { Gecis } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UretimEtiketi } from '@/katalog/UretimEtiketi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from './TaslakInceleme.module.css';
import { aiOznitelikleri, type AiBaglami, type AiUretim } from '@/katalog/ai';
import { aiAlani, kapSinifi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export interface TaslakAlani {
  alan: string;
  etiket: string;
  deger: string;
}

export interface TaslakHali {
  ozet: string;
  alanlar: TaslakAlani[];
}

/**
 * İncelenen taslak. Alan adları sunucunun `Taslak` şemasıyla aynıdır.
 * Böylece ekran sunucu yanıtını olduğu gibi verebilir. Burada hesap yapılmaz.
 */
export interface TaslakIncelemeVerisi {
  /** `karar` bir karara cevap, `kural` bir kural taslağına değişikliktir. */
  tur: 'karar' | 'kural';
  surum: number;
  durum: 'taslak' | 'onaylandi' | 'reddedildi' | 'eskidi';
  baslik: string;
  istek: string;
  once: TaslakHali;
  sonra: TaslakHali;
  farklar: Array<{ alan: string; etiket: string; once: string; sonra: string }>;
  gerekce: Array<{ kural: string; cumle: string }>;
  kaynaklar: Array<{ tur: string; baslik: string; adres: string }>;
  etki: { tutar: number; cumle: string } | null;
  onay_turu: 'para' | 'kural';
  geri_alinabilir: boolean;
}

export interface TaslakIncelemeOzellikleri {
  /** İncelenen taslak. `null` ise iskelet görünür. */
  taslak: TaslakIncelemeVerisi | null;
  /** Onay adımında "Evet, onaylayın" düğmesi bunu çağırır. */
  onayla: () => void;
  reddet: () => void;
  onaySuruyor?: boolean;
  retSuruyor?: boolean;
  /** İncelemedeki sorun. Örneğin "Taslak değişti. Yeni hâlini inceleyin." */
  uyari?: string | null;
  /** Taslak örnek asistandan geliyorsa doğrudur. "Örnek veri" etiketi görünür. */
  ornek?: boolean;
  /** Taslağı kim üretti. Sunucu taslağı kurallarla kurar. Varsayılan `kural`. */
  uretim?: AiUretim;
  /** Taslağın oluşturulma zamanı. Üretim etiketinin yanında yazılır. */
  veriZamani?: string;
  /** Kaynak bağlantısını çizer. Verilmezse düz bağlantı çizilir. */
  kaynakBaglantisi?: (kaynak: { adres: string; baslik: string }) => ReactNode;
  /** Başlık seviyesi. Varsayılan 2. */
  seviye?: 2 | 3;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa parça AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

type Adim = 'inceleme' | 'onay';

function HalSutunu({
  baslik,
  hal,
  degisenler,
  sutun,
}: {
  baslik: string;
  hal: TaslakHali;
  degisenler: ReadonlySet<string>;
  sutun: 'once' | 'sonra';
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  return (
    <section className={stiller.sutun} aria-labelledby={kimlik} data-sutun={sutun}>
      <h4 id={kimlik} className={stiller.sutunBasligi}>
        {baslik}
      </h4>
      <p className={stiller.metin}>{hal.ozet}</p>
      <dl className={stiller.alanlar}>
        {hal.alanlar.map((a) => {
          const degisti = sutun === 'sonra' && degisenler.has(a.alan);
          return (
            <div key={a.alan} className={stiller.alan} data-degisti={degisti ? 'evet' : 'hayir'}>
              <dt className={stiller.alanAdi}>{a.etiket}</dt>
              <dd className={stiller.alanDegeri}>
                {degisti ? (
                  <>
                    <mark className={stiller.isaret}>{a.deger}</mark>
                    <span className={stiller.degisti}>
                      <CheckOutlined aria-hidden /> {t('taslak:inceleme.degisti')}
                    </span>
                  </>
                ) : (
                  a.deger
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

/**
 * Asistan taslağının önce ve sonra incelemesi.
 * Masaüstünde iki sütun, telefonda alt alta durur. Değişen alanlar tokenlı vurguyla işaretlenir.
 * "Onaylayın" doğrudan onay vermez. Önce açık bir onay adımı gelir.
 * Onay adımı para ya da kural etkisini ve geri alınıp alınamayacağını söyler.
 * Parça kutu içinde kutu kurmaz. Bölümler boşluk, başlık ve ince çizgiyle ayrılır.
 * Kayıt verilirse AI düğmesi üst alanın ilk satırının sağında durur.
 */
export function TaslakInceleme({
  taslak,
  onayla,
  reddet,
  onaySuruyor = false,
  retSuruyor = false,
  uyari = null,
  ornek = false,
  uretim = 'kural',
  veriZamani,
  kaynakBaglantisi,
  seviye = 2,
  ai,
  aiDugmesi = true,
}: TaslakIncelemeOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const [adim, setAdim] = useState<Adim>('inceleme');
  const [gorulenSurum, setGorulenSurum] = useState(taslak?.surum ?? 0);

  // Taslağın sürümü değişince kullanıcı yeni hâli inceler. Onay adımı kapanır.
  if (taslak && taslak.surum !== gorulenSurum) {
    setGorulenSurum(taslak.surum);
    setAdim('inceleme');
  }

  if (!taslak) {
    return (
      <div className={stiller.kok} {...aiOznitelikleri('taslak-inceleme', ai, tanim.ai.eylemler)}>
        <YukleniyorDurumu metin={t('taslak:inceleme.yukleniyor')} />
      </div>
    );
  }

  const Baslik = seviye === 2 ? 'h2' : 'h3';
  const AltBaslik = seviye === 2 ? 'h3' : 'h4';
  const aiAlan = aiAlani(ai, tanim.ai.eylemler, aiDugmesi);
  const acik = taslak.durum === 'taslak';
  const degisenler = new Set(taslak.farklar.map((f) => f.alan));
  const mesgul = onaySuruyor || retSuruyor;
  const baglanti =
    kaynakBaglantisi ??
    ((k: { adres: string; baslik: string }) => (
      <a href={k.adres} className={stiller.baglanti}>
        {k.baslik}
      </a>
    ));

  let kapaliNot: string | null = null;
  if (taslak.durum === 'onaylandi') kapaliNot = t('taslak:inceleme.durum.onaylandi');
  if (taslak.durum === 'reddedildi') kapaliNot = t('taslak:inceleme.durum.reddedildi');
  if (taslak.durum === 'eskidi') kapaliNot = t('taslak:inceleme.durum.eskidi');

  const inceleme = (
    <>
      <section className={stiller.bolum} aria-labelledby={`${baslikKimligi}-karsilastirma`}>
        <AltBaslik id={`${baslikKimligi}-karsilastirma`} className={stiller.bolumBasligi}>
          {t('taslak:inceleme.karsilastirmaBasligi')}
        </AltBaslik>
        {taslak.farklar.length === 0 ? (
          <p className={stiller.metin}>{t('taslak:inceleme.degisiklikYok')}</p>
        ) : null}
        <div className={stiller.karsilastirma}>
          <HalSutunu
            baslik={t('taslak:inceleme.simdi')}
            hal={taslak.once}
            degisenler={degisenler}
            sutun="once"
          />
          <HalSutunu
            baslik={t('taslak:inceleme.taslakta')}
            hal={taslak.sonra}
            degisenler={degisenler}
            sutun="sonra"
          />
        </div>
      </section>

      <section className={stiller.bolum} aria-labelledby={`${baslikKimligi}-etki`}>
        <AltBaslik id={`${baslikKimligi}-etki`} className={stiller.bolumBasligi}>
          {t('taslak:inceleme.etkiBasligi')}
        </AltBaslik>
        <p className={stiller.metin}>
          {taslak.etki ? (
            <TutarCumlesi deger={taslak.etki.tutar} kalip={taslak.etki.cumle} />
          ) : (
            t('taslak:inceleme.etkiYok')
          )}
        </p>
      </section>

      <section className={stiller.bolum} aria-labelledby={`${baslikKimligi}-gerekce`}>
        <AltBaslik id={`${baslikKimligi}-gerekce`} className={stiller.bolumBasligi}>
          {t('taslak:inceleme.gerekceBasligi')}
        </AltBaslik>
        <ul className={stiller.liste}>
          {taslak.gerekce.map((g) => (
            <li key={g.kural}>{g.cumle}</li>
          ))}
        </ul>
        <p className={stiller.ikincil}>{t('taslak:inceleme.gerekceNotu')}</p>
      </section>

      <section className={stiller.bolum} aria-labelledby={`${baslikKimligi}-kaynak`}>
        <AltBaslik id={`${baslikKimligi}-kaynak`} className={stiller.bolumBasligi}>
          {t('taslak:inceleme.kaynakBasligi')}
        </AltBaslik>
        <ul className={stiller.kaynaklar}>
          {taslak.kaynaklar.map((k) => (
            <li key={`${k.tur}-${k.adres}`} className={stiller.kaynak}>
              <LinkOutlined aria-hidden className={stiller.kaynakSimgesi} />
              {baglanti(k)}
            </li>
          ))}
        </ul>
      </section>

      {acik ? (
        <div className={stiller.eylemler}>
          <IkincilDugme
            onClick={reddet}
            loading={retSuruyor}
            disabled={mesgul}
            aria-describedby={baslikKimligi}
          >
            {t('taslak:inceleme.reddedin')}
          </IkincilDugme>
          <AnaDugme
            onClick={() => setAdim('onay')}
            disabled={mesgul}
            aria-describedby={baslikKimligi}
          >
            {t('taslak:inceleme.onaylayin')}
          </AnaDugme>
        </div>
      ) : null}
    </>
  );

  const onayAdimi = (
    <section className={stiller.bolum} aria-labelledby={`${baslikKimligi}-onay`}>
      <AltBaslik id={`${baslikKimligi}-onay`} className={stiller.bolumBasligi}>
        {t('taslak:onay.baslik')}
      </AltBaslik>
      <p className={stiller.metin}>
        {taslak.tur === 'kural'
          ? t('taslak:onay.kural')
          : taslak.onay_turu === 'para'
            ? t('taslak:onay.para')
            : t('taslak:onay.kararKurali')}
      </p>
      {taslak.etki ? (
        <p className={stiller.metin}>
          <TutarCumlesi deger={taslak.etki.tutar} kalip={taslak.etki.cumle} />
        </p>
      ) : null}
      {taslak.farklar.length > 0 ? (
        <>
          <p className={stiller.metin}>{t('taslak:onay.degisikliklerBasligi')}</p>
          <ul className={stiller.liste}>
            {taslak.farklar.map((f) => (
              <li key={f.alan}>
                {t('taslak:onay.degisiklik', { etiket: f.etiket, once: f.once, sonra: f.sonra })}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className={stiller.vurguluMetin}>
        {taslak.geri_alinabilir ? t('taslak:onay.geriAlinabilir') : t('taslak:onay.geriAlinamaz')}
      </p>
      <div className={stiller.eylemler}>
        <IkincilDugme onClick={() => setAdim('inceleme')} disabled={onaySuruyor}>
          {t('taslak:onay.geri')}
        </IkincilDugme>
        <AnaDugme onClick={onayla} loading={onaySuruyor} disabled={onaySuruyor}>
          {t('taslak:onay.evet')}
        </AnaDugme>
      </div>
    </section>
  );

  return (
    <article
      className={stiller.kok}
      aria-labelledby={baslikKimligi}
      {...aiOznitelikleri('taslak-inceleme', ai, tanim.ai.eylemler)}
      data-durum={taslak.durum}
    >
      <header className={kapSinifi(stiller.ust, aiAlan)}>
        <p className={stiller.koken}>
          <RobotOutlined aria-hidden /> {t('taslak:inceleme.asistanTaslagi')}
          <span className={stiller.surum}>
            {t('taslak:inceleme.surum', { surum: taslak.surum })}
          </span>
        </p>
        {aiAlan.dugme}
        <UretimEtiketi uretim={uretim} veriZamani={veriZamani} />
        {ornek && uretim !== 'ornek' ? <UretimEtiketi uretim="ornek" /> : null}
        <Baslik id={baslikKimligi} className={stiller.baslik}>
          {taslak.baslik}
        </Baslik>
        <p className={stiller.ikincil}>
          {taslak.istek
            ? t('taslak:inceleme.istek', { istek: taslak.istek })
            : t('taslak:inceleme.istekYok')}
        </p>
      </header>

      {uyari !== null ? <UyariKutusu yuzey="yok">{uyari}</UyariKutusu> : null}
      {kapaliNot ? <p className={stiller.vurguluMetin}>{kapaliNot}</p> : null}

      <Gecis anahtar={`${taslak.surum}-${adim}`} tur="icerik">
        <div className={stiller.govde}>{adim === 'onay' && acik ? onayAdimi : inceleme}</div>
      </Gecis>
    </article>
  );
}
