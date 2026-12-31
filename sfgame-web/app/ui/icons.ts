import { html, svg, type TemplateResult } from 'lit'

const icon = (inner: TemplateResult) =>
  html`<svg
    class="icon"
    viewBox="0 0 24 24"
    fill="currentColor"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    ${inner}
  </svg>`

const line = (inner: TemplateResult) => icon(svg`<g fill="none">${inner}</g>`)

export const iconExpand = line(svg`<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>`)
export const iconShrink = line(svg`<path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/>`)
export const iconRotate = line(svg`<rect x="2" y="7" width="20" height="12" rx="2.5"/><path d="M18 12v2M8 3h8"/>`)
export const iconSave = line(svg`<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>`)
export const iconFlame = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M12.9 1.6c.5 3.3 6.6 6.300 6.600 12.700a7.500 7.500 0 0 1-15 .2c0-2.900 1.300-5.100 3.100-6.900.2 1.600.9 2.700 1.900 3.300.1-3.600 1.200-6.900 3.400-9.300ZM12.100 12.300c-1.500 1.700-2.700 2.900-2.700 4.700a2.700 2.700 0 0 0 5.400 0c0-1.800-1.300-3-2.700-4.700Z"/>`,
)
export const iconSnow = line(
  svg`<path d="M12 2.500v19M3.800 7.250l16.400 9.500M20.200 7.250l-16.400 9.500"/><path stroke-width="2" d="m9.300 4.600 2.700 2.400 2.700-2.400M9.300 19.400l2.700-2.400 2.700 2.400M4.300 11l3.400-1.200-.7-3.600M19.700 13l-3.400 1.200.7 3.600M19.700 11l-3.400-1.200.7-3.600M4.300 13l3.400 1.200-.7 3.600"/>`,
)
export const iconStar = icon(
  svg`<path stroke-width="1.800" d="m12 3.200 2.700 5.500 6.100.9-4.400 4.300 1 6.100-5.400-2.900L6.600 20l1-6.100L3.200 9.600l6.100-.9Z"/>`,
)
export const iconFeather = icon(
  svg`<path stroke="none" d="M20.900 3.100C13.600 1.900 7.300 6 6 12.700c-.3 1.500-.4 2.700-.3 3.700l7.600-7.700a1 1 0 0 1 1.400 1.400l-7.500 7.700c4.400.6 8.300-.7 10.700-3.900h-3.900l5-2.300c1.700-2.700 2.200-5.500 1.900-8.500Z"/><path fill="none" d="m6.600 17.400-3.400 3.500"/>`,
)
export const iconBack = line(svg`<path stroke-width="2.800" d="m14.500 4.500-7.500 7.500 7.500 7.500"/>`)
export const iconNext = line(svg`<path stroke-width="2.800" d="m9.500 4.500 7.500 7.500-7.500 7.500"/>`)
export const iconHome = icon(
  svg`<path stroke-width="1.800" fill-rule="evenodd" d="M12 3.300 3.300 10.800h2.200v8.700h4.300v-5.300h4.400v5.300h4.300v-8.700h2.200Z"/>`,
)
export const iconReset = line(
  svg`<path stroke-width="2.700" d="M5 13.200a7.200 7.200 0 1 0 2.300-6.500L4.600 9.200"/><path stroke-width="2.700" d="M4.300 4.300v5.200h5.200"/>`,
)
export const iconSoundOn = icon(
  svg`<path stroke-width="1.600" d="M3.500 9.400v5.200h3.300l4.700 4V5.400l-4.700 4Z"/><path fill="none" d="M15 9.200a4 4 0 0 1 0 5.600M17.900 6.500a7.800 7.800 0 0 1 0 11"/>`,
)
export const iconSoundOff = icon(
  svg`<path stroke-width="1.600" d="M3.500 9.400v5.200h3.300l4.700 4V5.400l-4.700 4Z"/><path fill="none" d="m15.500 9.500 5 5M20.500 9.500l-5 5"/>`,
)
export const iconLock = icon(
  svg`<rect x="4.700" y="10.700" width="14.600" height="9.800" rx="2.400" stroke-width="1.400"/><path fill="none" stroke-width="2.600" d="M7.900 10.500V7.700a4.100 4.100 0 0 1 8.200 0v2.800"/>`,
)
export const iconGear = line(
  svg`<path d="M4 7.500h8.500M18.500 7.500H20M4 16.500h1.500M11.500 16.500H20"/><circle cx="15.500" cy="7.500" r="2.700"/><circle cx="8.500" cy="16.500" r="2.700"/>`,
)
export const iconDatabase = icon(
  svg`<path stroke="none" d="M12 2.500c4.700 0 8 1.400 8 3.300S16.700 9 12 9 4 7.700 4 5.800s3.300-3.300 8-3.300ZM4 8.700C5.700 10.200 8.700 11 12 11s6.300-.8 8-2.300v3.500c0 1.900-3.300 3.300-8 3.300s-8-1.400-8-3.300Zm0 6.500c1.700 1.500 4.700 2.300 8 2.300s6.300-.8 8-2.300v3c0 1.900-3.300 3.300-8 3.300s-8-1.400-8-3.300Z"/>`,
)
export const iconInfo = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 4.200a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200Zm-1.300 5v6.300h2.600v-6.300Z"/>`,
)
export const iconHelp = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm.1 3.800c-2.400 0-4 1.400-4.100 3.500h2.500c.1-.8.600-1.300 1.500-1.300s1.400.5 1.400 1.200c0 .7-.3 1-1.200 1.600-1.200.8-1.600 1.500-1.500 2.800v.4h2.400v-.3c0-.8.3-1.100 1.300-1.800 1.100-.7 1.700-1.500 1.700-2.800 0-2-1.600-3.300-4-3.300Zm-.2 9.300a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3Z"/>`,
)
export const iconAlert = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M10.300 3.600a2 2 0 0 1 3.400 0l8 14a2 2 0 0 1-1.700 3H4a2 2 0 0 1-1.700-3Zm.5 4.900.3 6h1.800l.3-6Zm1.200 7.300a1.300 1.300 0 1 0 0 2.600 1.300 1.300 0 0 0 0-2.600Z"/>`,
)
export const iconPencil = icon(
  svg`<path stroke-width="1.600" d="m4 16.400 9.500-9.500 3.600 3.600L7.600 20H4ZM15.200 5.200l1.300-1.300a1.200 1.200 0 0 1 1.700 0l1.900 1.900a1.200 1.200 0 0 1 0 1.700l-1.300 1.300Z"/>`,
)
export const iconTrophy = icon(
  svg`<path stroke-width="1.600" d="M7.500 3.800h9v6a4.500 4.500 0 0 1-9 0ZM10.800 14.500h2.400v3h2.600v2.700H8.200v-2.700h2.600Z"/><path fill="none" stroke-width="2.100" d="M7.300 5.800H3.900c0 3 1.300 4.900 3.900 5.100M16.700 5.800h3.400c0 3-1.300 4.900-3.900 5.100"/>`,
)
export const iconShare = icon(
  svg`<path fill="none" d="m8 10.900 7.500-4M8 13.100l7.500 4"/><circle cx="6" cy="12" r="2.600" stroke-width="1.200"/><circle cx="17.500" cy="5.700" r="2.600" stroke-width="1.200"/><circle cx="17.500" cy="18.300" r="2.600" stroke-width="1.200"/>`,
)
export const iconPause = icon(
  svg`<rect x="5.500" y="4.500" width="4" height="15" rx="1.200" stroke-width="1"/><rect x="14.500" y="4.500" width="4" height="15" rx="1.200" stroke-width="1"/>`,
)
export const iconKeyboard = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M4.500 5.500h15A2.500 2.500 0 0 1 22 8v8a2.500 2.500 0 0 1-2.500 2.500h-15A2.500 2.500 0 0 1 2 16V8a2.500 2.500 0 0 1 2.500-2.500ZM5.300 8.500V11h2.500V8.500ZM10.750 8.500V11h2.500V8.500ZM16.200 8.500V11h2.500V8.500ZM7 13.200v2.300h10v-2.300Z"/>`,
)
export const iconHistory = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm-1.300 4.300v6.300l4.700 2.800 1.300-2.200-3.400-2V6.300Z"/>`,
)
export const iconGlobe = line(
  svg`<circle cx="12" cy="12" r="8.800"/><path stroke-width="2" d="M3.500 12h17M12 3.200c-5 5.400-5 12.200 0 17.600M12 3.200c5 5.400 5 12.200 0 17.600"/>`,
)
export const iconHeart = icon(
  svg`<path stroke-width="1.600" d="M12 20C7 16.300 3.300 13 3.300 9.100c0-2.700 2-4.700 4.500-4.700 1.700 0 3.300.9 4.200 2.500.9-1.600 2.500-2.500 4.200-2.500 2.500 0 4.500 2 4.500 4.700C20.700 13 17 16.300 12 20Z"/>`,
)
export const iconPlay = icon(svg`<path d="M7.500 5v14l11.500-7Z"/>`)
export const iconFast = icon(svg`<path stroke-width="2" d="M3.800 6v12l7.700-6ZM12.700 6v12l7.700-6Z"/>`)
export const iconMore = icon(
  svg`<g stroke="none"><circle cx="5" cy="12" r="2.200"/><circle cx="12" cy="12" r="2.200"/><circle cx="19" cy="12" r="2.200"/></g>`,
)
export const iconClose = line(svg`<path stroke-width="2.800" d="m6 6 12 12M18 6 6 18"/>`)
export const iconCheck = line(svg`<path stroke-width="3" d="m5 12.700 4.700 4.600L19.200 7.200"/>`)
export const iconTrash = icon(
  svg`<path stroke-width="1.600" d="M6.200 8.800h11.600l-.9 11.400H7.100Z"/><path fill="none" stroke-width="2.200" d="M4.200 5.900h15.600M9.300 5.500V3.600h5.400v1.900"/>`,
)
export const iconPlane = icon(svg`<path stroke-width="1.200" d="M21 3.200 2.800 11l6 2.700ZM21 3.200 10.300 15l1 6Z"/>`)
export const iconUser = icon(
  svg`<circle cx="12" cy="7.700" r="4" stroke-width="1"/><path stroke-width="1" d="M4.300 20.300c.3-4.200 3.500-6.700 7.700-6.700s7.400 2.500 7.700 6.700Z"/>`,
)
export const iconThumbUp = icon(
  svg`<path stroke-width="1.400" d="M3.500 10.500h3.200v9.200H3.500ZM9.300 10.300l3.600-7.200c1.600 0 2.600 1.200 2.400 2.700l-.6 3.700h4.600c1.200 0 1.900 1 1.600 2.100l-1.600 6.500c-.2.900-.9 1.600-1.900 1.600H9.300Z"/>`,
)
export const iconCoin = icon(
  svg`<path stroke="none" fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20ZM7.500 6.800v2.300h3.300v1.300A4.300 4.300 0 0 0 7 14.700v1.200h2.300v-1.200c0-1 .6-1.700 1.500-2v5.400h2.400v-5.400c.9.3 1.500 1 1.500 2v1.200H17v-1.200a4.300 4.300 0 0 0-3.800-4.300V9.100h3.300V6.800Z"/>`,
)
export const iconFavorite = icon(svg`<path stroke-width="1.800" d="M6 3.500h12v16.800l-6-4.300-6 4.300Z"/>`)

