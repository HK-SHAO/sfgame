import { css, html } from 'lit'
import { STAR } from '../game/stars.ts'
import { iconStar } from './icons.ts'

export const starRow = (mask: number) =>
  html`<span class="stars" aria-hidden="true">
    ${[STAR.clear, STAR.pace, STAR.feathers].map((bit) => html`<i class=${mask & bit ? 'on' : ''}>${iconStar}</i>`)}
  </span>`

export const starStyles = css`
  .stars {
    display: inline-flex;
    gap: 0.125rem;
  }

  .stars i {
    color: var(--star-off);
  }

  .stars i.on {
    color: var(--star);
  }

  .stars .icon {
    width: 1.0625rem;
    height: 1.0625rem;
  }
`
