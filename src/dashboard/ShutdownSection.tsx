import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Card } from '../ui';

type Phase = 'idle' | 'confirm' | 'closing' | 'closed' | 'unsupported';

/**
 * Stops the local server from inside the app.
 *
 * A page cannot end an OS process, so this posts to the `/__shutdown` route that only
 * exists while the local dev/preview server is running (see `localShutdown` in
 * `vite.config.ts`). Once the server is gone the page loses its connection, so the
 * result is confirmed by polling rather than by the reply.
 */
export function ShutdownSection() {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');

  async function stopServer() {
    setPhase('closing');
    // The server exits right after answering, so the reply may never arrive intact.
    void fetch('/__shutdown', {
      method: 'POST',
      headers: { 'x-local-shutdown': '1' },
    }).catch(() => undefined);

    // Poll until the server stops answering: that is the real proof it is gone.
    const startedAt = Date.now();
    while (Date.now() - startedAt < 6000) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      try {
        await fetch('/', { method: 'HEAD', cache: 'no-store' });
      } catch {
        setPhase('closed');
        return;
      }
    }
    setPhase('unsupported');
  }

  return (
    <Card title={t('settings.shutdown.title')}>
      <p className="hint">{t('settings.shutdown.hint')}</p>
      {phase === 'idle' || phase === 'confirm' ? (
        <div className="row">
          {phase === 'idle' ? (
            <Button variant="danger" onClick={() => setPhase('confirm')} data-testid="shutdown-server">
              {t('settings.shutdown.button')}
            </Button>
          ) : (
            <>
              <span>{t('settings.shutdown.confirm')}</span>
              <Button variant="danger" onClick={() => void stopServer()} data-testid="shutdown-confirm">
                {t('common.confirm')}
              </Button>
              <Button onClick={() => setPhase('idle')}>{t('common.cancel')}</Button>
            </>
          )}
        </div>
      ) : null}
      {phase === 'closing' ? (
        <p data-testid="shutdown-closing">{t('settings.shutdown.closing')}</p>
      ) : null}
      {phase === 'closed' ? <Banner tone="success" title={t('settings.shutdown.closed')} /> : null}
      {phase === 'unsupported' ? (
        <Banner tone="warn" title={t('settings.shutdown.unsupported')} />
      ) : null}
    </Card>
  );
}
