import { useNavigate, useSearch } from '@tanstack/react-router';
import type { SenderRef } from './parcalar/senderRef';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { CalismaSeridi } from './CalismaSeridi';
import { useKisayol } from '@/uygulama/hooks/useKisayol';
import stiller from './parcalar/parcalar.module.css';

/** Panel ağırdır. Başlık hemen görünür. Panel ayrı parça olarak iner. */
const TembelPanel = lazy(() =>
  import('./AsistanPaneli').then((modul) => ({ default: modul.AsistanPaneli })),
);

/** Asistan sayfası: niyet yüzeyi, konuşma ve süren işler. Ctrl+K soru kutusuna gider. */
export default function AsistanSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const girdi = useRef<SenderRef>(null);
  const odakla = useCallback(() => girdi.current?.focus(), []);
  useKisayol(odakla);
  // Başlık önce çizilir. Ağır panel ilk çizimden hemen sonra inmeye başlar.
  const [panelHazir, panelHazirAyarla] = useState(false);
  useEffect(() => {
    const zamanlayici = window.setTimeout(() => panelHazirAyarla(true), 0);
    return () => window.clearTimeout(zamanlayici);
  }, []);
  /*
   * Süren işler öneriler çizilince görünür. Öneriler sonradan gelirse şerit aşağı kayar
   * ve kullanıcı yanlış yere basar.
   */
  const [panelYerlesti, panelYerlestiAyarla] = useState(false);
  const yerlesti = useCallback(() => panelYerlestiAyarla(true), []);
  /*
   * Telefonda bir ekrandaki öneri bu sayfayı `?soru=` ile açar. Soru bir kez gönderilir.
   * Sonra adres temizlenir. Böylece yenileyince soru yeniden gitmez.
   */
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate();
  const gelenSoru = typeof arama.soru === 'string' ? arama.soru.trim().slice(0, 200) : '';
  const [bekleyenSoru] = useState(() =>
    gelenSoru ? { kimlik: Date.now(), metin: gelenSoru } : null,
  );
  useEffect(() => {
    if (!gelenSoru) return;
    void navigate({ to: '.', search: {}, replace: true });
  }, [gelenSoru, navigate]);
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`asistan:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`asistan:rotalar.${adresKimligi}.soru`)}
      />
      {panelHazir ? (
        <Suspense fallback={<YukleniyorDurumu />}>
          <TembelPanel girdiRef={girdi} bekleyenSoru={bekleyenSoru} yerlesti={yerlesti} />
        </Suspense>
      ) : (
        <YukleniyorDurumu />
      )}
      {panelYerlesti ? <CalismaSeridi /> : null}
    </div>
  );
}
