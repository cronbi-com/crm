import { Input, type InputRef } from 'antd';
import { useId, useState, type FormEvent, type ReactNode, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AnaDugme } from '@/katalog/AnaDugme';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { kisaAd } from '@/katalog/kisaAd';
import { FunnelXIcon, MagnifyingGlassIcon, PlusIcon, SlidersHorizontalIcon } from '@/tasarim/simge';
import { ARAC_KURALLARI, kararVer } from '@/tasarim/sistem/kurallar';
import { aracaOdaklan } from './aracaOdaklan';
import stiller from './ListeDuzeni.module.css';
import { tanim } from './tanim';

export interface GorunumSecenegi {
  kod: string;
  /** Görünümün seçim kutusunda yazan adı. */
  ad: string;
  /** Görünümün ne gösterdiğini söyleyen tek cümle. Adı yeten görünüme yazılmaz. */
  aciklama?: string;
}

/** Tek seçimli süzgeç. Araç satırında adı kutunun içinde yazar. */
export interface ListeSecimi {
  kod: string;
  /** Seçimin tam adı. Örnek: "Adayın durumu". */
  etiket: string;
  /** Kutunun içinde yazan kısa ad. Örnek: "Durum". */
  kisaEtiket: string;
  deger: string;
  secenekler: readonly { value: string; label: string }[];
  sec: (deger: string) => void;
}

export interface ListeSuzgeci {
  /** Bölümün adı. Ekran okuyucu okur. */
  baslik: string;
  /** Arama kutusunun adı. Kutu boşken içinde de yazar. */
  araEtiketi?: string;
  ara?: string;
  /** Verilmezse arama kutusu çizilmez. */
  aramaYap?: (ara: string) => void;
  /**
   * Telefonda arama kutusu ayar bölümünde açılır. Üst alanı zaten dolu olan liste kullanır.
   * Böylece ilk kayıt ilk ekranda kalır. Üst çubuktaki kayıt araması yine tek dokunuştadır.
   */
  aramaAyarda?: boolean;
  /** Süzgeç seçiliyse temizleme düğmesi görünür. */
  secili: boolean;
  temizle: () => void;
  /** Temizleme düğmesinin adı. Verilmezse "Süzgeci temizleyin" yazar. */
  temizleEtiketi?: string;
  /** Ek seçimler. Geniş ekranda aramanın yanında, telefonda ayar bölümünde durur. */
  secimler?: readonly ListeSecimi[];
  /**
   * Etkin seçimlerin kısa metni. Örnek: "Adayın durumu: Kayıp".
   * Telefonda seçimler kapalı bölümdedir. Liste neden kısa, kullanıcı buradan anlar.
   */
  etkinSecimler?: readonly string[];
}

export interface ListeGorunumSecimi {
  /** Seçimin sorusu. Örnek: "Adayları nasıl görmek istiyorsunuz?" */
  etiket: string;
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  /** Sayfanın kendiliğinden açtığı görünüm. Verilmezse ilk seçenektir. */
  varsayilan?: string;
  sec: (kod: string) => void;
}

/** Pencere açan liste aracı. Örnek: "Filtre", "Sırala" ve "Sütunlar". */
export interface ListeIsi {
  kod: string;
  /** Düğmenin kimliği. İş bitince odak bu düğmeye dönebilir. */
  kimlik?: string;
  etiket: string;
  simge: ReactNode;
  /** Etkin koşul sayısı. Sıfırsa düğmede sayı yazmaz. */
  sayi: number;
  /** Sayı varken düğmenin tam adı. Örnek: "Filtre, 2 koşul etkin". */
  sayiEtiketi: string;
  /** Verilirse düğme pencere açmaz, bir kipi açar ve kapatır. */
  basili?: boolean;
  /**
   * Doğruysa araç telefonda da araç satırında durur. Görünüm seçimi de satırdaysa yer kalmaz,
   * araç ayar bölümüne iner. Geniş ekranda adı öteki araçlardan sonra kısalır.
   */
  satirda?: boolean;
  tikla: () => void;
}

