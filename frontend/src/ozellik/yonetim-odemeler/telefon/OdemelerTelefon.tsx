import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Badge, Statistic } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { tarihGunu } from '@/uygulama/bicim';
import type { TalepIslemi } from '../model';
import {
  TALEP_DURUMLARI,
  aramayiGuncelle,
  useOdemeTalepleri,
  type TalepSatiri,
} from '../useOdemeTalepleri';
import { OdemelerAkilliSuzgec } from '../parcalar/OdemelerAkilliSuzgec';
import { useTalepIslemi } from '../useTalepIslemi';
import { grupBasligi, grupCumlesi } from '../parcalar/metinler';
import { OnayCekmecesi } from './OnayCekmecesi';
import { TalepKarti } from './TalepKarti';
import { ozetAi, yalnizBaglam } from '../ai';
import stiller from './OdemelerTelefon.module.css';

const EKRAN_YOLU = '/yonetim/odemeler';
const YETKI_YOK = '/yetki-yok';
const TUTAR_YERI = { tutar: '{{tutar}}' };

/**
 * Telefonda ödeme talepleri.
 * Üstte ay seçimi ve bekleyenlerin özeti durur. Talepler durumlarına göre gruplanır.
 * Para işi her zaman iki adımdır. Önce iş seçilir, sonra alt çekmecede onaylanır.
 */
