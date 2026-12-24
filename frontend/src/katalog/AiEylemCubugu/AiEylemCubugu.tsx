import {
  BarChartOutlined,
  EditOutlined,
  FileSearchOutlined,
  LockOutlined,
  MessageOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { Tooltip } from 'antd';
import { forwardRef, type KeyboardEvent, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '../ai/oznitelikler';
import { UCLU_EYLEMLER, type AiBaglami, type AiEylemTuru, type AiYasakEylem } from '../ai/tipler';
import { tanim } from './tanim';
import stiller from './AiEylemCubugu.module.css';

/** Bu eylemler bir pencere açar: açıklama paneli, asistan ya da rapor. Ekran okuyucu bunu önceden duyar. */
const PENCERE_ACAN: ReadonlySet<AiEylemTuru> = new Set(['acikla', 'sor', 'rapor']);

/** Eylemlerin ekrandaki sırası. İzinli ve kapalı eylemler aynı sırada durur. Yer değişmez. */
const SIRA: readonly AiEylemTuru[] = ['acikla', 'sor', 'rapor', 'ozetle', 'taslak'];

const IKONLAR: Record<AiEylemTuru, ReactNode> = {
  acikla: <QuestionCircleOutlined aria-hidden />,
  sor: <MessageOutlined aria-hidden />,
  rapor: <BarChartOutlined aria-hidden />,
  taslak: <EditOutlined aria-hidden />,
  ozetle: <FileSearchOutlined aria-hidden />,
};

/** İpucu yüzen çubuğun (z-index 1100) üstünde durur. */
const IPUCU_KATI = 1101;

/** Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
function eylemSozu(t: TFunction, eylem: AiEylemTuru): string {
  switch (eylem) {
    case 'acikla':
      return t('katalog:aiEylemCubugu.acikla');
    case 'sor':
      return t('katalog:aiEylemCubugu.sor');
    case 'rapor':
      return t('katalog:aiEylemCubugu.rapor');
    case 'taslak':
      return t('katalog:aiEylemCubugu.taslak');
    case 'ozetle':
      return t('katalog:aiEylemCubugu.ozetle');
  }
}

/** Kayıt açıklamayı ya da soruyu sunmuyorsa ve sunucu neden vermediyse bu yalın cümle görünür. */
function sunulmayanNeden(t: TFunction, eylem: 'acikla' | 'sor'): string {
  return eylem === 'acikla'
    ? t('katalog:aiEylemCubugu.sunulmayan.acikla')
    : t('katalog:aiEylemCubugu.sunulmayan.sor');
}

interface Yuva {
  eylem: AiEylemTuru;
  /** Varsa eylem kapalıdır ve neden budur. */
  neden?: string;
}

/**
 * Çubuğun düğme yuvalarını kurar.
 * Üçlü çubukta her zaman üç yuva vardır: açıklama, soru ve rapor.
 * Açıklama ve soru yalnız kayıt sunuyorsa açıktır. Yoksa yuva kapalıdır ve yalın bir neden söyler.
 * Rapor, kayıt onu yasaklamadıkça açıktır. Raporun olup olmadığını sunucu söyler.
 * Raporu olmayan kayıtta panel sakin bir "rapor henüz yok" durumu gösterir.
 * Eski kayıtlarda "ozetle" yasağı rapor yasağına sayılır.
 */
function yuvalariKur(
  t: TFunction,
  eylemler: readonly AiEylemTuru[],
  yasakEylemler: readonly AiYasakEylem[],
  uclu: boolean,
): Yuva[] {
  const yasak = new Map(yasakEylemler.map((y) => [y.eylem, y.neden]));
  if (!uclu) {
    const yuvalar: Yuva[] = [
      ...eylemler.filter((e) => !yasak.has(e)).map((eylem) => ({ eylem })),
      ...yasakEylemler.map((y) => ({ eylem: y.eylem, neden: y.neden })),
    ];
    return yuvalar.sort((a, b) => SIRA.indexOf(a.eylem) - SIRA.indexOf(b.eylem));
  }
  const izinli = new Set(eylemler);
  const ozetYasagi = yasak.get('ozetle');
  const raporIzinli = izinli.has('rapor') || izinli.has('ozetle');
  if (ozetYasagi && !raporIzinli && !yasak.has('rapor')) yasak.set('rapor', ozetYasagi);
  return UCLU_EYLEMLER.map((eylem): Yuva => {
    const neden = yasak.get(eylem);
    if (neden) return { eylem, neden };
    if (eylem === 'rapor' || izinli.has(eylem)) return { eylem };
    return { eylem, neden: sunulmayanNeden(t, eylem) };
  });
}

export interface AiEylemCubuguOzellikleri {
  /** İzin verilen eylemler. */
  eylemler: readonly AiEylemTuru[];
  /**
   * İzin verilmeyen eylemler ve nedenleri. Bu eylemler kapalı düğme olarak görünür.
   * Telefonda neden görünür yazıdır. Masaüstünde neden ipucunda görünür.
   * Ekran okuyucu nedeni her biçimde okur.
   */
  yasakEylemler?: readonly AiYasakEylem[];
  /**
   * Doğruysa çubuk her zaman üç eylemi yan yana gösterir: "Açıklayın", "Asistana sorun",
   * "Rapor oluşturun". Kaydın sunmadığı eylem kapalı görünür ve nedenini söyler.
   * AI düğmesinin açtığı çubuk budur.
   */
  uclu?: boolean;
  /** Eylemlerin ilgili olduğu kaydın yalın adı. Ekran okuyucu her düğmede okur. */
  konu: string;
  /** Bir eylem seçilince çağrılır. */
  sec: (eylem: AiEylemTuru) => void;
  /** Escape basılınca çağrılır. */
  vazgec?: () => void;
  /**
   * "yuzen": masaüstünde AI düğmesinin yanında yüzen hap çubuk.
   * "sayfa": telefonda alttan açılan sayfada yan yana eşit düğmeler. Simge yazının üstündedir.
   * "liste": alttan açılan sayfada alt alta satırlar.
   * "satir": içerikle akan, sabit konumsuz düğme sırası. Örneğin tutarın altında.
   */
  bicim?: 'yuzen' | 'sayfa' | 'liste' | 'satir';
  /** Grubun erişilebilir adı. Verilmezse "Bu kayıt için yapay zekâ eylemleri" okunur. */
  etiket?: string;
  /**
   * Kökteki katalog kimliği. Bu ana parçadan kalıtan parça kendi kimliğini verir.
   * Örneğin AiEylemleri "ai-eylemleri" verir.
   */
  parca?: string;
  /** Parçanın AI bağlamı. Eylem çubuğu kendisi AI eylemi sunmaz. */
  ai?: AiBaglami;
  className?: string;
  style?: React.CSSProperties;
  /**
   * Yüzen çubuk açık mı? Verilirse çubuk ortak katman kalıbını kullanır (`tasarim/hareket.css`).
   * Çubuk görünür olur ve düğmeden kısa bir yol alır. Kapanırken silikleşerek düğmeye döner.
   * Hareket bir geçiştir. Kullanıcı vazgeçerse çubuk kaldığı yerden geri döner.
   */
  acik?: boolean;
  /** Kapanış geçişi bitince çağrılır. Çağıran çubuğu ağaçtan bu olayla kaldırır. */
  kapanisBitti?: () => void;
  /** Yüzen çubuk düğmenin altındaysa "alt", üstündeyse "ust". Açılış bu yönden gelir. */
  yon?: 'alt' | 'ust';
}

/**
 * Ana AI eylem çubuğu. Uygulamadaki bütün AI eylem düğmeleri bu parçadan kalıtır.
 * Her eylem gerçek bir `button` öğesidir. Tab, Enter ve Space çalışır. Escape vazgeçer.
 * Araç çubuğu biçimlerinde ok tuşları, Home ve End odağı düğmeler arasında taşır.
 * Parça hiçbir işlemi kendisi yapmaz. Seçimi çağırana bildirir.
 */
export const AiEylemCubugu = forwardRef<HTMLDivElement, AiEylemCubuguOzellikleri>(
  function AiEylemCubugu(
    {
      eylemler,
      yasakEylemler = [],
      uclu = false,
      konu,
      sec,
      vazgec,
      bicim = 'yuzen',
      etiket,
      parca = 'ai-eylem-cubugu',
      ai,
      className,
      style,
      acik,
      kapanisBitti,
      yon,
    },
    ref,
  ) {
    const { t } = useTranslation();
    const yuvalar = yuvalariKur(t, eylemler, yasakEylemler, uclu);
    const kapalilar = yuvalar.filter((y) => y.neden);
    const aracCubugu = bicim !== 'satir';

    const tusaBasildi = (olay: KeyboardEvent<HTMLDivElement>) => {
      if (olay.key === 'Escape' && vazgec) {
        olay.preventDefault();
        vazgec();
        return;
      }
      if (!aracCubugu) return;
      const dugmeler = Array.from(olay.currentTarget.querySelectorAll('button'));
      const simdiki = dugmeler.findIndex((d) => d === document.activeElement);
      if (simdiki < 0) return;
      const son = dugmeler.length - 1;
      let yeni = -1;
      if (olay.key === 'ArrowRight' || olay.key === 'ArrowDown')
        yeni = simdiki === son ? 0 : simdiki + 1;
      else if (olay.key === 'ArrowLeft' || olay.key === 'ArrowUp')
        yeni = simdiki === 0 ? son : simdiki - 1;
      else if (olay.key === 'Home') yeni = 0;
      else if (olay.key === 'End') yeni = son;
      if (yeni < 0) return;
      olay.preventDefault();
      dugmeler[yeni]?.focus();
    };

    return (
      <div
        ref={ref}
        role={aracCubugu ? 'toolbar' : 'group'}
        aria-label={etiket ?? t('katalog:aiEylemCubugu.baslik')}
        className={className ? `${stiller.kok} ${className}` : stiller.kok}
        data-bicim={bicim}
        data-gecis={acik === undefined ? undefined : 'katman'}
        data-acik={acik || undefined}
        data-yon={yon}
        onTransitionEnd={(olay) => {
          // Yalnız çubuğun kendi saydamlık geçişi sayılır. Düğmelerin renk geçişi sayılmaz.
          if (olay.target !== olay.currentTarget || olay.propertyName !== 'opacity') return;
          if (acik === false) kapanisBitti?.();
        }}
        {...aiOznitelikleri(parca, ai, tanim.ai.eylemler)}
        style={style}
        onKeyDown={tusaBasildi}
      >
        {yuvalar.map((yuva) =>
          yuva.neden ? (
            <KapaliDugme
              key={yuva.eylem}
              eylem={yuva.eylem}
              neden={yuva.neden}
              konu={konu}
              bicim={bicim}
              sozu={eylemSozu(t, yuva.eylem)}
            />
          ) : (
            <button
              key={yuva.eylem}
              type="button"
              className={stiller.dugme}
              data-eylem={yuva.eylem}
              aria-haspopup={PENCERE_ACAN.has(yuva.eylem) ? 'dialog' : undefined}
              onClick={() => sec(yuva.eylem)}
            >
              {IKONLAR[yuva.eylem]}
              <span className={stiller.soz}>{eylemSozu(t, yuva.eylem)}</span>
              <span className={stiller.gizli}> ({konu})</span>
            </button>
          ),
        )}
        {bicim === 'sayfa' && kapalilar.length > 0 ? (
          // Nedenler düğmelerin adında da vardır. Bu liste yalnız gören kullanıcı içindir.
          <ul className={stiller.nedenler} aria-hidden="true">
            {kapalilar.map((y) => (
              <li key={y.eylem} className={stiller.nedenSatiri}>
                <LockOutlined aria-hidden />
                <span>
                  {t('katalog:aiEylemCubugu.kapaliNeden', {
                    eylem: eylemSozu(t, y.eylem),
                    neden: y.neden,
                  })}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  },
);

interface KapaliDugmeOzellikleri {
  eylem: AiEylemTuru;
  neden: string;
  konu: string;
  bicim: 'yuzen' | 'sayfa' | 'liste' | 'satir';
  sozu: string;
}

/**
 * İzin verilmeyen eylemin kapalı düğmesi.
 * Düğme odak alır ama bir şey yapmaz. Böylece klavye kullanıcısı da nedeni duyar.
 * Liste biçiminde neden düğmenin altında yazıdır. Sayfa biçiminde neden düğmelerin altındadır.
 * Yüzen ve satır biçiminde neden ipucunda görünür.
 */
function KapaliDugme({ eylem, neden, konu, bicim, sozu }: KapaliDugmeOzellikleri) {
  const dugme = (
    <button
      type="button"
      className={stiller.dugme}
      data-eylem={eylem}
      data-yasak="evet"
      aria-disabled="true"
      onClick={(olay) => olay.preventDefault()}
    >
      <LockOutlined aria-hidden />
      <span className={stiller.yasakMetni}>
        <span className={stiller.soz}>{sozu}</span>
        <span className={stiller.gizli}> ({konu})</span>
        {/* Neden düğmenin adına girer. Böylece ekran okuyucu nedeni her biçimde okur. */}
        <span className={bicim === 'liste' ? stiller.neden : stiller.gizli}>
          {bicim === 'liste' ? neden : ` ${neden}`}
        </span>
      </span>
    </button>
  );
  if (bicim === 'liste' || bicim === 'sayfa') return dugme;
  return (
    <Tooltip title={neden} zIndex={IPUCU_KATI}>
      {dugme}
    </Tooltip>
  );
}
