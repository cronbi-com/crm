import { Form, Input } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useOdakTasi } from '@/tasarim/odak/useOdakTasi';
import stiller from '../profil.module.css';
import type { HesabimModeli, Hesap, ParolaAlanlari } from '../useHesabim';
import { Bolum, IsSonucu } from './Bolum';

const EN_KISA_PAROLA = 8;
/** Düğmeler formun dışındadır. Forma bu adla bağlanırlar. */
const FORM = 'hesabim-parola';

/** Parola değiştirme. Form yalnız kişi isteyince açılır. Parolası olmayan hesapta neden yok yazar. */
export function ParolaBolumu({ hesap, kayit }: { hesap: Hesap; kayit: HesabimModeli['parola'] }) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const { tasi, hedef } = useOdakTasi();

  function ac() {
    kayit.sifirla();
    setAcik(true);
  }

  function kapat() {
    tasi();
    setAcik(false);
  }

  if (!hesap.parola_var) {
    return (
      <Bolum baslik={t('profil:parola.baslik')}>
        <p className={stiller.metin}>{t('profil:parola.yok')}</p>
      </Bolum>
    );
  }
  const oldu = kayit.oldu && !acik;
  return (
    <Bolum baslik={t('profil:parola.baslik')}>
      <p className={stiller.metin}>{t('profil:parola.aciklama')}</p>
      {acik ? (
        <Form<ParolaAlanlari>
          className={stiller.form}
          layout="vertical"
          requiredMark={false}
          name={FORM}
          // Form kapanınca yazılan parolalar da silinir.
          onFinish={(alanlar) => kayit.yap(alanlar, { onSuccess: kapat })}
        >
          {/* Parola yöneticisi yeni parolayı hangi hesaba yazacağını bu alandan bilir. */}
          <input type="text" autoComplete="username" value={hesap.eposta} readOnly hidden />
          <Form.Item
            label={t('profil:parola.mevcut')}
            name="mevcut"
            rules={[{ required: true, message: t('profil:parola.mevcutGerekli') }]}
          >
            <Input.Password autoComplete="current-password" autoFocus />
          </Form.Item>
          <Form.Item
            className={stiller.sonAlan}
            label={t('profil:parola.yeni')}
            name="yeni"
            extra={t('profil:parola.kural', { sayi: EN_KISA_PAROLA })}
            rules={[
              { required: true, message: t('profil:parola.yeniGerekli') },
              { min: EN_KISA_PAROLA, message: t('profil:parola.kisa', { sayi: EN_KISA_PAROLA }) },
            ]}
          >
            <Input.Password autoComplete="new-password" />
          </Form.Item>
        </Form>
      ) : null}
      {/* Sonuç alanı form açılıp kapansa da aynı öğedir. Ekran okuyucu ancak o zaman sonucu okur. */}
      <IsSonucu
        hata={
          oldu && kayit.oturumlarAcik
            ? t('profil:parola.oturumlarAcik')
            : kayit.suruyor
              ? null
              : kayit.hata
        }
        basari={oldu ? t('profil:parola.degisti') : null}
      />
      {acik ? (
        <div className={stiller.dugmeler}>
          <IkincilDugme htmlType="submit" form={FORM} loading={kayit.suruyor}>
            {t('profil:parola.kaydedin')}
          </IkincilDugme>
          <IkincilDugme
            disabled={kayit.suruyor}
            onClick={() => {
              kayit.sifirla();
              kapat();
            }}
          >
            {t('profil:parola.vazgecin')}
          </IkincilDugme>
        </div>
      ) : (
        <IkincilDugme ref={hedef} className={stiller.dugme} onClick={ac}>
          {t('profil:parola.degistirin')}
        </IkincilDugme>
      )}
    </Bolum>
  );
}
