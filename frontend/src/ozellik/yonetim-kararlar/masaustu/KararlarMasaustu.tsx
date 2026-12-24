import { CalendarOutlined, WarningOutlined } from '@ant-design/icons';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Gecis } from '@/katalog/Gecis';
import { Badge, Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarihGunu } from '@/uygulama/bicim';
import type { KararSecimi } from '../model';
import { bosCumlesi, durumAdi, konuAdi, sekmeAdi, sekmeCumlesi } from '../parcalar/metinler';
import { SecimPenceresi, type AcikSecim } from '../parcalar/SecimPenceresi';
import {
  KARAR_SEKMELERI,
  sekmeleriKur,
  sekmeOku,
  useKararlar,
  type KararKartVerisi,
  type KararSekmesi,
} from '../useKararlar';
import { KararAyrintisi, kartDurumu } from './KararAyrintisi';
import { KararTaslakCekmecesi } from '../parcalar/KararTaslakCekmecesi';
import { useKararTaslagi } from '../useKararTaslagi';
import stiller from './KararlarMasaustu.module.css';

const EKRAN_YOLU = '/yonetim/kararlar';

/**
 * Masaüstünde karar kutusu.
 * Üstte yapışan süzgeç çubuğu durur. Solda kararların listesi, sağda seçili kararın ayrıntısı vardır.
 * Her liste satırının sonunda AI düğmesi durur. Ayrıntı panelinin üst satırında da AI düğmesi vardır.
 * Seçili sekme adreste `durum`, seçili karar adreste `karar` olarak durur.
 * Telefon da aynı `durum` değerini okur. Böylece paylaşılan adres aynı sekmeyi açar.
 */
