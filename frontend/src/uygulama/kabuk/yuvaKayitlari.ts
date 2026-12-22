/**
 * Özelliklerin yuva kayıtlarını açılışta yükler.
 * Her `src/ozellik/<ad>/yuvalar.ts` dosyası burada bir kez çalışır.
 */
import.meta.glob('../../ozellik/*/yuvalar.ts', { eager: true });
