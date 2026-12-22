import { RobotOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TaslakCekmecesi } from '@/katalog/TaslakInceleme';
import { useKuralTaslagi } from '../../useKuralTaslagi';

export interface KuralTaslagiBolumuOzellikleri {
  tur: string;
  surum: number;
  /** Sürümün adı, örneğin "Sürüm 2". */
  surumAdi: string;
  /** Taslaktaki blok türleri. Örnek istekleri seçer. */
  blokTurleri: readonly string[];
  yerlesim: 'telefon' | 'masaustu';
  /** Bölümün sınıfı. Ekran kendi yüzeyini verir. */
  className?: string;
  baslikSinifi?: string;
  metinSinifi?: string;
}

/**
 * Kural sürümü ekranındaki "Taslak hazırlayın" bölümü ve çekmecesi.
 * Bölüm yalnız düzenlenebilir taslakta görünür. Ekran bunu denetler.
 */
export function KuralTaslagiBolumu({
  tur,
  surum,
  surumAdi,
  blokTurleri,
  yerlesim,
  className,
  baslikSinifi,
  metinSinifi,
}: KuralTaslagiBolumuOzellikleri) {
  const { t } = useTranslation();
  const model = useKuralTaslagi(tur, surum);
  const { akis } = model;
  const acanRef = useRef<HTMLElement | null>(null);
  // Yalnız taslakta olan blokların örnek isteği görünür.
  const ornekler: Array<[blok: string, metin: string]> = [
    ['maas-prim', t('yonetim-turler:taslak.ornek.prim')],
    ['takip-suresi', t('yonetim-turler:taslak.ornek.takip')],
    ['hak-kazanma', t('yonetim-turler:taslak.ornek.esik')],
    ['taban-oran', t('yonetim-turler:taslak.ornek.taban')],
  ];
  const ornekIstekler = ornekler.filter(([blok]) => blokTurleri.includes(blok)).map(([, m]) => m);

  return (
    <section className={className} aria-labelledby="kural-taslagi">
      <h2 id="kural-taslagi" className={baslikSinifi}>
        {t('yonetim-turler:taslak.baslik')}
      </h2>
      <p className={metinSinifi}>{t('yonetim-turler:taslak.aciklama')}</p>
      <IkincilDugme
        block
        icon={<RobotOutlined aria-hidden />}
        onClick={(olay) => {
          acanRef.current = olay.currentTarget;
          model.ac();
        }}
      >
        {t('yonetim-turler:taslak.hazirlayin')}
      </IkincilDugme>
      <TaslakCekmecesi
        acik={model.acik}
        yerlesim={yerlesim}
        hedefAdi={surumAdi}
        asama={akis.asama}
        istekZorunlu
        istekAciklamasi={t('yonetim-turler:taslak.istekAciklamasi')}
        ornekIstekler={ornekIstekler}
        hazirlaniyor={akis.hazirlaniyor}
        hazirlamaHatasi={akis.hazirlamaHatasi}
        taslak={akis.taslak}
        onaySuruyor={akis.onaySuruyor}
        retSuruyor={akis.retSuruyor}
        uyari={akis.uyari}
        sonuc={akis.sonuc}
        ornek={ORNEK_VERI_ETKIN}
        kaynakBaglantisi={(k) => <Link to={k.adres}>{k.baslik}</Link>}
        hazirla={(istek) => void akis.hazirla(istek)}
        onayla={() => void akis.onayla()}
        reddet={() => void akis.reddet()}
        yenidenBasla={akis.yenidenBasla}
        kapat={model.kapat}
        kapandi={() => {
          if (acanRef.current?.isConnected) acanRef.current.focus();
        }}
      />
    </section>
  );
}
