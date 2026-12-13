export type ResolvedHomeuiTheme = 'light' | 'dark' | 'bootstrap';

const THEME_STORAGE_KEY = 'theme';
const THEME_CHANGE_EVENT = 'wb-theme-change';
const THEME_STYLE_ID = 'homeui-theme-variables';

export function resolveHomeuiTheme(
  stored: string | null,
  prefersDark: boolean,
): ResolvedHomeuiTheme {
  if (stored === 'dark') {
    return 'dark';
  }
  if (stored === 'bootstrap') {
    return 'bootstrap';
  }
  if (stored === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return 'light';
}

export function currentHomeuiTheme(): ResolvedHomeuiTheme {
  const theme = document.documentElement.getAttribute('data-theme');
  return theme === 'dark' || theme === 'bootstrap' ? theme : 'light';
}

export function onHomeuiThemeChange(listener: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, listener);
  return () => window.removeEventListener(THEME_CHANGE_EVENT, listener);
}

type ThemeVariables = Partial<Record<ResolvedHomeuiTheme, string>>;

function findThemeBlocks(css: string, theme: ResolvedHomeuiTheme): string[] {
  const selector = new RegExp(
    `\\[data-theme\\s*=\\s*["']?${theme}["']?\\]\\s*\\{`,
    'g',
  );
  const blocks: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = selector.exec(css))) {
    const start = match.index + match[0].length;
    let depth = 1;
    let index = start;

    while (index < css.length && depth > 0) {
      const char = css[index];
      if (char === '{') {
        depth++;
      } else if (char === '}') {
        depth--;
      }
      index++;
    }

    if (depth === 0) {
      blocks.push(css.slice(start, index - 1));
    }
  }

  return blocks;
}

function extractCustomProperties(block: string): string[] {
  const properties: string[] = [];
  const declaration = /(--[\w-]+)\s*:\s*([^;{}]+)/g;
  let match: RegExpExecArray | null;

  while ((match = declaration.exec(block))) {
    properties.push(`${match[1]}:${match[2].trim()}`);
  }

  return properties;
}

export function extractThemeVariables(css: string): ThemeVariables {
  const result: ThemeVariables = {};

  for (const theme of ['light', 'dark', 'bootstrap'] as const) {
    const declarations = findThemeBlocks(css, theme).flatMap((block) =>
      extractCustomProperties(block),
    );

    if (declarations.length) {
      result[theme] = declarations.join(';');
    }
  }

  return result;
}

function mergeThemeVariables(
  target: ThemeVariables,
  source: ThemeVariables,
): ThemeVariables {
  for (const theme of ['light', 'dark', 'bootstrap'] as const) {
    if (!source[theme]) {
      continue;
    }

    target[theme] = [target[theme], source[theme]]
      .filter(Boolean)
      .join(';');
  }

  return target;
}

export function applyHomeuiThemeVariables(variables: ThemeVariables): void {
  let style = document.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = THEME_STYLE_ID;
    document.head.appendChild(style);
  }

  style.textContent = (['light', 'dark', 'bootstrap'] as const)
    .filter((theme) => variables[theme])
    .map((theme) => `:root[data-theme="${theme}"]{${variables[theme]}}`)
    .join('\n');

  // Пересчитываем зависящие от CSS-переменных части (цвета Blockly),
  // если переменные homeui пришли уже после старта приложения.
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT));
}

/**
 * homeui хранит тему только в localStorage, а сами цвета — в своих CSS-файлах.
 * Читаем индекс homeui, находим его стили и переносим к себе только блоки
 * с CSS-переменными темы. Так палитра не копируется и обновляется вместе с homeui.
 */
export async function loadHomeuiThemeVariables(): Promise<void> {
  if (new URL(document.baseURI).pathname === '/') {
    return;
  }

  try {
    const indexResponse = await fetch('/', { credentials: 'same-origin' });
    if (!indexResponse.ok) {
      return;
    }

    const documentIndex = new DOMParser().parseFromString(
      await indexResponse.text(),
      'text/html',
    );

    let variables: ThemeVariables = {};
    for (const element of documentIndex.querySelectorAll('style')) {
      variables = mergeThemeVariables(
        variables,
        extractThemeVariables(element.textContent ?? ''),
      );
    }

    const stylesheets = Array.from(
      documentIndex.querySelectorAll<HTMLLinkElement>(
        'link[rel~="stylesheet"][href]',
      ),
    )
      .map((link) => link.href)
      .filter((href) => {
        try {
          return new URL(href, location.href).origin === location.origin;
        } catch {
          return false;
        }
      });

    for (const href of stylesheets) {
      try {
        const response = await fetch(href, { credentials: 'same-origin' });
        if (response.ok) {
          variables = mergeThemeVariables(
            variables,
            extractThemeVariables(await response.text()),
          );
        }
      } catch {
        // пропускаем недоступный файл стилей
      }
    }

    if (Object.keys(variables).length) {
      applyHomeuiThemeVariables(variables);
    }
  } catch {
    // standalone-размещение или homeui недоступен — остаёмся на локальных значениях
  }
}

/**
 * homeui хранит выбранную тему в localStorage и выставляет data-theme на <html>.
 * Наше приложение живёт на том же origin, поэтому читаем ту же настройку и
 * следим за её изменением в других вкладках.
 */
export function initHomeuiTheme(): void {
  const media = window.matchMedia('(prefers-color-scheme: dark)');

  const apply = (): void => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      // localStorage может быть недоступен в приватном режиме
    }

    const resolved = resolveHomeuiTheme(stored, media.matches);
    document.documentElement.setAttribute('data-theme', resolved);
    window.dispatchEvent(
      new CustomEvent(THEME_CHANGE_EVENT, { detail: resolved }),
    );
  };

  apply();
  media.addEventListener('change', apply);
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) {
      apply();
    }
  });
}
