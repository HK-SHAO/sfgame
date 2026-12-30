import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { keyed } from 'lit/directives/keyed.js'
import { repeat } from 'lit/directives/repeat.js'
import { customElement, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { bgm } from '../core/bgm.ts'
import {
  CHAPTERS,
  LEVELS,
  LEVELS_BY_ID,
  chapterOf,
  isUnlocked,
  nextLevel,
  progressKey,
  type Chapter,
} from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { starsFor } from '../game/stars.ts'
import type { GhostPath } from '../game/ghost.ts'
import { onNewRecord, onNewStars, pullCloudProgress, pullUnlocks } from '../toy/sync.ts'
import type { DenyDetail, SfGame, StatusDetail, UnsupportedDetail } from './sf-game.ts'
import type { SfHud } from './hud.ts'
import type { SfBanner } from './banner.ts'
import { DevTools } from '../dev/devtools.ts'
import './unsupported'
import '../dev/dev-menu'
import './storage-view'
import './rank-view'
import './win-overlay'
import './title-screen'
import './about-screen'
import './code-sheet'
import './hud.ts'
import './banner'
import './sf-game'
import { urlState, lvCodec, encodeStateCode, type AppView, type StateCode } from '../game/state.ts'
import { loadDev, saveDev } from '../game/dev-mode.ts'
import { screenFromUrl, type Screen, type ScreenState } from '../game/screen.ts'
import type { HudState, LevelDef, SourcePlacement, ThemeId } from '../game/types.ts'
import { setupKeys } from './keys.ts'
import type { SourceKind } from '../sim/types.ts'
import { arrive, base } from './shared-styles.ts'

const FIRST_LEVEL = LEVELS[0]
const LEAVE_MS = 420

const homeChapter = (): Chapter => {
  const next = LEVELS.find((l) => !progress.completed(l.id) && isUnlocked(l.id, (k) => progress.completed(k)))
  return (next && chapterOf(next.id)) ?? CHAPTERS[0]
}

const defaultHud = (level: LevelDef | undefined): HudState => ({
  phase: 'playing',
  hotLeft: level?.budget.hot ?? 0,
  coldLeft: level?.budget.cold ?? 0,
  time: 0,
  extra: 0,
  sources: 0,
  feathers: 0,
  paused: false,
})

@customElement('sf-app')
export class SfApp extends LitElement {
  @state() private screen: Screen = 'title'
  @state() private activeLevel: LevelDef = FIRST_LEVEL
  @state() private chapter: Chapter = homeChapter()
  @state() private leaving: Screen | null = null
  @state() private kind: SourceKind = 'hot'
  @state() private inset = 0
  @state() private clock = 0
  private leaveTimer = 0
  @state() private initialSources: SourcePlacement[] = []
  @state() private hud: HudState = defaultHud(FIRST_LEVEL)
  @state() private muted = fb.muted
  @state() private rate = 1
  @state() private persistedDev = loadDev()
  @state() private urlDev = urlState.get('dev')
  @state() private codeOpen = false
  @state() private ghost: GhostPath | null = null
  private win = { best: false, stars: 0, gained: 0 }
  private devTools: DevTools | null = null
  private disposeKeys: (() => void) | null = null
  private urlSubs: (() => void)[] = []
  private activeLevelHash = ''

  @query('sf-game') private gameEl!: SfGame
  @query('sf-hud') private hudEl!: SfHud
  @query('sf-banner') private bannerEl!: SfBanner

  private actions = {
    pause: () => this.gameEl?.togglePause(),
    restart: () => {
      fb.uiReset()
      this.gameEl?.restart()
    },
    resetAll: () => {
      this.gameEl?.resetAll()
    },
    mute: () => {
      this.muted = fb.toggleMuted()
      if (!this.muted) fb.uiClick()
    },
    back: () => this.backToTitle(),
    speedDown: () => this.cycleSpeed(-1),
    speedUp: () => this.cycleSpeed(1),
    place: (kind: SourceKind) => {
      this.pickKind(kind)
      this.gameEl?.placeAtHover(kind)
    },
  }

  private get dev(): boolean {
    return this.persistedDev || (this.screen === 'game' && this.urlDev)
  }

  private get speedSteps(): number[] {
    return this.dev ? [1, 2, 4, 8, 16, 0.5] : [1, 2, 4, 0.5]
  }

  constructor() {
    super()
    fb.unlock()
    this.applyScreen(screenFromUrl(true))
  }

  override connectedCallback() {
    super.connectedCallback()
    this.bindUrlState()
    this.bindKeys()
    void pullCloudProgress()
    void pullUnlocks()
  }

  override disconnectedCallback() {
    this.disposeUrlState()
    this.disposeKeys?.()
    this.disposeKeys = null
    this.devTools?.destroy()
    this.devTools = null
    super.disconnectedCallback()
  }

  protected override willUpdate(changed: PropertyValues) {
    this.syncDevTools()
    if (this.screen === 'game' && (changed.has('screen') || changed.has('activeLevel'))) {
      this.hud = defaultHud(this.activeLevel)
      this.clock = 0
      this.kind = this.activeLevel.budget.hot > 0 ? 'hot' : 'cold'
      this.ghost = progress.ghost(this.activeLevelHash)
    }
  }

  private get theme(): ThemeId {
    return this.screen === 'game' ? this.activeLevel.theme : this.chapter.theme
  }

  protected override updated(changed: PropertyValues) {
    document.documentElement.dataset.theme = this.theme
    if (this.screen !== 'game') return
    this.devTools?.mount(this.hudEl)
    if (changed.has('screen') || changed.has('activeLevel')) this.bannerEl.intro(this.activeLevel)
  }

  private bindUrlState() {
    this.disposeUrlState()
    this.urlSubs = [
      urlState.onChange('lv', () => this.applyScreen(screenFromUrl(true))),
      urlState.onChange('v', () => this.applyScreen(screenFromUrl(true))),
      urlState.onChange('s', (v) => {
        this.gameEl?.applySources(v)
        fb.uiClick()
      }),
      urlState.onChange('dev', (v) => {
        this.urlDev = v
      }),
    ]
  }

  private disposeUrlState() {
    for (const off of this.urlSubs) off()
    this.urlSubs = []
  }

  private applyScreen(s: ScreenState) {
    if (s.screen !== this.screen) {
      this.leaving = this.screen
      clearTimeout(this.leaveTimer)
      this.leaveTimer = window.setTimeout(() => (this.leaving = null), LEAVE_MS)
      this.codeOpen = false
    }
    this.screen = s.screen
    if (s.level) {
      this.activeLevel = s.level
      this.chapter = chapterOf(s.level.id) ?? this.chapter
      this.activeLevelHash = progressKey(urlState.get('lv')) ?? ''
    }
    this.initialSources = s.sources
    if (s.screen !== 'game' && this.rate !== 1) {
      this.rate = 1
      bgm.setRate(1)
    }
  }

  private enterLevel(id: string) {
    urlState.set('lv', { id })
    urlState.clear('s')
    this.applyScreen(screenFromUrl())
  }

  private startGame(id: string) {
    fb.uiEnter()
    this.enterLevel(id)
  }

  private onStart(e: CustomEvent<string>) {
    this.startGame(e.detail)
  }

  private onCreate() {
    fb.uiEnter()
    this.urlDev = true
    urlState.set('lv', { id: FIRST_LEVEL.id })
    urlState.clear('s')
    urlState.set('dev', true)
    this.applyScreen(screenFromUrl())
  }

  private playNext() {
    const next = nextLevel(this.activeLevel.id)
    if (next === undefined) return
    fb.uiEnter()
    this.enterLevel(next)
  }

  private hasSfHistory(): boolean {
    return !!window.history.state && !!(window.history.state as { sf?: boolean }).sf
  }

  private goBack() {
    fb.uiBack()
    if (this.hasSfHistory()) window.history.back()
    else this.backToTitle()
  }

  private backToTitle() {
    fb.uiBack()
    urlState.clear('lv')
    urlState.clear('s')
    urlState.clear('v')
    this.urlDev = false
    urlState.clear('dev')
    this.applyScreen(screenFromUrl())
  }

  private openView(view: AppView) {
    fb.uiEnter()
    urlState.set('v', view)
    this.applyScreen(screenFromUrl())
  }

  private openStorage() {
    this.openView('storage')
  }

  private openDev() {
    this.openView('dev')
  }

  private openAbout() {
    this.openView('about')
  }

  private openRank() {
    this.openView('rank')
  }

  private toggleDev(e: CustomEvent<boolean>) {
    this.persistedDev = e.detail
    saveDev(e.detail)
    fb.uiClick()
  }

  private onDevOverride = (text: string) => {
    urlState.set('lv', { json: text })
    urlState.clear('s')
    this.applyScreen(screenFromUrl())
  }

  private cycleSpeed(dir: 1 | -1 = -1) {
    const steps = this.speedSteps
    this.rate = steps[(steps.indexOf(this.rate) + dir + steps.length) % steps.length]
    bgm.setRate(this.rate)
    fb.uiClick()
  }

  private pickKind(kind: SourceKind) {
    if (this.activeLevel.budget[kind] > 0) this.kind = kind
  }

  private undoMove() {
    if (this.hasSfHistory()) window.history.back()
  }

  private redoMove() {
    if (this.hasSfHistory()) window.history.forward()
  }

  private onChapter(e: CustomEvent<Chapter>) {
    this.chapter = e.detail
    fb.uiClick()
  }

  private onHudChange(e: CustomEvent<HudState>) {
    const next = e.detail
    const wasWon = this.hud.phase === 'won'
    this.hud = next
    if (next.phase === 'won' && !wasWon) this.recordWin()
  }

  private onDeny(e: CustomEvent<DenyDetail>) {
    const { kind } = e.detail
    this.hudEl?.deny(kind)
    const left = kind === 'hot' ? this.hud.hotLeft : this.hud.coldLeft
    const name = kind === 'hot' ? '热源' : '冷源'
    if (left > 0) this.bannerEl?.say('这里放不下，换个空一点的地方')
    else if (this.activeLevel.budget[kind] === 0) this.bannerEl?.say(`这一关没有${name}`)
    else this.bannerEl?.say(`${name}用完了，点一下放好的可以拿走`)
  }

  private onSourcesChange(e: CustomEvent<SourcePlacement[]>) {
    if (e.detail.length === 0) urlState.clear('s')
    else urlState.set('s', e.detail)
  }

  private openCodeSheet() {
    this.codeOpen = true
  }

  private applyCode(e: CustomEvent<StateCode>) {
    const code = e.detail
    const lvChanged = lvCodec.encode(urlState.get('lv')) !== lvCodec.encode(code.lv)
    urlState.set('lv', code.lv)
    if (code.sources.length === 0) urlState.clear('s')
    else urlState.set('s', code.sources)
    if (lvChanged) this.applyScreen(screenFromUrl())
    else this.gameEl?.applySources(code.sources)
    this.codeOpen = false
  }

  private onUnsupported(e: CustomEvent<UnsupportedDetail>) {
    const el = document.createElement('sf-unsupported')
    el.reason = e.detail?.reason ?? 'fatal'
    el.message = e.detail?.message ?? ''
    document.body.replaceChildren(el)
  }

  private recordWin() {
    const { time, extra, feathers } = this.hud
    const stars = starsFor({ total: time + extra, feathers }, this.activeLevel)
    const out = this.activeLevelHash
      ? progress.record(this.activeLevelHash, { time, extra, stars }, this.gameEl.takeRecording())
      : { best: false, gained: 0 }
    this.win = { ...out, stars }
    if (this.dev) return
    if (out.best) onNewRecord()
    else if (out.gained) onNewStars()
  }

  private onStatus(e: CustomEvent<StatusDetail>) {
    this.clock = Math.round((e.detail.time + e.detail.extra) * 10) / 10
  }

  private onLost() {
    fb.deny()
    this.bannerEl?.say('飞远了，再飞一次')
  }

  private replay() {
    this.ghost = progress.ghost(this.activeLevelHash)
    this.actions.restart()
  }

  private syncDevTools() {
    if (this.screen === 'game' && this.dev) {
      if (!this.devTools) this.devTools = new DevTools({ onApply: this.onDevOverride })
    } else if (this.devTools) {
      this.devTools.destroy()
      this.devTools = null
    }
  }

  private bindKeys() {
    this.disposeKeys?.()
    this.disposeKeys = setupKeys(
      {
        ...this.actions,
        undo: () => this.undoMove(),
        redo: () => this.redoMove(),
      },
      () => this.screen === 'game',
    )
  }

  protected override render() {
    const playing = this.screen === 'game'
    return html`
      <sf-game
        .level=${playing ? this.activeLevel : this.chapter.showcase.level}
        .sources=${playing ? this.initialSources : this.chapter.showcase.sources}
        .mode=${playing ? 'play' : 'attract'}
        .ghost=${playing ? this.ghost : null}
        .rate=${playing ? this.rate : 1}
        .kind=${this.kind}
        .inset=${this.screen === 'title' ? this.inset : 0}
        .devTools=${playing ? this.devTools : null}
        ?inert=${!playing}
        @hudchange=${this.onHudChange}
        @status=${this.onStatus}
        @lost=${this.onLost}
        @deny=${this.onDeny}
        @sourceschange=${this.onSourcesChange}
        @unsupported=${this.onUnsupported}
      ></sf-game>
      ${repeat(
        this.leaving && this.leaving !== this.screen ? [this.leaving, this.screen] : [this.screen],
        (s) => s,
        (s) =>
          html`<div class="screen ${s === this.screen ? '' : 'leaving'}" ?inert=${s !== this.screen}>
            ${this.renderScreen(s)}
          </div>`,
      )}
    `
  }

  private renderScreen(screen: Screen) {
    switch (screen) {
      case 'game':
        return this.renderGame()
      case 'dev':
        return html`<sf-dev-menu
          .dev=${this.dev}
          @back=${this.actions.back}
          @open-storage=${this.openStorage}
          @toggle-dev=${this.toggleDev}
        ></sf-dev-menu>`
      case 'storage':
        return html`<sf-storage @back=${this.goBack}></sf-storage>`
      case 'about':
        return html`<sf-about @back=${this.goBack}></sf-about>`
      case 'rank':
        return html`<sf-rank @back=${this.goBack}></sf-rank>`
      default:
        return html`<sf-title-screen
          .dev=${this.dev}
          .chapter=${this.chapter}
          @chapter=${this.onChapter}
          @start=${this.onStart}
          @create=${this.onCreate}
          @dev-page=${this.openDev}
          @about=${this.openAbout}
          @rank=${this.openRank}
          @inset=${(e: CustomEvent<number>) => (this.inset = e.detail)}
        ></sf-title-screen>`
    }
  }

  private renderGame() {
    const won = this.hud.phase === 'won'
    const level = this.activeLevel
    return html`
      <main class="game">
        <sf-hud
          ?inert=${won}
          .hud=${this.hud}
          .level=${level}
          .kind=${this.kind}
          .time=${this.clock}
          .muted=${this.muted}
          .rate=${this.rate}
          @kind=${(e: CustomEvent<SourceKind>) => this.pickKind(e.detail)}
          @back=${this.actions.back}
          @pause=${this.actions.pause}
          @speed=${this.actions.speedUp}
          @restart=${this.actions.restart}
          @fullreset=${this.actions.resetAll}
          @sound=${this.actions.mute}
          @code=${this.openCodeSheet}
        ></sf-hud>
        <sf-banner
          .hint=${won ? '' : this.hud.paused ? '已暂停，可以慢慢摆' : this.hud.sources === 0 ? (level.hint ?? '') : ''}
        ></sf-banner>
        ${
          won
            ? keyed(
                level.id,
                html`<sf-win-overlay
                  .level=${level}
                  .hud=${this.hud}
                  .result=${this.win}
                  .bestTotal=${progress.best(this.activeLevelHash)?.total}
                  .hasNext=${nextLevel(level.id) !== undefined}
                  .shareable=${LEVELS_BY_ID.has(level.id)}
                  @next=${this.playNext}
                  @replay=${this.replay}
                  @back=${this.actions.back}
                ></sf-win-overlay>`,
              )
            : nothing
        }
        ${
          this.codeOpen
            ? html`<sf-code-sheet
                .code=${encodeStateCode()}
                @apply=${this.applyCode}
                @close=${() => (this.codeOpen = false)}
              ></sf-code-sheet>`
            : nothing
        }
      </main>
    `
  }

  static styles = [
    base,
    arrive,
    css`
      :host {
        display: block;
        position: relative;
        height: 100%;
        overflow: hidden;
      }

      .screen {
        position: absolute;
        inset: 0;
        pointer-events: none;
        animation: arrive 620ms 80ms var(--ease) backwards;
      }

      .screen > * {
        height: 100%;
      }

      .screen > :not(main, sf-title-screen) {
        display: block;
        pointer-events: auto;
      }

      .screen.leaving {
        animation: leave ${LEAVE_MS}ms var(--ease) both;
      }

      .screen.leaving * {
        pointer-events: none;
      }

      .game {
        position: relative;
      }

      .game > sf-win-overlay {
        pointer-events: auto;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-app': SfApp
  }
}
