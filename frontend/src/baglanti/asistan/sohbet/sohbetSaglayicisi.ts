/**
 * Ant Design X 2 sohbet sağlayıcısı (Chat Provider).
 *
 * `useXChat` isteği ve veri dönüşümünü sağlayıcıdan alır. Sağlayıcının üç işi vardır:
 * 1. `transformParams` isteğin girdisini hazırlar.
 * 2. `transformLocalMessage` kullanıcının sorusunu mesaja çevirir.
 * 3. `transformMessage` isteğin her parçasını asistan mesajına çevirir.
 *
 * Parça cevabın bütün görünümüdür. Bu yüzden dönüşüm parçaları birleştirmez.
 * Adımlar, kaynaklar, kartlar, karar noktası ve aşama mesajın `cevap` alanında kalır.
 */
import {
  AbstractChatProvider,
  type TransformMessage,
  type XRequestOptions,
} from '@ant-design/x-sdk';
import type { AsistanPortu } from '../port';
import { bosCevap } from './cevap';
import { AsistanIstegi } from './istek';
import { mesajAnahtari, type SohbetGirdisi, type SohbetParcasi, type XSohbetMesaji } from './mesaj';

function asistanMesaji(parca: SohbetParcasi, anahtar?: string): XSohbetMesaji {
  return {
    anahtar: anahtar ?? mesajAnahtari(),
    role: 'assistant',
    content: parca.cevap.metin,
    kip: parca.kip,
    cevap: parca.cevap,
  };
}

export class AsistanSohbetSaglayicisi extends AbstractChatProvider<
  XSohbetMesaji,
  SohbetGirdisi,
  SohbetParcasi
> {
  constructor(port: AsistanPortu) {
    super({ request: new AsistanIstegi(port) });
  }

  /** Bu sağlayıcının isteği. Durdurma ve bekleme için kullanılır. */
  get istek(): AsistanIstegi {
    return this.request as AsistanIstegi;
  }

  transformParams(
    girdi: Partial<SohbetGirdisi>,
    secenekler: XRequestOptions<SohbetGirdisi, SohbetParcasi, XSohbetMesaji>,
  ): SohbetGirdisi {
    return { ...(secenekler.params ?? {}), ...girdi };
  }

  transformLocalMessage(girdi: Partial<SohbetGirdisi>): XSohbetMesaji {
    const kip = girdi.devam?.kip ?? girdi.soru?.kip ?? 'sor';
    return {
      anahtar: mesajAnahtari(),
      role: 'user',
      content: girdi.devam?.soru ?? girdi.soru?.metin ?? '',
      kip,
    };
  }

  transformMessage(bilgi: TransformMessage<XSohbetMesaji, SohbetParcasi>): XSohbetMesaji {
    if (bilgi.chunk) return asistanMesaji(bilgi.chunk, bilgi.originMessage?.anahtar);
    if (bilgi.originMessage) return bilgi.originMessage;
    const son = bilgi.chunks.at(-1);
    return son
      ? asistanMesaji(son)
      : { anahtar: mesajAnahtari(), role: 'assistant', content: '', kip: 'sor', cevap: bosCevap() };
  }
}

/** Sağlayıcılar port ve konuşma başına bir kez kurulur. Çekmece kapansa da istek sürer. */
const saglayicilar = new WeakMap<AsistanPortu, Map<string, AsistanSohbetSaglayicisi>>();

export function sohbetSaglayicisiAl(
  port: AsistanPortu,
  konusmaKodu: string,
): AsistanSohbetSaglayicisi {
  let harita = saglayicilar.get(port);
  if (!harita) {
    harita = new Map();
    saglayicilar.set(port, harita);
  }
  let saglayici = harita.get(konusmaKodu);
  if (!saglayici) {
    saglayici = new AsistanSohbetSaglayicisi(port);
    harita.set(konusmaKodu, saglayici);
  }
  return saglayici;
}

/** Silinen konuşmanın sağlayıcısını bırakır. Yürüyen istek sunucudan da durdurulur. */
export function sohbetSaglayicisiBirak(port: AsistanPortu, konusmaKodu: string): void {
  const harita = saglayicilar.get(port);
  harita?.get(konusmaKodu)?.istek.abort();
  harita?.delete(konusmaKodu);
}
