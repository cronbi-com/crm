import { ArrowDownOutlined, ArrowUpOutlined, LockOutlined, PlusOutlined } from '@ant-design/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import { Acilir, AcKapa, ekranAi, IslemSatiri, OnayKutusu } from './parcalar';
import {
  anahtarHedefi,
  saglayiciHedefi,
  type AnahtarGorunumu,
  type SaglayiciGorunumu,
  type YapayZekaModeli,
} from './useYapayZeka';
import stiller from './YapayZeka.module.css';

export interface SaglayicilarOzellikleri {
  model: YapayZekaModeli;
  anahtarEkle: (kod: string) => void;
  degeriDegistir: (anahtar: { kimlik: string; etiket: string }) => void;
  modelleriDegistir: (kod: string) => void;
  saglayiciEkle: () => void;
}

/** Taşıma düğmesinin kimliği. Sıra değişince odak bu kimlikle geri bulunur. */
const tasiKimligi = (kod: string, yon: -1 | 1) =>
  `yz-tasi-${kod}-${yon === -1 ? 'yukari' : 'asagi'}`;

function Anahtar({
  anahtar,
  model,
  degeriDegistir,
}: {
  anahtar: AnahtarGorunumu;
  model: YapayZekaModeli;
  degeriDegistir: SaglayicilarOzellikleri['degeriDegistir'];
}) {
  const { t } = useTranslation();
  const hedef = anahtarHedefi(anahtar.kimlik);
  const mesgul = model.bekleyen !== null;
  const buIs = model.bekleyen?.hedef === hedef ? model.bekleyen.is : null;
  const ai = ekranAi('yapay-zeka-anahtari', anahtar.kimlik, anahtar.etiket, model.ornekVeri);
  const etiket = anahtar.etiket;
  return (
    <li
      className={stiller.anahtar}
      data-anahtar={anahtar.kimlik}
      data-durum={anahtar.durum}
      data-salt-okunur={anahtar.saltOkunur || undefined}
    >
      <div className={stiller.anahtarBasi}>
        <div className={stiller.anahtarKimligi}>
          <h4 className={stiller.anahtarAdi}>
            {anahtar.saltOkunur ? (
              <LockOutlined aria-hidden="true" className={stiller.kilit} />
            ) : null}
            {etiket}
          </h4>
          {/* Anahtarın değeri ekranda hiç yazmaz. Yalnız son dört harf görünür. */}
          <p className={stiller.sonDort}>
            <span aria-hidden="true">{anahtar.sonDort}</span>
            <span className={stiller.gorunmez}>{anahtar.sonDortErisim}</span>
          </p>
          <DurumEtiketi durum={anahtar.etiketDurumu} metin={anahtar.durumAdi} ai={ai} />
          {anahtar.saltOkunur ? (
            <DurumEtiketi durum="kapandi" metin={t('yapay-zeka:anahtar.saltOkunur')} />
          ) : null}
        </div>
        {anahtar.saltOkunur ? null : (
          <AcKapa
            kimlik={`yz-anahtar-${anahtar.kimlik}`}
            etiket={t('yapay-zeka:anahtar.acik', { etiket })}
            acik={anahtar.etkin}
            bekliyor={buIs === 'etkin'}
            devreDisi={mesgul}
            degistir={(acik) => model.anahtarEtkin(anahtar.kimlik, acik)}
          />
        )}
      </div>
      <div className={stiller.anahtarAlti}>
        <div className={ortak.cumleler}>
          <p className={ortak.ikincilCumle}>{anahtar.durumCumlesi}</p>
          {anahtar.sonHataCumlesi ? (
            <p className={ortak.ikincilCumle}>{anahtar.sonHataCumlesi}</p>
          ) : null}
        </div>
        <div className={ortak.eylemler}>
          <IkincilDugme
            loading={buIs === 'dene'}
            disabled={mesgul && buIs !== 'dene'}
            aria-label={t('yapay-zeka:anahtar.deneErisim', { etiket })}
            onClick={() => model.dene(anahtar.kimlik)}
          >
            {t('yapay-zeka:anahtar.dene')}
          </IkincilDugme>
          {anahtar.yenidenAcilir ? (
            <IkincilDugme
              loading={buIs === 'yeniden-ac'}
              disabled={mesgul && buIs !== 'yeniden-ac'}
              aria-label={t('yapay-zeka:anahtar.yenidenAcErisim', { etiket })}
              onClick={() => model.yenidenAc(anahtar.kimlik)}
            >
              {t('yapay-zeka:anahtar.yenidenAc')}
            </IkincilDugme>
          ) : null}
          {anahtar.saltOkunur ? null : (
            <>
              <IkincilDugme
                disabled={mesgul}
                aria-label={t('yapay-zeka:anahtar.degeriDegistirErisim', { etiket })}
                onClick={() => degeriDegistir({ kimlik: anahtar.kimlik, etiket })}
              >
                {t('yapay-zeka:anahtar.degeriDegistir')}
              </IkincilDugme>
              <IkincilDugme
                loading={buIs === 'sil'}
                disabled={mesgul && buIs !== 'sil'}
                aria-label={t('yapay-zeka:anahtar.silErisim', { etiket })}
                onClick={() => model.anahtarSilmeyiSor(anahtar.kimlik)}
              >
                {t('yapay-zeka:anahtar.sil')}
              </IkincilDugme>
            </>
          )}
        </div>
      </div>
      {anahtar.saltOkunur ? (
        <div className={ortak.cumleler}>
          <p className={ortak.cumle}>{t('yapay-zeka:anahtar.frappeBaslik')}</p>
          <p className={ortak.ikincilCumle}>{t('yapay-zeka:anahtar.frappeAciklama')}</p>
        </div>
      ) : null}
      {model.onay?.hedef === hedef && model.onay.tur === 'anahtar-sil' ? (
        <OnayKutusu
          baslik={t('yapay-zeka:anahtar.silOnayBaslik', { etiket })}
          aciklama={t('yapay-zeka:anahtar.silOnayAciklama')}
          onaylaEtiketi={t('yapay-zeka:anahtar.silOnayla')}
          model={model}
        />
      ) : null}
      {model.onay?.hedef === hedef && model.onay.tur === 'anahtar-kapat' ? (
        <OnayKutusu
          baslik={t('yapay-zeka:anahtar.kapatOnayBaslik', { etiket })}
          aciklama={t('yapay-zeka:anahtar.kapatOnayAciklama')}
          onaylaEtiketi={t('yapay-zeka:anahtar.kapatOnayla')}
          model={model}
        />
      ) : null}
      <IslemSatiri sonuc={model.sonuc} hedef={hedef} />
    </li>
  );
}