export function KararlarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const sekme = sekmeOku(arama.durum);
  const seciliNo = typeof arama.karar === 'string' ? arama.karar : undefined;
  const model = useKararlar();
  const taslak = useKararTaslagi();
  const taslakAcanRef = useRef<HTMLElement | null>(null);
  const [acikSecim, setAcikSecim] = useState<AcikSecim | null>(null);
  const acanRef = useRef<HTMLElement | null>(null);
  const sonucRef = useRef<HTMLParagraphElement>(null);
  const sonucaOdaklan = useRef(false);

  useEffect(() => {
    if (model.durum === 'yetkiYok') {
      void navigate({ to: '/yetki-yok', replace: true });
    }
  }, [model.durum, navigate]);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-kararlar:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-kararlar:rotalar.${adresKimligi}.soru`)}
    />
  );

  if (model.durum === 'yukleniyor' || model.durum === 'yetkiYok') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <YukleniyorDurumu />
      </div>
    );
  }
  if (model.durum === 'hata') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </div>
    );
  }

  const { sayilar, gorunen } = sekmeleriKur(model.kartlar, sekme);
  // Adresteki karar bu sekmede yoksa ilk karar seçilir.
  const secili = gorunen.find((k) => k.no === seciliNo) ?? gorunen[0] ?? null;

  function adresiYaz(yeniSekme: KararSekmesi, karar?: string) {
    const search: Record<string, string> = {};
    if (yeniSekme !== 'bekleyen') search.durum = yeniSekme;
    if (karar) search.karar = karar;
    void navigate({ to: EKRAN_YOLU, search, replace: true });
  }

  function secimiAc(karar: KararKartVerisi, secim: KararSecimi, acan: HTMLElement) {
    acanRef.current = acan;
    setAcikSecim({ no: karar.no, baslik: karar.baslik, secim });
  }

  async function onayla() {
    if (!acikSecim) return;
    const basarili = await model.sec(acikSecim.no, acikSecim.secim);
    // Başarılı seçimde düğmeler kaybolur. Odak sonuç cümlesine gider.
    sonucaOdaklan.current = basarili;
    setAcikSecim(null);
  }

  function kapandi() {
    if (sonucaOdaklan.current) {
      sonucaOdaklan.current = false;
      sonucRef.current?.focus();
      return;
    }
    if (acanRef.current?.isConnected) acanRef.current.focus();
  }

  let sonucMetni = '';
  if (model.sonSecim === 'onayla') sonucMetni = t('yonetim-kararlar:sonuc.onaylandi');
  if (model.sonSecim === 'reddet') sonucMetni = t('yonetim-kararlar:sonuc.reddedildi');

  const secenekler = KARAR_SEKMELERI.map((s) => ({
    value: s,
    label: (
      <span className={stiller.secenek}>
        <span>{sekmeAdi(t, s)}</span>
        <Badge
          count={sayilar[s]}
          showZero
          overflowCount={99}
          className={stiller.sayac}
          data-ton={s === 'geciken' && sayilar[s] > 0 ? 'uyari' : 'notr'}
        />
      </span>
    ),
  }));

  return (
    <div className={stiller.kok}>
      {baslik}

      <div className={stiller.cubuk}>
        <SekmeGrubu<KararSekmesi>
          options={secenekler}
          value={sekme}
          onChange={(yeni) => adresiYaz(yeni)}
          aria-label={t('yonetim-kararlar:telefon.sekmeEtiketi')}
          className={stiller.sekmeler}
        />
        <p className={stiller.sekmeCumlesi}>{sekmeCumlesi(t, sekme, sayilar[sekme])}</p>
      </div>

      <div role="status" className={stiller.sonuc}>
        {sonucMetni ? (
          <p ref={sonucRef} tabIndex={-1} className={stiller.sonucCumlesi}>
            {sonucMetni}
          </p>
        ) : null}
      </div>
      {model.secimHatasi !== null && acikSecim === null ? (
        <UyariKutusu>{model.secimHatasi || t('yonetim-kararlar:sonuc.hata')}</UyariKutusu>
      ) : null}

      {gorunen.length > 0 && secili ? (
        <div className={stiller.bolme}>
          <nav className={stiller.liste} aria-label={sekmeAdi(t, sekme)}>
            <ul className={stiller.satirlar}>
              {gorunen.map((karar) => {
                const durum = kartDurumu(karar);
                const seciliMi = karar.no === secili.no;
                return (
                  <li
                    key={karar.no}
                    className={stiller.satirKabi}
                    data-secili={seciliMi ? 'evet' : 'hayir'}
                    {...aiOznitelikleri('karar-satiri', karar.ai)}
                  >
                    <button
                      type="button"
                      className={stiller.satir}
                      aria-current={seciliMi ? 'true' : undefined}
                      onClick={() => adresiYaz(sekme, karar.no)}
                    >
                      <span className={stiller.satirEtiketleri}>
                        <Tag variant="filled" className={stiller.konu}>
                          {konuAdi(t, karar.tur)}
                        </Tag>
                        <Tag variant="filled" className={stiller.durum} data-durum={durum}>
                          {durum === 'gecikti' ? <WarningOutlined aria-hidden /> : null}
                          {durumAdi(t, durum)}
                        </Tag>
                      </span>
                      <span className={stiller.satirBasligi}>{karar.baslik}</span>
                      {karar.tutarCumlesi ? (
                        <span className={stiller.satirMetni}>{karar.tutarCumlesi}</span>
                      ) : null}
                      {karar.kartDurumu === 'bekliyor' && karar.sonTarih ? (
                        <span className={stiller.satirGunu} data-gecikti={karar.gecikti}>
                          <CalendarOutlined aria-hidden />
                          {t('yonetim-kararlar:masaustu.sonGunKisa', {
                            tarih: tarihGunu(karar.sonTarih),
                          })}
                        </span>
                      ) : null}
                    </button>
                    <AiDugmesi ai={karar.ai} yer="satir" />
                  </li>
                );
              })}
            </ul>
          </nav>
          <Gecis anahtar={secili.no} className={stiller.ayrintiYuzeyi}>
            <KararAyrintisi
              karar={secili}
              secimiAc={secimiAc}
              taslakAc={(karar, acan) => {
                taslakAcanRef.current = acan;
                taslak.ac(karar);
              }}
            />
          </Gecis>
        </div>
      ) : (
        <BosDurum
          baslik={bosCumlesi(t, sekme)}
          aciklama={t('yonetim-kararlar:telefon.bos.aciklama')}
        />
      )}

      <KararTaslakCekmecesi
        model={taslak}
        yerlesim="masaustu"
        kapandi={() => {
          if (taslakAcanRef.current?.isConnected) taslakAcanRef.current.focus();
        }}
      />

      <SecimPenceresi
        acik={acikSecim}
        suruyor={model.secimSuruyor}
        onayla={() => void onayla()}
        vazgec={() => setAcikSecim(null)}
        kapandi={kapandi}
      />
    </div>
  );
}