export interface ListeAnaEylemi {
  /** Düğmenin adı. Fiille biter. Örnek: "Yeni aday ekleyin". */
  etiket: string;
  tikla: () => void;
  /** Düğmenin kimliği. Açılan pencere kapanınca odak bu düğmeye döner. */
  id?: string;
  /** Ekranda başka bir ana düğme varsa bu düğme ikincil çizilir. */
  ikincil?: boolean;
}

/** Seyrek kullanılan araç. Kapalı başlar, düğmesine basılınca araç satırının altında açılır. */
export interface ListeAcilani {
  kod: string;
  /** Düğmenin adı. Örnek: "Dosya aktarın". */
  etiket: string;
  /** Verilirse düğme dar satırda simgeye iner. Adı ipucunda ve ekran okuyucuda kalır. */
  simge?: ReactNode;
  icerik: ReactNode;
}

export interface ListeDuzeniOzellikleri {
  baslik: string;
  soru: string;
  /** Listenin kısa özeti. Başlıkla aynı satırda durur. İlk cümle öne çıkar. */
  ozet?: { baslik: string; cumleler: readonly ReactNode[]; ai?: AiBaglami } | null;
  /** Sayfanın tek ana düğmesi. Geniş ekranda başlığın sağında, telefonda araç satırındadır. */
  anaEylem?: ListeAnaEylemi | null;
  /** Kullanıcı yazamıyorsa nedenini söyleyen cümle. */
  bilgi?: ReactNode;
  suzgec?: ListeSuzgeci | null;
  /** Arama kutusunun kendisi. Sayfa kutuya odak vermek isterse kullanır. */
  aramaKutusu?: Ref<InputRef>;
  /** Araç satırının başındaki seçim. Örnek: "Açık" ve "Tamamlanan" görevler. */
  onSecim?: ReactNode;
  gorunum?: ListeGorunumSecimi | null;
  /**
   * Pencere açan araçlar, önem sırasıyla. Geniş ekranda hepsi araç satırındadır.
   * Telefonda ilk araç ve `satirda` olanlar satırda, ötekiler ayar bölümünde durur.
   */
  isler?: readonly ListeIsi[];
  /** Araç satırının altındaki çubuk. Hangi filtrenin etkin olduğunu söyler. */
  etkinFiltre?: ReactNode;
  /** Seyrek kullanılan araçlar. Örneğin dosya işleri ve cümleyle süzme. */
  acilanlar?: readonly ListeAcilani[];
  /** Ek bağlantı. Örneğin mükerrer kayıtlar. */
  baglanti?: ReactNode;
  /** Listenin üstündeki sonuç cümlesi. */
  sonuc?: ReactNode;
  /** Sayfanın sonundaki açıklama. */
  altBilgi?: ReactNode;
  children: ReactNode;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

/** Yer daralınca adı ilk kısalan düğme. Geniş satırda yalnız adı, dar satırda yalnız simgesi görünür. */
const ilkDaralan = (ad: string) => ({ className: stiller.ilkDaralan, title: ad });
const darAd = (simge: ReactNode, ad: string) => (
  <>
    <span className={stiller.darSimge}>{simge}</span>
    <span className={stiller.yazi}>{ad}</span>
  </>
);

function AramaAlani({
  suzgec,
  aramaYap,
  yazili,
  kutu,
}: {
  suzgec: ListeSuzgeci;
  /** Telefonda düğmenin adı yazıyla görünür. Fare olmadığı için ipucu açılmaz. */
  yazili: boolean;
  kutu?: Ref<InputRef>;
  aramaYap: (ara: string) => void;
}) {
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
    aramaYap(metin);
  }
  return (
    <form className={stiller.arama} role="search" aria-label={suzgec.baslik} onSubmit={gonder}>
      {/* Kutunun adı ekran okuyucu içindir. Göz aynı sözü kutunun içinde okur. */}
      <label htmlFor={kimlik} className={stiller.gizli}>
        {suzgec.araEtiketi}
      </label>
      <Input
        ref={kutu}
        id={kimlik}
        type="search"
        enterKeyHint="search"
        className={stiller.kutu}
        value={metin}
        placeholder={suzgec.araEtiketi}
        autoComplete="off"
        onChange={(olay) => setMetin(olay.target.value)}
      />
      <button
        type="submit"
        className={stiller.bul}
        aria-label={yazili ? undefined : t('katalog:listeDuzeni.bul')}
        title={yazili ? undefined : t('katalog:listeDuzeni.bul')}
        data-yazili={yazili ? '' : undefined}
      >
        {yazili ? t('katalog:listeDuzeni.bul') : <MagnifyingGlassIcon aria-hidden size="1.25em" />}
      </button>
    </form>
  );
}

