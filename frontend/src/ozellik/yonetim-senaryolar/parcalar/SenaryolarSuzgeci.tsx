import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useSuzgecBaglantisi } from '@/baglanti/api/suzgec';
import { AkilliSuzgec } from '@/katalog/AkilliSuzgec';
import { suzgeciOku, type SenaryolarSuzgeci } from '../useSenaryolarSayfasi';

const LISTE_ADRESI = '/yonetim/senaryolar';

/** Senaryo listesinin cümleyle süzülen adres anahtarları. */
const ANAHTARLAR = ['tur', 'durum'] as const;

/** Süzgeci adres sorgusundan okur ve adrese yazar. Her değişiklik geçmişe eklenir. */
export function useSenaryoSuzgeci(): [SenaryolarSuzgeci, (yeni: SenaryolarSuzgeci) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  function degistir(yeni: SenaryolarSuzgeci) {
    void gezin({ to: LISTE_ADRESI, search: yeni });
  }
  return [suzgeciOku(arama), degistir];
}

/**
 * Senaryolar için düz cümleyle süzgeç. Telefon ve masaüstü aynı parçayı kullanır.
 * Örnek: "Tamamlanan senaryolar" yazılınca `durum=tamamlandi` adrese yazılır.
 */
export function SenaryolarAkilliSuzgec({
  suzgec,
  uygula,
}: {
  suzgec: SenaryolarSuzgeci;
  uygula: (yeni: SenaryolarSuzgeci) => void;
}) {
  const { t } = useTranslation();
  const { oneriler, cozumle } = useSuzgecBaglantisi('yonetim-senaryolar');
  return (
    <AkilliSuzgec
      yerTutucu={t('yonetim-senaryolar:liste.akilliYerTutucu')}
      izinliAnahtarlar={ANAHTARLAR}
      dogrula={(arama) => ({ ...suzgeciOku(arama) })}
      mevcut={{ ...suzgec }}
      oneriler={oneriler}
      cozumle={cozumle}
      uygula={(arama) => uygula(suzgeciOku(arama))}
    />
  );
}
