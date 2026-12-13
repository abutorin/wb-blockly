import {
  extractThemeVariables,
  resolveHomeuiTheme,
} from './theme';

describe('resolveHomeuiTheme', () => {
  it('uses the stored homeui theme', () => {
    expect(resolveHomeuiTheme('light', true)).toBe('light');
    expect(resolveHomeuiTheme('dark', false)).toBe('dark');
    expect(resolveHomeuiTheme('bootstrap', true)).toBe('bootstrap');
  });

  it('resolves the system theme', () => {
    expect(resolveHomeuiTheme('system', true)).toBe('dark');
    expect(resolveHomeuiTheme('system', false)).toBe('light');
  });

  it('falls back to light for unknown or empty values', () => {
    expect(resolveHomeuiTheme(null, true)).toBe('light');
    expect(resolveHomeuiTheme('unknown', true)).toBe('light');
  });
});

describe('extractThemeVariables', () => {
  it('reads CSS variables from minified homeui theme blocks', () => {
    const css =
      '[data-theme=light]{--primary-color:#5cb300;--background-color:#f6f8f6}'
      + '[data-theme=dark]{--primary-color:#5d2ae4;--background-color:#1c2236}'
      + '.unrelated{--ignored:1}';

    expect(extractThemeVariables(css)).toEqual({
      light: '--primary-color:#5cb300;--background-color:#f6f8f6',
      dark: '--primary-color:#5d2ae4;--background-color:#1c2236',
    });
  });

  it('ignores nested component rules inside a theme block', () => {
    const css = '[data-theme=dark]{--a:1;.toggle{opacity:1;}}';

    expect(extractThemeVariables(css).dark).toBe('--a:1');
  });

  it('supports quoted theme selectors and multiple blocks', () => {
    const css =
      "[data-theme='dark']{--a:1}[data-theme='dark']{--b:2}";

    expect(extractThemeVariables(css).dark).toBe('--a:1;--b:2');
  });
});
