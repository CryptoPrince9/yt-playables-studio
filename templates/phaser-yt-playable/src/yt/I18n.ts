/**
 * Lightweight BCP-47 localization helper fed exclusively by ytgame.system.getLanguage().
 */
export type LocaleDict = Record<string, string>;

export class I18nManager {
  private readonly dictionaries: Record<string, LocaleDict>;
  private activeLang = 'en';

  constructor(dictionaries: Record<string, LocaleDict>) {
    this.dictionaries = dictionaries;
  }

  public setLocale(bcp47Tag: string): void {
    const normalized = (bcp47Tag || 'en').toLowerCase().replace('_', '-');
    const base = normalized.split('-')[0];
    if (this.dictionaries[normalized]) {
      this.activeLang = normalized;
    } else if (this.dictionaries[base]) {
      this.activeLang = base;
    } else {
      this.activeLang = 'en';
    }
  }

  public t(key: string, vars?: Record<string, string | number>): string {
    const dict = this.dictionaries[this.activeLang] ?? this.dictionaries.en ?? {};
    let value = dict[key] ?? this.dictionaries.en?.[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        value = value.replaceAll(`{${k}}`, String(v));
      }
    }
    return value;
  }
}
