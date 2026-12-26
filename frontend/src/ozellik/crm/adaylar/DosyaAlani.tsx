import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import ortak from '../ortak/crm.module.css';
import stiller from './DosyaAlani.module.css';

/**
 * Dosya seçme alanı. Fareyle çalışan kullanıcı dosyayı alana bırakır. Klavye, dokunma ve ekran
 * okuyucu düğmeyi kullanır. İki yol aynı işi yapar.
 */
export function DosyaAlani({
  onDosya,
  bekliyor,
}: {
  onDosya: (dosya: File | null) => void;
  bekliyor: boolean;
}) {
  const { t } = useTranslation();
  const girdi = useRef<HTMLInputElement>(null);
  const [ustunde, setUstunde] = useState(false);

  // Dosya alanın dışına bırakılırsa tarayıcı dosyayı açar ve sayfa kapanır. Bunu önler.
  useEffect(() => {
    const onle = (olay: DragEvent) => olay.preventDefault();
    window.addEventListener('dragover', onle);
    window.addEventListener('drop', onle);
    return () => {
      window.removeEventListener('dragover', onle);
      window.removeEventListener('drop', onle);
    };
  }, []);

  return (
    <div
      className={stiller.alan}
      data-ustunde={ustunde ? 'evet' : undefined}
      onDragOver={(olay) => {
        olay.preventDefault();
        setUstunde(true);
      }}
      onDragLeave={(olay) => {
        // İçteki parçaya geçmek alandan çıkmak değildir.
        if (!olay.currentTarget.contains(olay.relatedTarget as Node | null)) setUstunde(false);
      }}
      onDrop={(olay) => {
        olay.preventDefault();
        setUstunde(false);
        if (!bekliyor) onDosya(olay.dataTransfer.files[0] ?? null);
      }}
    >
      <p className={stiller.cumle}>{t('crm:aktarim.birak')}</p>
      {/* Dosya girdisi ekranda görünmez. Düğme girdiyi açar. Ekran okuyucu girdinin etiketini okur. */}
      <input
        ref={girdi}
        type="file"
        accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label={t('crm:aktarim.dosyaEtiketi')}
        tabIndex={-1}
        className={ortak.gorselGizli}
        onChange={(olay) => {
          onDosya(olay.target.files?.[0] ?? null);
          olay.target.value = '';
        }}
      />
      <IkincilDugme loading={bekliyor} onClick={() => girdi.current?.click()}>
        {t('crm:aktarim.dosyaSec')}
      </IkincilDugme>
    </div>
  );
}
