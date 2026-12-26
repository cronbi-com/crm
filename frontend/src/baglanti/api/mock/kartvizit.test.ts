// @vitest-environment node
/** Kabul cümlesi: Örnek API kartvizit ucunda sunucu gibi davranır ve kartı okumuş gibi yapmaz. */
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const oku = (foto: string) =>
  api
    .POST('/yapay-zeka/kartvizit', { body: { foto } })
    .then(({ data }) => data)
    .catch((e: unknown) => (e instanceof ApiHatasi ? [e.durum, e.kod] : e));

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

it('fotoğraf doğruysa "okunmadı" der ve bilgi uydurmaz', async () => {
  expect(await oku('/9j/4AAQ')).toMatchObject({
    okundu: false,
    uretim: 'kural',
    ad: '',
    telefonlar: [],
  });
});

it('hatalı dosya, izinsiz rol ve kapalı oturum reddedilir', async () => {
  expect(await oku('JVBERi0xLjc=')).toEqual([400, 'foto-gecersiz']);
  expect(await oku(`/9j/${'A'.repeat(5_592_410)}`)).toEqual([400, 'foto-buyuk']);
  ornekRolSec('muhasebe');
  expect(await oku('/9j/4AAQ')).toEqual([403, 'salt-okur']);
  oturumuKapat();
  expect(await oku('/9j/4AAQ')).toEqual([401, 'oturum-yok']);
});