function Saglayici({
  saglayici,
  tek,
  model,
  tasi,
  ayrintiAcik,
  ayrintiDegistir,
  anahtarEkle,
  degeriDegistir,
  modelleriDegistir,
}: {
  saglayici: SaglayiciGorunumu;
  /** Listede tek sağlayıcı varsa doğrudur. Sıra, taşıma ve gizleme düğmeleri o zaman çizilmez. */
  tek: boolean;
  model: YapayZekaModeli;
  tasi: (kod: string, yon: -1 | 1) => void;
  /** Anahtarlar ve modeller görünüyorsa doğrudur. Telefonda kapalı başlar. */
  ayrintiAcik: boolean;
  ayrintiDegistir: (acik: boolean) => void;
} & Pick<SaglayicilarOzellikleri, 'anahtarEkle' | 'degeriDegistir' | 'modelleriDegistir'>) {
  const { t } = useTranslation();
  const { kod, ad } = saglayici;
  const hedef = saglayiciHedefi(kod);
  const mesgul = model.bekleyen !== null;
  const buIs = model.bekleyen?.hedef === hedef ? model.bekleyen.is : null;
  const ai = ekranAi('yapay-zeka-saglayicisi', kod, ad, model.ornekVeri);
  const baslikKimligi = `yz-saglayici-${kod}`;
  const ayrinti = (
    <>
      <div className={stiller.altBolum}>
        <h4 className={stiller.altBaslik} id={`${baslikKimligi}-anahtarlar`}>
          {t('yapay-zeka:saglayici.anahtarlar', { ad })}
        </h4>
        {/* Örnek veride deneme gerçek bir sağlayıcıya gitmez. Ekran bunu söyler. */}
        <p className={stiller.yardim}>
          {model.ornekVeri
            ? t('yapay-zeka:anahtar.deneOrnek')
            : t('yapay-zeka:anahtar.deneAciklama')}
        </p>
        {saglayici.anahtarlar.length === 0 ? (
          <p className={ortak.cumle}>{t('yapay-zeka:saglayici.anahtarYok')}</p>
        ) : (
          <ul className={stiller.anahtarlar} aria-labelledby={`${baslikKimligi}-anahtarlar`}>
            {saglayici.anahtarlar.map((anahtar) => (
              <Anahtar
                key={anahtar.kimlik}
                anahtar={anahtar}
                model={model}
                degeriDegistir={degeriDegistir}
              />
            ))}
          </ul>
        )}
        <div className={ortak.eylemler}>
          <IkincilDugme
            icon={<PlusOutlined aria-hidden="true" />}
            disabled={mesgul}
            aria-label={t('yapay-zeka:saglayici.anahtarEkleErisim', { ad })}
            onClick={() => anahtarEkle(kod)}
          >
            {t('yapay-zeka:saglayici.anahtarEkle')}
          </IkincilDugme>
          {saglayici.silinebilir ? (
            <IkincilDugme
              loading={buIs === 'sil'}
              disabled={mesgul && buIs !== 'sil'}
              aria-label={t('yapay-zeka:saglayici.silErisim', { ad })}
              onClick={() => model.saglayiciSilmeyiSor(kod)}
            >
              {t('yapay-zeka:saglayici.sil')}
            </IkincilDugme>
          ) : null}
        </div>
        {model.onay?.hedef === hedef && model.onay.tur === 'saglayici-sil' ? (
          <OnayKutusu
            baslik={t('yapay-zeka:saglayici.silOnayBaslik', { ad })}
            aciklama={t('yapay-zeka:saglayici.silOnayAciklama')}
            onaylaEtiketi={t('yapay-zeka:saglayici.silOnayla')}
            model={model}
          />
        ) : null}
      </div>

      <div className={stiller.altBolum}>
        <div className={stiller.altBaslikSatiri}>
          <h4 className={stiller.altBaslik}>{t('yapay-zeka:saglayici.modeller')}</h4>
          <div className={ortak.eylemler}>
            <IkincilDugme
              disabled={mesgul}
              aria-label={t('yapay-zeka:saglayici.modelleriDegistirErisim', { ad })}
              onClick={() => modelleriDegistir(kod)}
            >
              {t('yapay-zeka:saglayici.modelleriDegistir')}
            </IkincilDugme>
          </div>
        </div>
        <dl className={stiller.modeller}>
          {saglayici.modeller.map((kademe) => (
            <div key={kademe.kod} className={stiller.modelSatiri} data-kademe={kademe.kod}>
              <dt>{kademe.ad}</dt>
              <dd data-bos={kademe.model === null || undefined}>
                {kademe.model ?? t('yapay-zeka:saglayici.modelYok')}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
  return (
    <li
      className={stiller.saglayici}
      data-saglayici={kod}
      data-birincil={saglayici.birincil || undefined}
      aria-labelledby={baslikKimligi}
    >
      <div className={stiller.saglayiciBasi}>
        {/* Sıra numarası büyük yazılır. İlk sağlayıcı ayrıca "Birincil" sözünü taşır. */}
        {tek ? null : (
          <span className={stiller.siraNo} aria-hidden="true">
            {saglayici.siraNo}
          </span>
        )}
        <div className={stiller.saglayiciAdlari}>
          <h3 id={baslikKimligi} className={ortak.kartAdi}>
            {ad}
          </h3>
          <div className={ortak.etiketler}>
            {saglayici.birincil && !tek ? (
              <DurumEtiketi durum="onayli" metin={t('yapay-zeka:saglayici.birincil')} ai={ai} />
            ) : null}
            {saglayici.etkin ? null : (
              <DurumEtiketi durum="kapandi" metin={t('yapay-zeka:saglayici.kapali')} ai={ai} />
            )}
          </div>
        </div>
        <AcKapa
          kimlik={`yz-saglayici-acik-${kod}`}
          etiket={t('yapay-zeka:saglayici.acik', { ad })}
          acik={saglayici.etkin}
          bekliyor={buIs === 'etkin'}
          devreDisi={mesgul}
          degistir={(acik) => model.saglayiciEtkin(kod, acik)}
        />
      </div>
      <div className={ortak.cumleler}>
        {tek && saglayici.etkin ? null : (
          <p className={ortak.cumle} data-oncelik="">
            {saglayici.oncelikCumlesi}
          </p>
        )}
        <p className={ortak.ikincilCumle}>{saglayici.hazirCumlesi}</p>
        {saglayici.frappeDe ? (
          <p className={ortak.ikincilCumle}>{t('yapay-zeka:saglayici.frappeDe')}</p>
        ) : null}
      </div>

      {tek ? null : (
        <div className={ortak.eylemler}>
          <IkincilDugme
            id={tasiKimligi(kod, -1)}
            icon={<ArrowUpOutlined aria-hidden="true" />}
            loading={buIs === 'yukari'}
            disabled={!saglayici.yukari || (mesgul && buIs !== 'yukari')}
            aria-label={t('yapay-zeka:saglayici.yukariErisim', { ad })}
            onClick={() => tasi(kod, -1)}
          >
            {t('yapay-zeka:saglayici.yukari')}
          </IkincilDugme>
          <IkincilDugme
            id={tasiKimligi(kod, 1)}
            icon={<ArrowDownOutlined aria-hidden="true" />}
            loading={buIs === 'asagi'}
            disabled={!saglayici.asagi || (mesgul && buIs !== 'asagi')}
            aria-label={t('yapay-zeka:saglayici.asagiErisim', { ad })}
            onClick={() => tasi(kod, 1)}
          >
            {t('yapay-zeka:saglayici.asagi')}
          </IkincilDugme>
        </div>
      )}
      {model.onay?.hedef === hedef && model.onay.tur === 'saglayici-kapat' ? (
        <OnayKutusu
          baslik={t('yapay-zeka:saglayici.kapatOnayBaslik', { ad })}
          aciklama={t('yapay-zeka:saglayici.kapatOnayAciklama')}
          onaylaEtiketi={t('yapay-zeka:saglayici.kapatOnayla')}
          model={model}
        />
      ) : null}
      <IslemSatiri sonuc={model.sonuc} hedef={hedef} />

      {tek ? (
        <div className={stiller.acilirIcerik}>{ayrinti}</div>
      ) : (
        <Acilir
          kimlik={`${baslikKimligi}-ayrinti`}
          acik={ayrintiAcik}
          degistir={ayrintiDegistir}
          gosterEtiketi={t('yapay-zeka:saglayici.ayrintiGoster')}
          gizleEtiketi={t('yapay-zeka:saglayici.ayrintiGizle')}
          gosterErisim={t('yapay-zeka:saglayici.ayrintiGosterErisim', { ad })}
          gizleErisim={t('yapay-zeka:saglayici.ayrintiGizleErisim', { ad })}
        >
          {ayrinti}
        </Acilir>
      )}
    </li>
  );
}

/**
 * Sağlayıcılar, öncelik sırasıyla. Liste numaralıdır: ilk sıradaki açık sağlayıcı birincildir.
 * Sıra "Yukarı taşıyın" ve "Aşağı taşıyın" düğmeleriyle değişir. Düğmeler dokunmayla, fareyle
 * ve klavyeyle çalışır. Sürükleme yoktur. Yeni sıra sunucu kabul edince görünür.
 */
export function Saglayicilar({
  model,
  anahtarEkle,
  degeriDegistir,
  modelleriDegistir,
  saglayiciEkle,
}: SaglayicilarOzellikleri) {
  const { t } = useTranslation();
  /** Son taşıma. İstek bitince odak taşınan sağlayıcının düğmesine döner. */
  const sonTasima = useRef<{ kod: string; yon: -1 | 1 } | null>(null);
  const mesgul = model.bekleyen !== null;
  // Telefonda bütün ayrıntılar kapalı başlar. Böylece sayfa kısa kalır.
  // Geniş ekranda yalnız sayfa açılırkenki birincil sağlayıcının ayrıntısı açık başlar.
  // Sıra sonradan değişse de açık bölümler yerinde kalır. Kullanıcının seçimi korunur.
  const genis = useYerlesim() === 'masaustu';
  const [aciklar, setAciklar] = useState<Record<string, boolean>>(() => {
    const birincil = model.saglayicilar.find((s) => s.birincil)?.kod;
    return genis && birincil ? { [birincil]: true } : {};
  });

  useEffect(() => {
    const tasima = sonTasima.current;
    if (mesgul || tasima === null) return;
    sonTasima.current = null;
    // Liste yeniden sıralanınca tarayıcı odağı bırakabilir. Uca gelen düğme de devre dışı kalır.
    // Odak önce aynı düğmeye, o kapalıysa aynı sağlayıcının öteki düğmesine verilir.
    const adaylar = [
      tasiKimligi(tasima.kod, tasima.yon),
      tasiKimligi(tasima.kod, tasima.yon === -1 ? 1 : -1),
    ];
    const hedef = adaylar
      .map((kimlik) => document.getElementById(kimlik))
      .find((oge): oge is HTMLButtonElement => oge instanceof HTMLButtonElement && !oge.disabled);
    if (hedef && document.activeElement !== hedef) hedef.focus({ preventScroll: true });
  }, [mesgul]);

  function tasi(kod: string, yon: -1 | 1) {
    sonTasima.current = { kod, yon };
    model.saglayiciTasi(kod, yon);
  }

  return (
    <Bolum baslik={t('yapay-zeka:saglayicilar.baslik')}>
      <div className={ortak.cumleler}>
        {model.saglayicilar.length === 0 ? null : (
          <p className={ortak.ikincilCumle}>
            {model.saglayicilar.length > 1 ? `${t('yapay-zeka:saglayicilar.sira')} ` : null}
            {t('yapay-zeka:saglayicilar.gecis')}
          </p>
        )}
        {/* Örnek veri canlı veri gibi sunulmaz. Ekran bunu açıkça söyler. */}
        {model.ornekVeri ? (
          <p className={ortak.ikincilCumle} data-ornek-veri="">
            {t('yapay-zeka:ornekVeri')}
          </p>
        ) : null}
      </div>
      {model.saglayicilar.length === 0 ? (
        <BosDurum
          baslik={t('yapay-zeka:saglayicilar.bos')}
          aciklama={t('yapay-zeka:saglayicilar.bosAciklama')}
        />
      ) : (
        <ol className={stiller.saglayicilar} aria-label={t('yapay-zeka:saglayicilar.liste')}>
          {model.saglayicilar.map((saglayici) => (
            <Saglayici
              key={saglayici.kod}
              saglayici={saglayici}
              tek={model.saglayicilar.length === 1}
              model={model}
              tasi={tasi}
              ayrintiAcik={aciklar[saglayici.kod] ?? false}
              ayrintiDegistir={(acik) =>
                setAciklar((onceki) => ({ ...onceki, [saglayici.kod]: acik }))
              }
              anahtarEkle={anahtarEkle}
              degeriDegistir={degeriDegistir}
              modelleriDegistir={modelleriDegistir}
            />
          ))}
        </ol>
      )}
      <IslemSatiri sonuc={model.sonuc} hedef="saglayicilar" />
      {/* İlk adım anahtar eklemektir ve ana düğme üsttedir. Sağlayıcı ekleme sonra gerekir. */}
      {model.saglayicilar.length === 0 ? null : (
        <div className={ortak.eylemler}>
          <IkincilDugme
            icon={<PlusOutlined aria-hidden="true" />}
            disabled={mesgul}
            onClick={saglayiciEkle}
          >
            {t('yapay-zeka:saglayicilar.ekle')}
          </IkincilDugme>
        </div>
      )}
    </Bolum>
  );
}
