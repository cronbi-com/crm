import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useVergiProfilleri, type VergiSatiri } from './useVergiProfilleri';
import { vergiUyarilari } from './uyarilar';
import stiller from './YonetimVergi.module.css';

/** Vergi profilleri. Yalnız okunur ekran. Kimden hangi belgenin geleceğini gösterir. */
export default function YonetimVergiSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const gorunum = useVergiProfilleri();

  useEffect(() => {
    if (gorunum.durum === 'yetkiYok') {
      void navigate({ to: '/yetki-yok', replace: true });
    }
  }, [gorunum.durum, navigate]);

  const model: VeriModeli<VergiSatiri> = {
    sutunlar: [
      {
        anahtar: 'ad',
        baslik: t('yonetim-vergi:sutun.profil'),
        deger: (s) => s.ad,
        birincil: true,
      },
      {
        anahtar: 'yasalBicim',
        baslik: t('yonetim-vergi:sutun.yasalBicim'),
        deger: (s) => s.yasalBicim,
      },
      { anahtar: 'belge', baslik: t('yonetim-vergi:sutun.belge'), deger: (s) => s.belge },
      { anahtar: 'kdv', baslik: t('yonetim-vergi:sutun.kdv'), deger: (s) => s.kdv },
      { anahtar: 'stopaj', baslik: t('yonetim-vergi:sutun.stopaj'), deger: (s) => s.stopaj },
      {
        anahtar: 'ortakSayisi',
        baslik: t('yonetim-vergi:sutun.ortakSayisi'),
        deger: (s) => s.ortakSayisi,
      },
      {
        anahtar: 'aciklama',
        baslik: t('yonetim-vergi:sutun.aciklama'),
        deger: (s) => s.aciklama,
        tur: 'aciklama',
      },
    ],
    satirlar: gorunum.satirlar,
    satirAnahtari: (s) => s.kod,
  };

  return (
    <div className={stiller.kok}>
      <SayfaBasligi
        baslik={t(`yonetim-vergi:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-vergi:rotalar.${adresKimligi}.soru`)}
        ozet={
          gorunum.durum === 'hazir' ? (
            <CevapBolumu yogun>
              <p>{gorunum.profilSayisiCumlesi}</p>
            </CevapBolumu>
          ) : undefined
        }
      />
      <UyariKutusu>
        {vergiUyarilari(t, ORNEK_VERI_ETKIN).map((cumle) => (
          <p key={cumle}>{cumle}</p>
        ))}
      </UyariKutusu>
      {gorunum.durum === 'hazir' ? (
        <>
          <div className={stiller.metin}>
            <p>
              {t('yonetim-vergi:terimler.kdv')} {t('yonetim-vergi:terimler.stopaj')}
            </p>
          </div>
          <VeriGorunumu
            model={model}
            baslik={t('yonetim-vergi:liste.baslik')}
            satirAi={(s) => s.ai}
          />
        </>
      ) : null}
      {gorunum.durum === 'yukleniyor' || gorunum.durum === 'yetkiYok' ? (
        <YukleniyorDurumu metin={t('yonetim-vergi:liste.yukleniyor')} />
      ) : null}
      {gorunum.durum === 'hata' ? <HataDurumu tekrarDene={gorunum.tekrarDene} /> : null}
    </div>
  );
}
