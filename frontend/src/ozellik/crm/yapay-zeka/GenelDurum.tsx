import { PlusOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { AcKapa, ekranAi, IslemSatiri, OnayKutusu } from './parcalar';
import type { YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

export interface GenelDurumOzellikleri {
  model: YapayZekaModeli;
  /** Ekranın sorusu. Bölümün başlığıdır, cümle bu soruyu cevaplar. */
  soru: string;
  /** Ekranın tek ana düğmesi: anahtar ekleme çekmecesini açar. */
  anahtarEkle: () => void;
}

/**
 * Ekranın cevabı: yapay zekâ şu anda çalışıyor mu? Cümleyi sunucu yazar.
 * Ana şalter ve ekranın tek ana düğmesi de buradadır. Bölüm ilk görünümde durur.
 */
export function GenelDurum({ model, soru, anahtarEkle }: GenelDurumOzellikleri) {
  const { t } = useTranslation();
  const ai = ekranAi('yapay-zeka-ayari', 'site', t('yapay-zeka:konu'), model.ornekVeri);
  const salterIsi = model.bekleyen?.hedef === 'genel';
  return (
    <CevapBolumu baslik={soru} ai={ai} aiDugmesi={false}>
      <p className={stiller.genelCumle} data-genel-cumle="">
        {model.genel.cumle}
      </p>
      <div className={stiller.genelEylemler}>
        <AnaDugme icon={<PlusOutlined aria-hidden="true" />} onClick={anahtarEkle}>
          {t('yapay-zeka:genel.anahtarEkle')}
        </AnaDugme>
        <AcKapa
          kimlik="yz-ana-salter"
          etiket={t('yapay-zeka:genel.salter')}
          acik={model.genel.acik}
          bekliyor={salterIsi}
          devreDisi={model.bekleyen !== null}
          degistir={model.salteriDegistir}
        />
      </div>
      {/* Etiket durumu tek kelimeyle söyler. Örnek veri canlı veri gibi sunulmaz. */}
      <div className={stiller.genelEtiket}>
        <DurumEtiketi durum={model.genel.etiket.durum} metin={model.genel.etiket.metin} ai={ai} />
        {model.ornekVeri ? (
          <DurumEtiketi durum="taslak" metin={t('yapay-zeka:ornekVeriEtiketi')} />
        ) : null}
      </div>
      <p className={stiller.koyuYardim}>{t('yapay-zeka:genel.salterAciklama')}</p>
      {model.onay?.tur === 'salter-kapat' ? (
        <OnayKutusu
          baslik={t('yapay-zeka:genel.kapatOnayBaslik')}
          aciklama={t('yapay-zeka:genel.kapatOnayAciklama')}
          onaylaEtiketi={t('yapay-zeka:genel.kapatOnayla')}
          model={model}
        />
      ) : null}
      <IslemSatiri sonuc={model.sonuc} hedef="genel" />
    </CevapBolumu>
  );
}