export const themeIcons = {
  dawn: icon(
    svg`<path fill="none" d="M12 3v2.200M4.900 6.200l1.600 1.600M19.100 6.200l-1.600 1.600M2.800 13.200h1.700M19.500 13.200h1.700"/><path stroke-width="1.400" d="M7 16a5 5 0 0 1 10 0Z"/><path fill="none" d="M3.500 20h17"/>`,
  ),
  ember: icon(
    svg`<path fill="none" stroke-width="3.600" d="M12 4.500V20M6.300 9.500v2.200c0 1.800 1.200 2.800 3 2.800M17.700 7.800V10c0 1.800-1.200 2.800-3 2.800"/><path fill="none" d="M5.500 20.700h13"/>`,
  ),
  frost: icon(
    svg`<path stroke-width="1.800" fill-rule="evenodd" d="M2.800 19.500 9.500 6l3.600 6.300 2.100-3.300 6 10.500ZM9.500 6l-2.400 5 2.300 1.300 2.600-1.800Z"/>`,
  ),
  night: icon(
    svg`<path stroke-width="1.600" d="M19.800 14.700A8.300 8.300 0 0 1 9.300 4.200a8.300 8.300 0 1 0 10.500 10.500Z"/><path stroke-width="1.400" d="M17.300 4v4M15.300 6h4"/>`,
  ),
  candy: icon(
    svg`<path stroke-width="1.400" d="M12 2.700c3.400 0 5.900 2.600 5.900 6s-2.900 6.900-5.900 6.900-5.900-3.500-5.900-6.900 2.500-6 5.900-6Z"/><path fill="none" stroke-width="2" d="M12 16.500c-1.700 1.600 1.700 3 0 5"/>`,
  ),
  cosmos: icon(
    svg`<circle cx="12" cy="12" r="5.200" stroke-width="1.200"/><path fill="none" stroke-width="2" d="M7.200 14.200c-3.300 2.300-5 4.300-4.300 5.200 1 1.300 6.100-1.200 11.200-5.300s8.300-8.300 7.200-9.700c-.7-.9-3.100-.3-6.300 1.500"/>`,
  ),
} as const
