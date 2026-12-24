import { CloseOutlined, ExperimentOutlined } from '@ant-design/icons';
import { Sender, Suggestion } from '@ant-design/x';
import { Input, Skeleton, Tag } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Acilir, Gecis } from '@/katalog/Gecis';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import {
  adrestekiParcalar,
  mevcutSuzgec,
  sonucuDenetle,
  uyanOneriler,
  type AkilliSuzgecParcasi,
  type AkilliSuzgecSonucu,
  type AramaDogrulayici,
} from './denetim';
import stiller from './AkilliSuzgec.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export interface AkilliSuzgecOzellikleri {
  /** Görünür etiket. Verilmezse "Cümleyle süzün" yazar. */
  etiket?: string;
  /** Kutudaki örnek cümle. Ekrana göre verilir. */
  yerTutucu?: string;
  /** Ekranın adres süzgecindeki anahtarlar. Örneğin `['tur', 'durum', 'ara']`. */
  izinliAnahtarlar: readonly string[];
  /** Ekranın adres doğrulayıcısı. Yanlış değeri atar. */
  dogrula?: AramaDogrulayici;
  /** Adresin şu anki arama değerleri. */
  mevcut: Record<string, unknown>;
  /** Sunucunun örnek cümleleri. */
  oneriler: readonly string[];
  /** Cümleyi sunucuya gönderir. */
  cozumle: (cumle: string, sinyal: AbortSignal) => Promise<AkilliSuzgecSonucu>;
  /**
   * Yeni süzgeci adrese yazar. Verilen değerler ekranın bütün süzgecidir.
   * Ekran normal geçmiş adımıyla gezinir. Böylece geri düğmesi süzgeci geri alır.
   */
  uygula: (arama: Record<string, string>) => void;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

type Durum =
  | { tur: 'bos' }
  | { tur: 'bekliyor'; cumle: string }
  | { tur: 'hata'; mesaj: string | null }
  | {
      tur: 'sonuc';
      sonuc: AkilliSuzgecSonucu;
      parcalar: AkilliSuzgecParcasi[];
      atilanlar: string[];
    };

interface AlanBaglami {
  etiketKimligi: string;
  ipucuKimligi: string;
}

const AlanBaglami = createContext<AlanBaglami | null>(null);

/**
 * Sender'ın yazı alanı. Ekran okuyucu görünür etiketi ve ipucunu okur.
 * Bileşen sabittir. Aria değerleri bağlamdan gelir. Böylece yazarken odak kaybolmaz.
 */
const SuzgecAlani = forwardRef<TextAreaRef, ComponentProps<typeof Input.TextArea>>(
  function SuzgecAlani(ozellikler, ref) {
    const baglam = useContext(AlanBaglami);
    return (
      <Input.TextArea
        {...ozellikler}
        ref={ref}
        aria-labelledby={baglam?.etiketKimligi}
        aria-describedby={baglam?.ipucuKimligi}
        aria-autocomplete="list"
        enterKeyHint="search"
      />
    );
  },
);

/**
 * Öneri listesi alanın altında açılır. Ant Design X listeyi her zaman üstte açar.
 * Üstte açılan liste telefonda sayfa başlığını ve yapışkan üst çubuğu örter.
 * Bu yüzden "topLeft" ve "topRight" yerleşimleri alta açılacak biçimde yeniden tanımlanır.
 * Liste altta yer yoksa yukarı dönmez. Bunun yerine sayfa kayar ve alana yer açılır.
 */
const ALTTA_ACILIM = {
  topLeft: { points: ['tl', 'bl'], offset: [0, 4], overflow: { adjustX: true, adjustY: false } },
  topRight: { points: ['tr', 'br'], offset: [0, 4], overflow: { adjustX: true, adjustY: false } },
};

/** Öneri listesinin en büyük yüksekliği: altı satır ve iç boşluk. Değer CSS ile aynıdır. */
function listeYuksekligi(ogeSayisi: number, satir: number): number {
  return Math.min(ogeSayisi, 6) * satir + 16;
}

