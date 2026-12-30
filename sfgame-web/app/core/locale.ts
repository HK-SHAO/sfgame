export type Locale = 'en' | 'zh'

export function resolveLocale(preference: string | null, languages: readonly string[]): Locale {
  if (preference === 'en' || preference === 'zh') return preference
  for (const language of languages) {
    const code = language.toLowerCase().split('-')[0]
    if (code === 'zh' || code === 'en') return code
  }
  return 'en'
}

export let locale: Locale = 'zh'

export function setLocale(value: Locale) {
  locale = value
}

export const localized = (english: string, chinese: string) => (locale === 'en' ? english : chinese)
