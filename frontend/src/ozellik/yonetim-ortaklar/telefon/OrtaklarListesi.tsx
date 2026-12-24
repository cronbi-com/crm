import { RightOutlined } from '@ant-design/icons';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Tag } from 'antd';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useOrtaklarUstAlani } from '../parcalar/useOrtaklarUstAlani';
import type { OrtakListeSatiri } from '../sorgular';
import {
  suzgeciOku,
  useOrtaklarSayfasi,
  type OrtaklarSayfasiModeli,
  type OrtaklarSuzgeci,
} from '../useOrtaklarSayfasi';
import { BasHarf, OrtakDurumRozeti } from './parcalar';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { ortakAi, yalnizBaglam } from '../ai';
import stiller from './telefon.module.css';

const LISTE_ADRESI = '/yonetim/ortaklar';
const TUTAR = '{{tutar}}';

/** Süzgeç adres sorgusunda durur. Geri düğmesi aynı süzgeçle listeye döner. */
function useAdresSuzgeci(): [OrtaklarSuzgeci, (yeni: OrtaklarSuzgeci) => void] {
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  function degistir(yeni: OrtaklarSuzgeci) {
    void gezin({ to: LISTE_ADRESI, search: yeni });
  }
  return [suzgeciOku(arama), degistir];
}

/**
 * Ortak kartı. Ortağın adı bağlantıdır. Bağlantının görünmez alanı bütün kartı kaplar.
 * Böylece kartın her yerine dokunulur. AI düğmesi kartın sağ üstünde, okun üstünde durur.
 * Düğme bağlantının içinde değildir. Tutarlar kaydı yalnız bağlam olarak taşır.
 */
function OrtakKarti({ ortak }: { ortak: OrtakListeSatiri }) {
  const { t } = useTranslation();
  const ai = ortakAi(t, ortak.kod, ortak.ad);
  const icerik = yalnizBaglam(ai);
  return (
    <li
      className={stiller.kart}
      {...aiOznitelikleri('satir-listesi-satiri', ai, SATIR_AI_EYLEMLERI)}
    >
      <BasHarf ad={ortak.ad} />
      <div className={stiller.kartGovdesi}>
        <h2 className={stiller.kartAdi}>
          <Link to={`${LISTE_ADRESI}/${ortak.kod}`} className={stiller.kartBaglantisi}>
            {ortak.ad}
          </Link>
        </h2>
        <div className={stiller.etiketler}>
          <Tag variant="filled" className={stiller.turEtiketi}>
            {ortak.tur_adi}
          </Tag>
          <OrtakDurumRozeti durum={ortak.durum} />
        </div>
        <p className={stiller.cumle}>
          {ortak.bu_ay_hakedis > 0 ? (
            <TutarCumlesi
              deger={ortak.bu_ay_hakedis}
              kalip={t('yonetim-ortaklar:telefon.buAyKart', { tutar: TUTAR })}
              ai={icerik}
            />
          ) : (
            t('yonetim-ortaklar:telefon.buAyYok')
          )}
        </p>
        <p className={stiller.ikincilCumle}>
          <TutarCumlesi
            deger={ortak.toplam_hakedis}
            vurgu={false}
            kalip={t('yonetim-ortaklar:telefon.toplamKart', { tutar: TUTAR })}
            ai={icerik}
          />
        </p>
      </div>
      <div className={stiller.kartSag}>
        <AiDugmesi ai={ai} yer="baslik" className={stiller.aiDugmesi} />
        <RightOutlined aria-hidden="true" className={stiller.kartOku} />
      </div>
    </li>
  );
}

function Sonuclar({ model }: { model: OrtaklarSayfasiModeli }) {
  const { t } = useTranslation();
  if (model.durum === 'yukleniyor') return <YukleniyorDurumu />;
  if (model.durum === 'hata') {
    return <HataDurumu aciklama={model.hataMesaji} tekrarDene={model.tekrarDene} />;
  }
  if (model.sayi === 0) {
    return (
      <>
        <BosDurum
          baslik={t('yonetim-ortaklar:liste.bosBaslik')}
          aciklama={model.suzgecVar ? t('yonetim-ortaklar:liste.bosAciklama') : undefined}
          eylem={
            model.suzgecVar ? (
              <IkincilDugme onClick={model.suzgecleriTemizle}>
                {t('yonetim-ortaklar:liste.temizle')}
              </IkincilDugme>
            ) : undefined
          }
        />
      </>
    );
  }
  return (
    <section className={stiller.bolum} aria-label={t('yonetim-ortaklar:liste.tabloBasligi')}>
      <ul className={stiller.liste}>
        {model.satirlar.map((ortak) => (
          <OrtakKarti key={ortak.kod} ortak={ortak} />
        ))}
      </ul>
    </section>
  );
}

/** Telefonda ortaklar listesi. Karta dokununca ortağın sayfası açılır. */
export default function OrtaklarListesi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const [suzgec, degistir] = useAdresSuzgeci();
  const model = useOrtaklarSayfasi(suzgec, degistir);
  const ustAlan = useOrtaklarUstAlani(model, degistir);

  return (
    <ListeDuzeni
      baslik={t(`yonetim-ortaklar:rotalar.${adresKimligi}.baslik`)}
      soru={t(`yonetim-ortaklar:rotalar.${adresKimligi}.soru`)}
      {...ustAlan}
    >
      {model.durum === 'yasak' ? (
        <HataDurumu baslik={t('yonetim-ortaklar:hata.yasakBaslik')} aciklama={model.hataMesaji} />
      ) : (
        <>
          <Sonuclar model={model} />
        </>
      )}
    </ListeDuzeni>
  );
}