/** Verilen yükseklikteki yapışkan ya da sabit çubuğun kutusu. Çubuk yoksa `null` döner. */
function yapiskanCubuk(y: number): DOMRect | null {
  const x = Math.round(window.innerWidth / 2);
  for (const oge of document.elementsFromPoint(x, y)) {
    let gezen: Element | null = oge;
    while (gezen && gezen !== document.body) {
      const konum = getComputedStyle(gezen).position;
      if (konum === 'sticky' || konum === 'fixed') return gezen.getBoundingClientRect();
      gezen = gezen.parentElement;
    }
  }
  return null;
}

/**
 * Telefonda liste açılınca altta yer yoksa sayfa yukarı kayar.
 * Alan yapışkan üst çubuğun altında kalır. Odak alandan çıkmaz.
 */
function listeyeYerAc(alan: HTMLElement | null, ogeSayisi: number): void {
  if (!alan) return;
  const kutu = alan.getBoundingClientRect();
  const gorunur = window.visualViewport;
  const gorunurAlt = gorunur ? gorunur.offsetTop + gorunur.height : window.innerHeight;
  // Alttaki sekme çubuğu listeyi örtmesin diye çubuğun üst kenarı alt sınır sayılır.
  const altCubuk = yapiskanCubuk(gorunurAlt - 2);
  const altKenar = altCubuk ? Math.min(gorunurAlt, altCubuk.top) : gorunurAlt;
  const satir = parseFloat(getComputedStyle(alan).getPropertyValue('--sp-dokunma-alani')) || 44;
  const eksik = kutu.bottom + listeYuksekligi(ogeSayisi, satir) + 8 - altKenar;
  if (eksik <= 0) return;
  const pay = Math.max(0, kutu.top - (yapiskanCubuk(2)?.bottom ?? 0) - 8);
  const kayma = Math.min(eksik, pay);
  if (kayma > 0) window.scrollBy({ top: kayma, behavior: 'instant' });
}

function hataMesaji(hata: unknown): string | null {
  if (typeof hata === 'object' && hata !== null && 'mesaj' in hata) {
    const { mesaj } = hata as { mesaj: unknown };
    if (typeof mesaj === 'string' && mesaj) return mesaj;
  }
  return null;
}

function iptalMi(hata: unknown): boolean {
  return hata instanceof DOMException && hata.name === 'AbortError';
}

/**
 * Düz cümleyle süzgeç. Kullanıcı bir cümle yazar, sunucu cümleyi adres süzgecine çevirir.
 * Anlaşılan değerler kaldırılabilir etiket olur. Anlaşılmayan parçalar ayrıca yazılır.
 * Süzgeç normal gezinmeyle adrese yazılır. Geri düğmesi süzgeci geri alır.
 */
