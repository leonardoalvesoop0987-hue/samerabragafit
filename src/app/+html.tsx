import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

export default function RootDocument({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, headNodes, htmlAttributes } = useServerDocumentContext();
  const pwaLifecycle = process.env.NODE_ENV === 'production' ? `
    (() => {
      if (!('serviceWorker' in navigator)) return;
      let registration;
      let reloadAfterUpdate = false;

      const showUpdate = () => {
        if (document.getElementById('pwa-update-banner')) return;
        const banner = document.createElement('div');
        banner.id = 'pwa-update-banner';
        banner.setAttribute('role', 'status');
        banner.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 16px;border-radius:14px;background:#17141d;color:#fff;font:500 14px/1.4 system-ui,sans-serif;box-shadow:0 8px 28px rgba(20,12,30,.22);';

        const message = document.createElement('span');
        message.textContent = 'Uma nova versão está pronta.';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Atualizar';
        button.setAttribute('aria-label', 'Atualizar o aplicativo');
        button.style.cssText = 'border:0;border-radius:9px;padding:9px 13px;background:#8b2cff;color:#fff;font:600 14px system-ui,sans-serif;cursor:pointer;';
        button.addEventListener('click', () => {
          const waiting = registration && registration.waiting;
          if (!waiting) return window.location.reload();
          reloadAfterUpdate = true;
          waiting.postMessage({ type: 'SKIP_WAITING' });
        });
        banner.append(message, button);
        document.body.append(banner);
      };

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadAfterUpdate) window.location.reload();
      });

      navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((next) => {
        registration = next;
        if (next.waiting && navigator.serviceWorker.controller) showUpdate();
        next.addEventListener('updatefound', () => {
          const installing = next.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
          });
        });
        window.addEventListener('focus', () => { void next.update().catch(() => undefined); });
      }).catch(() => undefined);
    })();
  ` : '';

  return (
    <html lang="pt-BR" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />
        <meta name="theme-color" content="#E3E1E3" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Sâmera Treinos" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" sizes="1254x1254" href="/pwa-icon.png" />
        <title>Sâmera Braga Treinos</title>
        <meta name="description" content="Treinos e acompanhamento da consultoria Sâmera Braga." />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
        <script dangerouslySetInnerHTML={{ __html: pwaLifecycle }} />
      </body>
    </html>
  );
}