export function OdemelerTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const model = useOdemeTalepleri(arama);
  const tekil = useTalepIslemi();
  const { durum, ozet, topluOnay } = model;
  const [sonuc, setSonuc] = useState<string | null>(null);
  const sonucRef = useRef<HTMLParagraphElement>(null);
  const acanRef = useRef<HTMLElement | null>(null);
  const topluDugmeRef = useRef<HTMLDivElement>(null);
  const sonucaOdaklan = useRef(false);

  useEffect(() => {
    if (durum === 'yetkiYok') void navigate({ to: YETKI_YOK, replace: true });
  }, [durum, navigate]);

  // Kapanma hareketi sürerken son iş gösterilir. Böylece çekmecenin içi birden boşalmaz.
  const [gosterilenIslem, setGosterilenIslem] = useState(tekil.acik);
  if (tekil.acik !== null && tekil.acik !== gosterilenIslem) setGosterilenIslem(tekil.acik);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-odemeler:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-odemeler:rotalar.${adresKimligi}.soru`)}
      kapsamAyi={model.secilenAy}
    />
  );

  if (durum === 'hata') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </div>
    );
  }
  if (durum !== 'hazir' || !ozet) {
    return (
      <div className={stiller.kok}>
        {baslik}
        <YukleniyorDurumu />
      </div>
    );
  }

  function ayDegisti(ay: string) {
    void navigate({ to: EKRAN_YOLU, search: aramayiGuncelle(model.suzgec, 'ay', ay) });
  }

  function isleSec(talep: TalepSatiri, islem: TalepIslemi, acan: HTMLElement) {
    acanRef.current = acan;
    tekil.ac(talep, islem);
  }

  async function tekiliOnayla() {
    const acik = tekil.acik;
    if (!acik) return;
    const basarili = await tekil.onayla();
    if (!basarili) return;
    setSonuc(
      acik.islem === 'onayla'
        ? t('yonetim-odemeler:telefon.sonuc.onaylandi', { ad: acik.talep.ortakAdi })
        : t('yonetim-odemeler:telefon.sonuc.bekletildi', { ad: acik.talep.ortakAdi }),
    );
    sonucaOdaklan.current = true;
  }

  function cekmeceKapandi(yedek: () => HTMLElement | null | undefined) {
    const odaklan = sonucaOdaklan.current;
    sonucaOdaklan.current = false;
    // Başarılı işten sonra düğme kaybolabilir. Odak sonuç cümlesine gider.
    if (odaklan && sonucRef.current) {
      sonucRef.current.focus();
      return;
    }
    yedek()?.focus();
  }

  const gruplar = TALEP_DURUMLARI.map((d) => ({
    durum: d,
    talepler: model.satirlar.filter((s) => s.durumKodu === d),
  })).filter((g) => g.talepler.length > 0);

  const acikIslem = gosterilenIslem;
  const gorunenSonuc = sonuc ?? topluOnay.sonucCumlesi;

  return (
    <div className={stiller.kok}>
      {baslik}

      <MarkaliSecim
        etiket={t('yonetim-odemeler:suzgec.ay')}
        options={model.aySecenekleri}
        value={model.secilenAy}
        onChange={ayDegisti}
      />

      {ozet.talepleriAcik ? (
        <section className={stiller.ozet} aria-label={t('yonetim-odemeler:telefon.ozetBasligi')}>
          <AiBaslikSatiri ai={ozetAi(t, ozet.ay, ozet.ayAdi)} varsayilanEylemler={UCLU_EYLEMLER}>
            <Statistic
              title={t('yonetim-odemeler:telefon.ozetBasligi')}
              value={ozet.bekleyenSayisi}
              classNames={{ title: stiller.istatistikBasligi, content: stiller.istatistikDegeri }}
            />
          </AiBaslikSatiri>
          <p className={stiller.cumle}>{ozet.talepSayisiCumlesi}</p>
          <p className={stiller.cumle}>{ozet.bekleyenCumlesi}</p>
          {ozet.bekleyenToplamKalibi ? (
            <p className={stiller.cumle}>
              <TutarCumlesi deger={ozet.bekleyenToplam} kalip={ozet.bekleyenToplamKalibi} />
            </p>
          ) : null}
          {topluOnay.yapabilir ? (
            <div ref={topluDugmeRef} className={stiller.topluDugme}>
              <AnaDugme onClick={topluOnay.pencereyiAc}>
                {t('yonetim-odemeler:onay.dugme')}
              </AnaDugme>
            </div>
          ) : null}
          {topluOnay.yalnizSahip ? (
            <p className={stiller.cumle}>{t('yonetim-odemeler:onay.yalnizSahip')}</p>
          ) : null}
        </section>
      ) : (
        <BilgiKutusu>
          <p className={stiller.cumle}>{t('yonetim-odemeler:ozet.kapali', { ay: ozet.ayAdi })}</p>
          <Link to={ozet.kapanisAdresi} className={stiller.baglanti}>
            {t('yonetim-odemeler:ozet.kapanisBaglantisi')}
          </Link>
        </BilgiKutusu>
      )}

      {/* Ay açılmadıysa süzülecek talep yoktur. Cümleyle süzme o zaman çizilmez. */}
      {ozet.talepleriAcik ? (
        <OdemelerAkilliSuzgec
          suzgec={model.suzgec}
          uygula={(yeni) => void navigate({ to: EKRAN_YOLU, search: yeni })}
        />
      ) : null}

      <div role="status" className={stiller.sonuc}>
        {gorunenSonuc ? (
          <p ref={sonucRef} tabIndex={-1} className={stiller.sonucCumlesi}>
            {gorunenSonuc}
          </p>
        ) : null}
      </div>
      {topluOnay.hataMesaji ? <UyariKutusu>{topluOnay.hataMesaji}</UyariKutusu> : null}

      {ozet.talepleriAcik && gruplar.length === 0 ? (
        <BosDurum baslik={t('yonetim-odemeler:ozet.bos')} />
      ) : null}

      {gruplar.map((grup) => {
        const kimlik = `grup-${grup.durum}`;
        return (
          <section key={grup.durum} className={stiller.grup} aria-labelledby={kimlik}>
            <div className={stiller.grupUstu}>
              <h2 id={kimlik} className={stiller.grupBasligi}>
                {grupBasligi(t, grup.durum)}
              </h2>
              <Badge count={grup.talepler.length} overflowCount={999} className={stiller.sayac} />
            </div>
            <p className={stiller.grupCumlesi}>{grupCumlesi(t, grup.durum)}</p>
            <ul className={stiller.liste}>
              {grup.talepler.map((talep) => (
                <li key={talep.no} className={stiller.oge}>
                  <TalepKarti talep={talep} isleSec={isleSec} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {model.belirlenmeyenVar ? (
        <BilgiKutusu>{t('yonetim-odemeler:liste.belirlenmediBilgisi')}</BilgiKutusu>
      ) : null}

      <OnayCekmecesi
        acik={tekil.acik !== null}
        baslik={
          acikIslem?.islem === 'beklet'
            ? t('yonetim-odemeler:telefon.cekmece.bekletBasligi')
            : t('yonetim-odemeler:telefon.cekmece.onayBasligi')
        }
        onayMetni={
          acikIslem?.islem === 'beklet'
            ? t('yonetim-odemeler:telefon.cekmece.beklet')
            : t('yonetim-odemeler:telefon.cekmece.onayla')
        }
        gonderiliyor={tekil.gonderiliyor}
        hata={tekil.hata}
        onayla={() => void tekiliOnayla()}
        vazgec={tekil.kapat}
        kapandi={() =>
          cekmeceKapandi(() => (acanRef.current?.isConnected ? acanRef.current : null))
        }
      >
        {acikIslem ? (
          <>
            <p className={stiller.cekmeceAdi}>{acikIslem.talep.ortakAdi}</p>
            <p className={stiller.cekmeceTutari}>
              <TutarCumlesi
                deger={acikIslem.talep.odenecekTutar}
                kalip={t('yonetim-odemeler:telefon.kart.odenecek', TUTAR_YERI)}
                ai={yalnizBaglam(acikIslem.talep.ai)}
              />
            </p>
            <p className={stiller.cumle}>{acikIslem.talep.vergiCumlesi}</p>
            <p className={stiller.cumle}>
              {acikIslem.islem === 'onayla' ? (
                <Trans
                  i18nKey="yonetim-odemeler:telefon.cekmece.onayNotu"
                  values={{ tarih: tarihGunu(acikIslem.talep.odemeTarihi) }}
                  components={{ tarih: <time dateTime={acikIslem.talep.odemeTarihi} /> }}
                />
              ) : (
                t('yonetim-odemeler:telefon.cekmece.bekletNotu')
              )}
            </p>
          </>
        ) : null}
      </OnayCekmecesi>

      <OnayCekmecesi
        acik={topluOnay.pencereAcik}
        baslik={t('yonetim-odemeler:telefon.toplu.baslik')}
        onayMetni={t('yonetim-odemeler:onay.onayla')}
        gonderiliyor={topluOnay.gonderiliyor}
        hata={null}
        onayla={() => {
          setSonuc(null);
          sonucaOdaklan.current = true;
          topluOnay.onayla();
        }}
        vazgec={topluOnay.pencereyiKapat}
        kapandi={() => cekmeceKapandi(() => topluDugmeRef.current?.querySelector('button'))}
      >
        <p className={stiller.cumle}>{topluOnay.sayiCumlesi}</p>
        <p className={stiller.cekmeceTutari}>
          <TutarCumlesi deger={topluOnay.bekleyenToplam} kalip={topluOnay.toplamKalibi} />
        </p>
        {gruplar.some((g) => g.durum === 'bekletildi') ? (
          <p className={stiller.cumle}>{t('yonetim-odemeler:telefon.toplu.bekletilenNotu')}</p>
        ) : null}
        <p className={stiller.cumle}>{t('yonetim-odemeler:onay.geriAlinamaz')}</p>
      </OnayCekmecesi>
    </div>
  );
}