export function AkilliSuzgec({
  etiket,
  yerTutucu,
  izinliAnahtarlar,
  dogrula,
  mevcut,
  oneriler,
  cozumle,
  uygula,
  ai,
}: AkilliSuzgecOzellikleri) {
  const { t } = useTranslation();
  const kimlik = useId();
  const etiketKimligi = `${kimlik}-etiket`;
  const ipucuKimligi = `${kimlik}-ipucu`;
  const [metin, setMetin] = useState('');
  const [acik, setAcik] = useState(false);
  const [etkinDurumu, setEtkinDurumu] = useState<{ liste: unknown; sira: number }>({
    liste: null,
    sira: 0,
  });
  const [durum, setDurum] = useState<Durum>({ tur: 'bos' });
  const iptal = useRef<AbortController | null>(null);
  const alanKutusu = useRef<HTMLDivElement>(null);
  const telefon = useYerlesim() === 'telefon';

  useEffect(() => () => iptal.current?.abort(), []);

  const ogeler = useMemo(
    () => uyanOneriler(oneriler, metin).map((o) => ({ value: o, label: o })),
    [oneriler, metin],
  );
  // Ant Design X liste açılınca ya da öğeler değişince ilk öğeyi etkin yapar. Burada da öyledir.
  const etkin = etkinDurumu.liste === ogeler ? etkinDurumu.sira : 0;
  function listeyiAc() {
    setEtkinDurumu({ liste: ogeler, sira: 0 });
    setAcik(true);
    if (telefon) {
      const sayi = ogeler.length;
      requestAnimationFrame(() => listeyeYerAc(alanKutusu.current, sayi));
    }
  }

  const suzgec = mevcutSuzgec(mevcut, izinliAnahtarlar);

  async function gonder(deger: string) {
    const cumle = deger.trim();
    if (!cumle) return;
    setAcik(false);
    iptal.current?.abort();
    const denetleyici = new AbortController();
    iptal.current = denetleyici;
    setDurum({ tur: 'bekliyor', cumle });
    try {
      const sonuc = await cozumle(cumle, denetleyici.signal);
      if (denetleyici.signal.aborted) return;
      const denetlenen = sonucuDenetle(sonuc, izinliAnahtarlar, dogrula);
      setDurum({ tur: 'sonuc', sonuc, ...denetlenen });
      setMetin('');
      if (denetlenen.parcalar.length > 0) uygula(denetlenen.arama);
    } catch (hata) {
      if (iptalMi(hata) || denetleyici.signal.aborted) return;
      setDurum({ tur: 'hata', mesaj: hataMesaji(hata) });
    } finally {
      if (iptal.current === denetleyici) iptal.current = null;
    }
  }

  function durdur() {
    iptal.current?.abort();
    iptal.current = null;
    setDurum({ tur: 'bos' });
  }

  function sec(deger: string) {
    setMetin(deger);
    setAcik(false);
    void gonder(deger);
  }

  function parcayiKaldir(parca: AkilliSuzgecParcasi) {
    uygula(Object.fromEntries(Object.entries(suzgec).filter(([a]) => a !== parca.anahtar)));
  }

  function tusBasildi(
    olay: KeyboardEvent,
    oneriTusu: (olay: KeyboardEvent) => void,
  ): false | undefined {
    // Tab ile alandan çıkılınca liste kapanır. Fareyle dışarı tıklamayı liste kendisi kapatır.
    if (olay.key === 'Tab') setAcik(false);
    if (!acik && olay.key === 'ArrowDown' && ogeler.length > 0) {
      olay.preventDefault();
      listeyiAc();
      return false;
    }
    if (acik && olay.key === 'Enter' && !olay.shiftKey) {
      const oge = ogeler[etkin];
      olay.preventDefault();
      if (oge) sec(oge.value);
      return false;
    }
    if (acik && ogeler.length > 0 && (olay.key === 'ArrowDown' || olay.key === 'ArrowUp')) {
      const adim = olay.key === 'ArrowDown' ? 1 : -1;
      setEtkinDurumu({ liste: ogeler, sira: (etkin + adim + ogeler.length) % ogeler.length });
    }
    oneriTusu(olay);
    return undefined;
  }

  const bekliyor = durum.tur === 'bekliyor';
  const gorunenParcalar = durum.tur === 'sonuc' ? adrestekiParcalar(durum.parcalar, suzgec) : [];
  // Geri düğmesi ya da elle seçim süzgeci değiştirdiyse eski sonuç gizlenir.
  const sonucGeriAlindi =
    durum.tur === 'sonuc' && durum.parcalar.length > 0 && gorunenParcalar.length === 0;
  const sonucDegisti =
    durum.tur === 'sonuc' && !sonucGeriAlindi && gorunenParcalar.length < durum.parcalar.length;
  // Sonuç alanı boşsa kapalıdır. Alan akışta belirir ve kaybolur (Acilir).
  // Alan açıkken bekleme, hata ve sonuç yerinde değişir (Gecis).
  const sonucAcik = !sonucGeriAlindi && durum.tur !== 'bos';

  return (
    <section
      className={stiller.kok}
      aria-labelledby={etiketKimligi}
      {...aiOznitelikleri('akilli-suzgec', ai, tanim.ai.eylemler)}
    >
      <div className={stiller.ust}>
        <span id={etiketKimligi} className={stiller.etiket}>
          {etiket ?? t('katalog:akilliSuzgec.etiket')}
        </span>
        <p id={ipucuKimligi} className={stiller.ipucu}>
          {t('katalog:akilliSuzgec.ipucu')}
        </p>
      </div>
      <AlanBaglami.Provider value={{ etiketKimligi, ipucuKimligi }}>
        <div ref={alanKutusu} className={stiller.alanKutusu}>
          <Suggestion<string>
            items={ogeler}
            open={acik}
            onOpenChange={setAcik}
            onSelect={sec}
            block
            builtinPlacements={ALTTA_ACILIM}
            classNames={{ popup: stiller.acilir }}
          >
            {({ onKeyDown }) => (
              <Sender
                value={metin}
                onChange={(deger) => {
                  setMetin(deger);
                  // Yazarken liste kapanır. Böylece Enter yazılan cümleyi gönderir.
                  setAcik(false);
                }}
                onFocus={() => {
                  if (!metin && ogeler.length > 0 && !bekliyor) listeyiAc();
                }}
                onKeyDown={(olay) => tusBasildi(olay, onKeyDown)}
                onSubmit={(deger) => void gonder(deger)}
                onCancel={durdur}
                loading={bekliyor}
                submitType="enter"
                placeholder={yerTutucu ?? t('katalog:akilliSuzgec.yerTutucu')}
                // Kutu boşken tek satırdır. Örnek cümle sarmaz, sonu üç noktayla kısalır.
                // Kullanıcı uzun yazarsa kutu en çok üç satıra büyür.
                autoSize={{ minRows: 1, maxRows: metin ? 3 : 1 }}
                components={{ input: SuzgecAlani }}
                rootClassName={stiller.sender}
                classNames={{ content: stiller.icerik, input: stiller.girdi }}
                suffix={(_, { components: { SendButton, LoadingButton } }) =>
                  bekliyor ? (
                    <LoadingButton
                      className={stiller.dugme}
                      aria-label={t('katalog:akilliSuzgec.durdurun')}
                    />
                  ) : (
                    <SendButton
                      className={stiller.dugme}
                      aria-label={t('katalog:akilliSuzgec.gonderin')}
                    />
                  )
                }
              />
            )}
          </Suggestion>
        </div>
      </AlanBaglami.Provider>

      <div className={stiller.sonucAlani} role="status" aria-live="polite" aria-busy={bekliyor}>
        <Acilir acik={sonucAcik}>
          <Gecis anahtar={durum.tur}>
            {durum.tur === 'bekliyor' ? (
              <div className={stiller.bekleme}>
                <p className={stiller.cumle}>
                  {t('katalog:akilliSuzgec.bekliyor', { cumle: durum.cumle })}
                </p>
                <div className={stiller.iskelet} aria-hidden="true">
                  <Skeleton.Button active size="small" shape="round" />
                  <Skeleton.Button active size="small" shape="round" />
                </div>
              </div>
            ) : null}
            {durum.tur === 'hata' ? (
              <p className={stiller.cumle}>{durum.mesaj ?? t('katalog:akilliSuzgec.hata')}</p>
            ) : null}
            {durum.tur === 'sonuc' && !sonucGeriAlindi ? (
              <div className={stiller.sonuc}>
                {durum.sonuc.uretim === 'ornek-kural' ? (
                  <p className={stiller.ornek}>
                    <ExperimentOutlined aria-hidden />
                    <span>{t('katalog:akilliSuzgec.ornek')}</span>
                  </p>
                ) : null}
                <p className={stiller.cumle}>
                  {sonucDegisti ? t('katalog:akilliSuzgec.degisti') : durum.sonuc.aciklama}
                </p>
                {gorunenParcalar.length > 0 ? (
                  <ul
                    className={stiller.etiketler}
                    aria-label={t('katalog:akilliSuzgec.etiketlerBasligi')}
                  >
                    {gorunenParcalar.map((parca) => (
                      <li key={parca.anahtar}>
                        <Tag variant="filled" className={stiller.parca}>
                          <span>{parca.etiket}</span>
                          <button
                            type="button"
                            className={stiller.kaldir}
                            aria-label={t('katalog:akilliSuzgec.kaldirin', {
                              etiket: parca.etiket,
                            })}
                            onClick={() => parcayiKaldir(parca)}
                          >
                            <CloseOutlined aria-hidden />
                          </button>
                        </Tag>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {gorunenParcalar.length > 0 ? (
                  <p className={stiller.ikincil}>{t('katalog:akilliSuzgec.geriAlma')}</p>
                ) : null}
                {durum.sonuc.anlasilmayan.length > 0 ? (
                  <p className={stiller.ikincil}>
                    {t('katalog:akilliSuzgec.anlasilmayan', {
                      parcalar: durum.sonuc.anlasilmayan.join(', '),
                    })}
                  </p>
                ) : null}
                {durum.atilanlar.length > 0 ? (
                  <p className={stiller.ikincil}>
                    {t('katalog:akilliSuzgec.atilan', { parcalar: durum.atilanlar.join(', ') })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </Gecis>
        </Acilir>
      </div>
    </section>
  );
}