/**
 * Liste sayfalarının ana düzeni: başlık, araçlar ve kayıtlar.
 *
 * Kullanıcı bu sayfaya bir kayıt bulmak için gelir. Bu yüzden üst alan iki satırdır.
 * 1. Başlık satırı: ekranın adı, kısa özet ve ana düğme.
 * 2. Araç satırı: arama, süzgeçler, görünüm ve seyrek araçlar.
 * Telefonda ekran adını kabuk yazar. Araç satırında arama, ayar düğmesi ve ana düğme durur.
 * Telefondaki düğmeler ne yaptığını yazıyla söyler. Arama bu yüzden dar ekranda kendi satırındadır.
 * Süzgeç, görünüm ve seyrek araçlar ayar düğmesinin altında açılır.
 */
export function ListeDuzeni({
  baslik,
  soru,
  ozet,
  anaEylem,
  bilgi,
  suzgec,
  aramaKutusu,
  onSecim,
  gorunum,
  isler = [],
  etkinFiltre,
  acilanlar = [],
  baglanti,
  sonuc,
  altBilgi,
  children,
  ai,
}: ListeDuzeniOzellikleri) {
  const { t } = useTranslation();
  const masaustu = useYerlesim() === 'masaustu';
  /** Açık bölümün kodu. Telefonda tek bölüm vardır: `ayar`. */
  const [acikKod, setAcikKod] = useState<string | null>(null);
  const [sonAcilan, setSonAcilan] = useState<string | null>(null);
  const bolumKimligi = useId();
  const listeBasligi = useId();
  const secimler = suzgec?.secimler ?? [];
  // Araması olmayan listede yer boştur. Görünüm ya da ilk süzgeç telefonda da araç satırındadır.
  const aramaBolumde = Boolean(suzgec?.aramaYap && suzgec.aramaAyarda && !masaustu);
  const yerBos = (!suzgec?.aramaYap || aramaBolumde) && !onSecim;
  const gorunumSatirda = gorunum && (masaustu || yerBos);
  const satirSecimleri = masaustu ? secimler : yerBos && !gorunum ? secimler.slice(0, 1) : [];
  const bolumSecimleri = masaustu ? [] : secimler.slice(satirSecimleri.length);

  // Ekran büyürse ya da küçülürse açık bölümün düğmesi değişir. Karşılığı olmayan kod kapalı sayılır.
  const bolumAcik = masaustu ? acilanlar.some((a) => a.kod === acikKod) : acikKod !== null;

  function bolumuDegistir(kod: string) {
    setSonAcilan(kod);
    setAcikKod(bolumAcik && (!masaustu || acikKod === kod) ? null : kod);
  }

  const gorunumSecimi = (kisa: boolean) =>
    gorunum ? (
      <MarkaliSecim
        etiket={gorunum.etiket}
        kisaEtiket={kisa ? t('katalog:listeDuzeni.gorunum') : undefined}
        className={stiller.gorunumKutusu}
        value={gorunum.secili}
        onChange={gorunum.sec}
        options={gorunum.secenekler.map((s) => ({ value: s.kod, label: s.ad }))}
      />
    ) : null;
  const secimKutusu = (secim: ListeSecimi, kisa: boolean) => (
    <MarkaliSecim
      key={secim.kod}
      etiket={secim.etiket}
      kisaEtiket={kisa ? secim.kisaEtiket : undefined}
      value={secim.deger}
      onChange={secim.sec}
      options={[...secim.secenekler]}
    />
  );

  const onemliArac = isler.some((is) => is.satirda);
  const aramaAlani = suzgec?.aramaYap ? (
    <AramaAlani suzgec={suzgec} aramaYap={suzgec.aramaYap} yazili={!masaustu} kutu={aramaKutusu} />
  ) : null;

  const temizleEtiketi = suzgec?.temizleEtiketi ?? t('katalog:listeDuzeni.temizle');
  const temizle = suzgec?.secili ? (
    <IkincilDugme
      {...(masaustu && onemliArac ? ilkDaralan(temizleEtiketi) : {})}
      onClick={() => {
        // Süzgeç temizlenince bu düğme kaybolur.
        aracaOdaklan(masaustu);
        suzgec.temizle();
      }}
    >
      {masaustu && onemliArac
        ? darAd(<FunnelXIcon aria-hidden size="1.25em" />, temizleEtiketi)
        : temizleEtiketi}
    </IkincilDugme>
  ) : null;

  /** `simge` düğme telefondadır, adı simgenin altında yazar. `daralan` düğme, liste alanı darsa yalnız simgesini gösterir. Adını ekran okuyucu yine okur. */
  const isDugmesi = (is: ListeIsi, simge: boolean, daralan = false) => (
    <IkincilDugme
      key={is.kod}
      id={is.kimlik}
      className={[
        simge && stiller.simge,
        daralan && (is.satirda ? stiller.gecDaralan : stiller.daralan),
        // Çok süzgeçli satırda yer kalmaz. Düğme geniş ekranda da simgeye iner.
        daralan && !is.satirda && secimler.length > 2 && stiller.hepDar,
        is.sayi > 0 && stiller.sayili,
      ]
        .filter(Boolean)
        .join(' ')}
      icon={is.simge}
      title={simge || daralan ? is.etiket : undefined}
      aria-haspopup={is.basili === undefined ? 'dialog' : undefined}
      aria-pressed={is.basili}
      data-etkin={is.sayi > 0 ? '' : undefined}
      onClick={is.tikla}
    >
      {is.sayi > 0 ? (
        // Göz sözü ve sayıyı görür. Ekran okuyucu ikisini tek cümle olarak okur.
        <>
          <span className={stiller.yazi} aria-hidden="true">
            {is.etiket}
          </span>
          <span className={stiller.gizli}>{is.sayiEtiketi}</span>
        </>
      ) : (
        <span className={stiller.yazi}>{is.etiket}</span>
      )}
      {is.sayi > 0 ? (
        <span className={stiller.sayac} aria-hidden="true">
          {is.sayi}
        </span>
      ) : null}
    </IkincilDugme>
  );
  const satirda = (is: ListeIsi, sira: number) =>
    masaustu || sira === 0 || (is.satirda === true && !gorunumSatirda);
  const satirIsleri = isler.filter(satirda);
  const bolumIsleri = isler.filter((is, sira) => !satirda(is, sira));
  // Satırda ne kadar yer kaldığını CSS'e söyler. Düğmelerin adı buna göre kısalır.
  const satirinYeri =
    !masaustu || !onemliArac
      ? undefined
      : suzgec?.secili
        ? 'secili'
        : satirSecimleri.length > 0
          ? 'dolu'
          : 'bos';
  // Önemli araç bölüme indiyse sayısı "Ayarlayın" düğmesinde yazar. Etkin seçim gizli kalmaz.
  const gizliSayilar = bolumIsleri.filter((is) => is.satirda && is.sayi > 0);
  const gizliSayi = gizliSayilar.reduce((toplam, is) => toplam + is.sayi, 0);

  const Dugme = anaEylem?.ikincil ? IkincilDugme : AnaDugme;
  const aracVar = Boolean(
    suzgec ||
    onSecim ||
    gorunum ||
    isler.length > 0 ||
    acilanlar.length > 0 ||
    (baglanti && !masaustu),
  );
  // Telefonda ayar bölümünde bir şey yoksa düğme çizilmez.
  const ayarVar =
    !masaustu &&
    Boolean(
      acilanlar.length > 0 ||
      baglanti ||
      aramaBolumde ||
      bolumIsleri.length > 0 ||
      bolumSecimleri.length > 0 ||
      (gorunum && !gorunumSatirda),
    );
  // Telefonda ana düğme araç satırındadır ve kısa adını yazar. Araç satırı yoksa yazılı düğme çizilir.
  const kisaEylem = anaEylem && !masaustu && aracVar;
  const aracBicimi = kararVer(ARAC_KURALLARI, {
    telefonda: !masaustu,
    sayi:
      satirSecimleri.length +
      satirIsleri.length +
      [onSecim, gorunumSatirda, ayarVar, kisaEylem].filter(Boolean).length,
  });
  const etkin = !masaustu && !bolumAcik ? (suzgec?.etkinSecimler ?? []) : [];

  const ilkGorunum = gorunum?.secili === (gorunum?.varsayilan ?? gorunum?.secenekler[0]?.kod);
  const aciklama = gorunum?.secenekler.find((s) => s.kod === gorunum.secili)?.aciklama;
  // Bölüm kapanırken içeriği yerinde kalır. Kapanış hareketi bitince sökülür.
  const gosterilen = acilanlar.find((a) => a.kod === (acikKod ?? sonAcilan));

  return (
    <div className={stiller.sayfa} {...aiOznitelikleri('liste-duzeni', ai, tanim.ai.eylemler)}>
      <SayfaBasligi
        baslik={baslik}
        aciklama={soru}
        // Süzgeçler araç satırında yazar. Kapsam çubuğu aynı bilgiyi ikinci kez yazardı.
        kapsam={false}
        ozet={
          ozet && ozet.cumleler.length > 0 ? (
            <CevapBolumu baslik={ozet.baslik} ai={ozet.ai} yogun>
              {ozet.cumleler.map((cumle, sira) => (
                <p key={sira}>{cumle}</p>
              ))}
            </CevapBolumu>
          ) : undefined
        }
        eylem={
          (anaEylem && !kisaEylem) || (masaustu && baglanti) ? (
            // Geniş ekranda bağlantı ana düğmenin yanındadır. Araç satırı tek satır kalır.
            <>
              {masaustu ? baglanti : null}
              {anaEylem && !kisaEylem ? (
                <Dugme id={anaEylem.id} onClick={anaEylem.tikla}>
                  {anaEylem.etiket}
                </Dugme>
              ) : null}
            </>
          ) : undefined
        }
      />
      {bilgi}
      {aracVar ? (
        <div className={stiller.araclar} data-parca="liste-araclari" data-suzgec-secimleri>
          <div className={stiller.satir} data-bicim={aracBicimi} data-yer={satirinYeri}>
            {onSecim ? <div className={stiller.onSecim}>{onSecim}</div> : null}
            {aramaBolumde ? null : aramaAlani}
            {satirSecimleri.map((secim) => secimKutusu(secim, true))}
            {gorunumSatirda ? gorunumSecimi(true) : null}
            {satirIsleri.map((is, sira) => isDugmesi(is, !masaustu, masaustu && sira > 0))}
            {masaustu ? temizle : null}
            {masaustu && acilanlar.length > 0 ? (
              <div className={stiller.sagda}>
                {acilanlar.map((a) => (
                  <IkincilDugme
                    key={a.kod}
                    aria-expanded={acikKod === a.kod}
                    aria-controls={bolumKimligi}
                    {...(a.simge ? ilkDaralan(a.etiket) : {})}
                    onClick={() => bolumuDegistir(a.kod)}
                  >
                    {a.simge ? darAd(a.simge, a.etiket) : a.etiket}
                  </IkincilDugme>
                ))}
              </div>
            ) : null}
            {ayarVar ? (
              <IkincilDugme
                className={gizliSayi > 0 ? `${stiller.simge} ${stiller.sayili}` : stiller.simge}
                icon={<SlidersHorizontalIcon aria-hidden size="1.25em" />}
                aria-label={[
                  t('katalog:listeDuzeni.ayarla'),
                  ...gizliSayilar.map((is) => is.sayiEtiketi),
                ].join('. ')}
                title={t('katalog:listeDuzeni.ayarla')}
                aria-expanded={bolumAcik}
                aria-controls={bolumKimligi}
                onClick={() => bolumuDegistir('ayar')}
              >
                {kisaAd(t('katalog:listeDuzeni.ayarla'))}
                {gizliSayi > 0 ? (
                  <span className={stiller.sayac} aria-hidden="true">
                    {gizliSayi}
                  </span>
                ) : null}
              </IkincilDugme>
            ) : null}
            {kisaEylem ? (
              <Dugme
                id={anaEylem.id}
                className={stiller.simge}
                icon={<PlusIcon aria-hidden size="1.25em" />}
                aria-label={anaEylem.etiket}
                title={anaEylem.etiket}
                onClick={anaEylem.tikla}
              >
                {kisaAd(anaEylem.etiket)}
              </Dugme>
            ) : null}
          </div>
          {!masaustu && (etkin.length > 0 || temizle) ? (
            <div className={stiller.satir}>
              {etkin.length > 0 ? <p className={stiller.cumle}>{etkin.join(', ')}</p> : null}
              {temizle}
            </div>
          ) : null}
          {ayarVar || (masaustu && acilanlar.length > 0) ? (
            <div id={bolumKimligi} className={stiller.bolumKabi}>
              <Acilir acik={bolumAcik}>
                <div className={stiller.ayarlar}>
                  {masaustu ? (
                    gosterilen?.icerik
                  ) : (
                    <>
                      {aramaBolumde ? aramaAlani : null}
                      {bolumSecimleri.length > 0 || (gorunum && !gorunumSatirda) ? (
                        <div className={stiller.secimler}>
                          {gorunumSatirda ? null : gorunumSecimi(false)}
                          {bolumSecimleri.map((secim) => secimKutusu(secim, false))}
                        </div>
                      ) : null}
                      {bolumIsleri.length > 0 ? (
                        <div className={stiller.satir}>
                          {bolumIsleri.map((is) => isDugmesi(is, false))}
                        </div>
                      ) : null}
                      {baglanti}
                      {acilanlar.map((a) => (
                        <div key={a.kod}>{a.icerik}</div>
                      ))}
                    </>
                  )}
                </div>
              </Acilir>
            </div>
          ) : null}
        </div>
      ) : null}
      {etkinFiltre}
      <section
        className={stiller.govde}
        data-parca="liste-govdesi"
        aria-labelledby={gorunum ? listeBasligi : undefined}
      >
        {gorunum ? (
          <h2 id={listeBasligi} className={stiller.gizli}>
            {gorunum.etiket}
          </h2>
        ) : null}
        {/* İlk görünüm kendini anlatır. Öteki görünümde neyin gösterildiği burada yazar. */}
        {aciklama && !ilkGorunum ? <p className={stiller.cumle}>{aciklama}</p> : null}
        {sonuc}
        {children}
      </section>
      {altBilgi}
    </div>
  );
}
