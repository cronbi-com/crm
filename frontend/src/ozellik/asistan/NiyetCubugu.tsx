import { ArrowUpOutlined, ExperimentOutlined, RobotOutlined } from '@ant-design/icons';
import type { SenderRef } from './parcalar/senderRef';
import { Drawer } from 'antd';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { ASISTANA_SOR_OLAYI, type AsistanaSorAyrintisi } from '@/uygulama/hooks/asistanaSor';
import { AiKarakteri } from '@/katalog/AiKarakteri';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useKisayol } from '@/uygulama/hooks/useKisayol';
import stiller from './parcalar/parcalar.module.css';

/** Panel ağırdır. Ant Design X ve X Cards yalnız çekmece ilk açılınca iner. */
const TembelPanel = lazy(() =>
  import('./AsistanPaneli').then((modul) => ({ default: modul.AsistanPaneli })),
);

/**
 * Kabuktaki niyet yüzeyi yuvası. İki kabuk da aynı parçayı kullanır.
 * Masaüstünde düğme bir soru kutusuna benzer. Telefonda düğme kısadır: karakter ve "Asistan" yazısı.
 * Kısa düğme üst satırda ekran adının yanında durur. Böylece asistan her ekranda tek dokunuştur.
 * Düğme ya da Ctrl+K asistan çekmecesini açar.
 * Çekmecedeki gerçek soru kutusu Ant Design X Sender'dır. X paketi burada yüklenmez.
 * "Asistan" sayfasında bu yuva boş kalır. Sayfa yüzeyi kendisi gösterir.
 *
 * `yalnizCekmece` verilirse düğme ve Ctrl+K çizilmez. Çekmece yalnız "Asistana sorun" ile açılır.
 * Başka bir panelin içindeki modül bunu kullanır. Orada kabuğu ve kısayolları ev sahibi verir.
 */
export function NiyetCubugu({ yalnizCekmece = false }: { yalnizCekmece?: boolean }) {
  const { t } = useTranslation();
  const { kimlik } = useAktifAdres();
  const [acik, acikAyarla] = useState(false);
  const [yuklendi, yuklendiAyarla] = useState(false);
  const girdi = useRef<SenderRef>(null);
  const dugme = useRef<HTMLButtonElement>(null);
  const sayfadaGorunur = kimlik !== 'asistan';
  const kisa = useYerlesim() === 'telefon';
  const ac = useCallback(() => {
    yuklendiAyarla(true);
    acikAyarla(true);
    // Çekmece zaten açıksa odak soru kutusuna döner.
    girdi.current?.focus();
  }, []);
  useKisayol(ac, sayfadaGorunur && !yalnizCekmece);

  /*
   * Ekranlardaki "Asistana sorun" düğmesi pencerede bir olay yayınlar.
   * Çubuk olayı alır, çekmeceyi açar ve soruyu bir kez gönderir.
   */
  const [bekleyenSoru, bekleyenSoruAyarla] = useState<{
    kimlik: number;
    metin: string;
    nesne?: AsistanaSorAyrintisi['nesne'];
  } | null>(null);
  useEffect(() => {
    if (!sayfadaGorunur) return undefined;
    const dinle = (olay: Event) => {
      const ayrinti = (olay as CustomEvent<AsistanaSorAyrintisi>).detail;
      if (!ayrinti?.soru) return;
      olay.preventDefault();
      // Kayıt soruyla birlikte asistanın bağlamına girer (sözleşme C2). Tutar gitmez.
      bekleyenSoruAyarla({
        kimlik: Date.now(),
        metin: ayrinti.soru,
        ...(ayrinti.nesne?.tur ? { nesne: ayrinti.nesne } : {}),
      });
      ac();
    };
    window.addEventListener(ASISTANA_SOR_OLAYI, dinle);
    return () => window.removeEventListener(ASISTANA_SOR_OLAYI, dinle);
  }, [ac, sayfadaGorunur]);
  if (!sayfadaGorunur) return null;

  const cekmece = (
    <Drawer
      open={acik}
      onClose={() => acikAyarla(false)}
      placement="right"
      size={560}
      title={
        <span className={stiller.cekmeceBasligi}>
          <RobotOutlined aria-hidden />
          <span>{t('asistan:niyet.cekmeceBasligi')}</span>
        </span>
      }
      destroyOnHidden={false}
      // Çekmeceyi çubuk açmadıysa odak, çekmeceyi açan öğeye döner.
      focusable={{ focusTriggerAfterClose: true }}
      afterOpenChange={(gorunur) => {
        if (gorunur) girdi.current?.focus();
        else dugme.current?.focus();
      }}
      rootClassName={stiller.cekmece}
    >
      {yuklendi ? (
        <Suspense fallback={<YukleniyorDurumu />}>
          <TembelPanel
            girdiRef={girdi}
            otomatikOdak
            aramaSecildi={() => acikAyarla(false)}
            bekleyenSoru={bekleyenSoru}
          />
        </Suspense>
      ) : null}
    </Drawer>
  );
  if (yalnizCekmece) return cekmece;

  return (
    <div className={stiller.cubuk} data-bicim={kisa ? 'kisa' : 'tam'}>
      {/* Kısa düğmenin adı görünen yazısıdır: "Asistan". Ad ile yazı aynıdır (WCAG 2.5.3). */}
      <button
        ref={dugme}
        type="button"
        className={stiller.cubukDugmesi}
        aria-haspopup="dialog"
        aria-expanded={acik}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={ac}
      >
        <AiKarakteri boyut={kisa ? 'kucuk' : 'orta'} bakis="sag" />
        {kisa ? (
          <span className={stiller.cubukMetni}>{t('asistan:niyet.kisaDugme')}</span>
        ) : (
          <>
            <span className={stiller.cubukMetni}>{t('asistan:niyet.acDugmesi')}</span>
            <span className={stiller.kisayollar}>
              <kbd className={stiller.kisayol}>Ctrl K</kbd>
              <kbd className={stiller.kisayol}>⌘ K</kbd>
            </span>
            <span className={stiller.cubukGonder} aria-hidden>
              <ArrowUpOutlined />
            </span>
          </>
        )}
      </button>
      {ORNEK_VERI_ETKIN ? (
        <span className={stiller.cubukEtiketi}>
          <ExperimentOutlined aria-hidden />
          <span>{t('asistan:etiket.ornek')}</span>
        </span>
      ) : null}
      {cekmece}
    </div>
  );
}
