import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createStudioApp } from './server/app.ts';
import { loadServerConfig } from './server/config.ts';

async function bootstrap() {
  const config = loadServerConfig();
  const { app } = await createStudioApp({ config });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' &&
    fs.existsSync(path.join(distDir, 'index.html'));

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `AI Image Studio démarré sur http://localhost:${config.port} (ComfyUI: ${config.comfyuiUrl})`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Échec du démarrage du serveur:', err);
  process.exit(1);
});
