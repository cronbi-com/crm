import { Bubble, Sender, type BubbleItemType } from '@ant-design/x';
import { Input } from 'antd';
import type { TextAreaRef } from 'antd/es/input/TextArea';
import { createContext, forwardRef, useContext, useId, useMemo, type ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { tarih } from '@/uygulama/bicim';
import type { Not } from '../sorgular';
import stiller from './crm.module.css';
import { IslemDurumu } from './GorevListesi';
import type { NotIslemi } from './useGorevIslemi';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

const EtiketBaglami = createContext<string | undefined>(undefined);

/**
 * Ant Design X yazma alanının girdisi. Görünür etikete bağlanır.
 * Bileşen sabittir. Etiket kimliği bağlamdan gelir. Böylece yazarken odak kaybolmaz.
 */
const NotAlani = forwardRef<TextAreaRef, ComponentProps<typeof Input.TextArea>>(
  function NotAlani(ozellikler, ref) {
    const etiketKimligi = useContext(EtiketBaglami);
    return (
      <Input.TextArea
        {...ozellikler}
        ref={ref}
        aria-labelledby={etiketKimligi}
        maxLength={NOT_EN_UZUN}
        enterKeyHint="send"
      />
    );
  },
);

export interface NotGunluguOzellikleri {
  notlar: readonly Not[];
  islem: NotIslemi;
}

/**
 * Kaydın not günlüğü. Notlar Ant Design X balonlarıyla, yeni not Ant Design X yazma alanıyla çizilir.
 * Burası bir sohbet değildir ve yapay zekâ kullanmaz. Notu insan yazar, sunucu saklar.
 * Sizin notunuz sağda, başkasının notu solda durur. Not düz yazı olarak basılır.
 */
export function NotGunlugu({ notlar, islem }: NotGunluguOzellikleri) {
  const { t } = useTranslation();
  const etiketKimligi = useId();

  const ogeler = useMemo<BubbleItemType[]>(
    () =>
      notlar.map((not) => ({
        key: not.kod,
        role: not.siz ? 'user' : 'other',
        placement: not.siz ? 'end' : 'start',
        content: not.metin,
        variant: not.siz ? 'filled' : 'outlined',
        shape: 'corner',
        header: (
          <span className={stiller.balonUstu}>{not.siz ? t('crm:notlar.siz') : not.yazan_adi}</span>
        ),
        footer: (
          <span className={stiller.balonAlti}>
            {t('crm:notlar.tarih', { tarih: tarih(not.tarih) })}
          </span>
        ),
        classNames: { content: stiller.balon },
      })),
    [notlar, t],
  );

  return (
    <div className={stiller.cumleler}>
      {notlar.length === 0 ? (
        <p className={stiller.ikincilCumle}>{t('crm:notlar.bos')}</p>
      ) : (
        <div role="log" aria-label={t('crm:notlar.gunluk')} className={stiller.gunluk}>
          <Bubble.List items={ogeler} autoScroll={false} rootClassName={stiller.balonListesi} />
        </div>
      )}
      {/* Yazamayan kullanıcı notları yalnız okur. Yazma alanı çizilmez. */}
      {islem.yazabilir ? (
        <div className={stiller.notAlani}>
          <span id={etiketKimligi} className={stiller.etiket}>
            {t('crm:notlar.yazEtiketi')}
          </span>
          <EtiketBaglami.Provider value={etiketKimligi}>
            <Sender
              value={islem.taslak}
              onChange={(deger) => islem.taslakDegistir(deger)}
              onSubmit={islem.kaydet}
              readOnly={islem.kaydediyor}
              submitType="enter"
              placeholder={t('crm:notlar.yerTutucu')}
              autoSize={{ minRows: 1, maxRows: 5 }}
              components={{ input: NotAlani }}
              rootClassName={stiller.sender}
              classNames={{ input: stiller.senderGirdi }}
              suffix={(_, { components: { SendButton } }) => (
                <SendButton
                  type="default"
                  className={stiller.gonder}
                  aria-label={t('crm:notlar.kaydet')}
                />
              )}
            />
          </EtiketBaglami.Provider>
          <IslemDurumu sonuc={islem.sonuc} hata={islem.hata} />
        </div>
      ) : null}
    </div>
  );
}
