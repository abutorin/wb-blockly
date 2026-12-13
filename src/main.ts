import { bootstrapApplication } from '@angular/platform-browser';
import Prism from 'prismjs';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { initHomeuiTheme, loadHomeuiThemeVariables } from './app/theme';

// ngx-markdown подсвечивает код через глобальный Prism.
(window as unknown as { Prism: typeof Prism }).Prism = Prism;

initHomeuiTheme();

// Тему homeui подтягиваем до старта, но не ждём дольше 800 мс:
// при standalone-размещении homeui может отсутствовать.
Promise.race([
  loadHomeuiThemeVariables(),
  new Promise<void>((resolve) => setTimeout(resolve, 800)),
]).finally(() => {
  bootstrapApplication(App, appConfig).catch((err) => console.error(err));
});
