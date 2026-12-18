// @ts-check
/**
 * 「溫和專業」設計 token：米白底、鼠尾草綠主色、圓角、低對比邊框。
 * Naive UI 元件透過 themeOverrides 套用，自訂 CSS 透過 styles/base.css 的 CSS 變數套用。
 */

export const palette = {
  sage: '#5B8C7A',
  sageHover: '#6E9C8B',
  sagePressed: '#4A7465',
  sageSoft: '#E6EFEA',
  cream: '#F7F5F0',
  surface: '#FFFFFF',
  ink: '#2F3A36',
  inkSoft: '#5E6B66',
  inkMuted: '#8A958F',
  line: '#E5E1D8',
  sand: '#C98B3C',
  clay: '#C2554B',
  sky: '#5A7FA6'
}

const fontFamily = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, "Segoe UI", sans-serif'

/** @type {import('naive-ui').GlobalThemeOverrides} */
export const themeOverrides = {
  common: {
    fontFamily,
    fontSize: '15px',
    fontSizeMedium: '15px',
    lineHeight: '1.6',
    borderRadius: '10px',
    borderRadiusSmall: '8px',
    primaryColor: palette.sage,
    primaryColorHover: palette.sageHover,
    primaryColorPressed: palette.sagePressed,
    primaryColorSuppl: palette.sageHover,
    successColor: palette.sage,
    successColorHover: palette.sageHover,
    successColorPressed: palette.sagePressed,
    successColorSuppl: palette.sageHover,
    warningColor: palette.sand,
    warningColorHover: '#D49C55',
    warningColorPressed: '#B07830',
    warningColorSuppl: '#D49C55',
    errorColor: palette.clay,
    errorColorHover: '#CD6A61',
    errorColorPressed: '#A8463D',
    errorColorSuppl: '#CD6A61',
    infoColor: palette.sky,
    infoColorHover: '#6F91B5',
    infoColorPressed: '#4A6C90',
    infoColorSuppl: '#6F91B5',
    bodyColor: palette.cream,
    cardColor: palette.surface,
    modalColor: palette.surface,
    popoverColor: palette.surface,
    tableColor: palette.surface,
    textColorBase: palette.ink,
    textColor1: palette.ink,
    textColor2: palette.inkSoft,
    textColor3: palette.inkMuted,
    borderColor: palette.line,
    dividerColor: palette.line,
    hoverColor: 'rgba(91, 140, 122, 0.08)'
  },
  Card: {
    borderRadius: '14px',
    borderColor: palette.line,
    titleFontSizeMedium: '17px',
    paddingMedium: '20px 24px 24px'
  },
  Layout: {
    color: palette.cream,
    siderColor: palette.surface,
    headerColor: palette.cream,
    siderBorderColor: palette.line
  },
  Menu: {
    itemHeight: '44px',
    borderRadius: '10px',
    itemColorActive: palette.sageSoft,
    itemColorActiveHover: palette.sageSoft,
    itemTextColorActive: palette.sagePressed,
    itemIconColorActive: palette.sage,
    itemTextColorChildActive: palette.sagePressed,
    itemIconColorChildActive: palette.sage,
    itemColorHover: 'rgba(91, 140, 122, 0.06)'
  },
  DataTable: {
    thColor: '#FBFAF7',
    thTextColor: palette.inkSoft,
    thFontWeight: '600',
    tdColorHover: '#F6F9F7',
    borderColor: '#EEEBE4',
    borderRadius: '12px'
  },
  Button: {
    fontWeight: '500',
    borderRadiusMedium: '10px'
  },
  Input: {
    borderRadius: '10px'
  },
  Tag: {
    borderRadius: '999px'
  }
}
