import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { TaslakCekmecesi } from '@/katalog/TaslakInceleme';
import { baglantiAyir } from '../useKararlar';
import type { KararTaslagiGorunumu } from '../useKararTaslagi';

/** Karar için "Taslak hazırlayın" çekmecesi. Telefonda alttan, masaüstünde sağdan açılır. */
export function KararTaslakCekmecesi({
  model,
  yerlesim,
  kapandi,
}: {
  model: KararTaslagiGorunumu;
  yerlesim: 'telefon' | 'masaustu';
  kapandi?: () => void;
}) {
  const { t } = useTranslation();
  const { akis } = model;
  return (
    <TaslakCekmecesi
      acik={model.acik}
      yerlesim={yerlesim}
      hedefAdi={model.karar?.baslik ?? ''}
      asama={akis.asama}
      istekAciklamasi={t('yonetim-kararlar:taslak.istekAciklamasi')}
      ornekIstekler={[
        t('yonetim-kararlar:taslak.ornekOnay'),
        t('yonetim-kararlar:taslak.ornekRet'),
      ]}
      hazirlaniyor={akis.hazirlaniyor}
      hazirlamaHatasi={akis.hazirlamaHatasi}
      taslak={akis.taslak}
      onaySuruyor={akis.onaySuruyor}
      retSuruyor={akis.retSuruyor}
      uyari={akis.uyari}
      sonuc={akis.sonuc}
      ornek={ORNEK_VERI_ETKIN}
      kaynakBaglantisi={(k) => {
        const b = baglantiAyir(k.adres);
        return (
          <Link to={b.to} search={b.search}>
            {k.baslik}
          </Link>
        );
      }}
      hazirla={(istek) => void akis.hazirla(istek)}
      onayla={() => void akis.onayla()}
      reddet={() => void akis.reddet()}
      yenidenBasla={akis.yenidenBasla}
      kapat={model.kapat}
      kapandi={kapandi}
    />
  );
}
