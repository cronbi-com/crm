import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { Acilir, ekranAi } from './parcalar';
import type { YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

type Satir = YapayZekaModeli['kullanim']['satirlar'][number];

/**
 * Son günlerin kullanım özeti. Yalnız sayılar vardır: soruların ve cevapların metni yoktur.
 * Toplamları ve özet cümlesini sunucu verir. Telefonda satır listesi, masaüstünde tablo çizilir.
 * Tablo kendi alanında yana kayar. Sayfa yana taşmaz.
 */
export function Kullanim({ model }: { model: YapayZekaModeli }) {
  const { t } = useTranslation();
  const { kullanim } = model;
  // Satırlar geniş ekranda açık, telefonda kapalı başlar. Özet cümleleri her zaman görünür.
  const genis = useYerlesim() === 'masaustu';
  const [secim, setSecim] = useState<boolean | null>(null);
  const satirlarAcik = secim ?? genis;
  const gunler = [
    { value: '1', label: t('yapay-zeka:kullanim.gun.bir') },
    { value: '7', label: t('yapay-zeka:kullanim.gun.yedi') },
    { value: '30', label: t('yapay-zeka:kullanim.gun.otuz') },
    { value: '90', label: t('yapay-zeka:kullanim.gun.doksan') },
  ];
  const veri: VeriModeli<Satir> = {
    satirAnahtari: (satir) => satir.anahtar,
    satirlar: kullanim.satirlar,
    sutunlar: [
      {
        anahtar: 'saglayici',
        baslik: t('yapay-zeka:kullanim.sutun.saglayici'),
        deger: (s) => s.saglayici,
        birincil: true,
      },
      { anahtar: 'model', baslik: t('yapay-zeka:kullanim.sutun.model'), deger: (s) => s.model },
      {
        anahtar: 'sonuc',
        baslik: t('yapay-zeka:kullanim.sutun.sonuc'),
        deger: (s) => s.sonuc,
        tur: 'aciklama',
      },
      {
        anahtar: 'istek',
        baslik: t('yapay-zeka:kullanim.sutun.istek'),
        deger: (s) => s.istek,
        enAzGenislik: 6,
      },
      {
        anahtar: 'girdi',
        baslik: t('yapay-zeka:kullanim.sutun.girdi'),
        deger: (s) => s.girdi,
        enAzGenislik: 9,
      },
      {
        anahtar: 'cikti',
        baslik: t('yapay-zeka:kullanim.sutun.cikti'),
        deger: (s) => s.cikti,
        enAzGenislik: 9,
      },
      {
        anahtar: 'ozellik',
        baslik: t('yapay-zeka:kullanim.sutun.ozellik'),
        deger: (s) => s.ozellik,
      },
      { anahtar: 'proje', baslik: t('yapay-zeka:kullanim.sutun.proje'), deger: (s) => s.proje },
      {
        anahtar: 'kullanici',
        baslik: t('yapay-zeka:kullanim.sutun.kullanici'),
        deger: (s) => s.kullanici,
        enAzGenislik: 14,
      },
    ],
  };

  return (
    <Bolum baslik={t('yapay-zeka:kullanim.baslik')}>
      <div className={ortak.cumleler}>
        <p className={ortak.cumle}>{t('yapay-zeka:kullanim.aciklama')}</p>
        <p className={ortak.cumle}>{t('yapay-zeka:kullanim.belirtec')}</p>
      </div>
      <div className={stiller.gunSecimi}>
        <MarkaliSecim
          etiket={t('yapay-zeka:kullanim.gunSecimi')}
          value={String(kullanim.gunSayisi)}
          onChange={(deger) => kullanim.gunSayisiDegistir(Number(deger))}
          options={gunler}
        />
      </div>
      {kullanim.durum === 'hata' ? (
        <HataDurumu
          baslik={t('yapay-zeka:kullanim.okunamadi')}
          tekrarDene={kullanim.tekrarDene}
          yuzey="yok"
        />
      ) : kullanim.durum !== 'hazir' ? (
        <YukleniyorDurumu metin={t('yapay-zeka:durum.parcaYukleniyor')} />
      ) : kullanim.bos ? (
        // Boş özet dürüstçe söylenir. Cümleyi sunucu yazar.
        <BosDurum baslik={kullanim.cumle} />
      ) : (
        <>
          <div className={ortak.cumleler} data-kullanim-ozeti="">
            <p className={ortak.cumle}>{kullanim.cumle}</p>
            {kullanim.toplamCumleleri.map((cumle) => (
              <p key={cumle} className={ortak.cumle}>
                {cumle}
              </p>
            ))}
          </div>
          <Acilir
            kimlik="yz-kullanim-satirlari"
            acik={satirlarAcik}
            degistir={setSecim}
            gosterEtiketi={t('yapay-zeka:kullanim.satirlariGoster')}
            gizleEtiketi={t('yapay-zeka:kullanim.satirlariGizle')}
          >
            <VeriGorunumu
              model={veri}
              baslik={t('yapay-zeka:kullanim.tablo')}
              ai={ekranAi(
                'yapay-zeka-kullanimi',
                String(kullanim.gunSayisi),
                t('yapay-zeka:kullanim.baslik'),
                model.ornekVeri,
              )}
              aiDugmesi={false}
            />
          </Acilir>
        </>
      )}
    </Bolum>
  );
}
