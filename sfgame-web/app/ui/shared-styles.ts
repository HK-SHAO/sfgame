import { css } from 'lit'

export const base = css`
  :host,
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  :host {
    color-scheme: light;
    color: var(--ink);
    text-autospace: normal;
    touch-action: manipulation;
    -webkit-user-select: none;
    user-select: none;
  }

  h1,
  h2,
  h3,
  p,
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  button,
  summary {
    font: inherit;
    color: inherit;
  }

  button {
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
  }

  button:disabled {
    cursor: default;
  }

  button,
  summary,
  a {
    touch-action: manipulation;
  }

  :focus-visible {
    outline: 0.1875rem solid var(--cold-bright);
    outline-offset: 0.125rem;
  }

  .icon {
    display: block;
    flex: none;
    width: 1.375rem;
    height: 1.375rem;
  }

  .title-font {
    font-family: var(--font-title);
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    :host,
    *,
    *::before,
    *::after {
      animation-delay: 0ms !important;
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
    }
  }
`

export const panel = css`
  .panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
    max-height: 100%;
    overflow: hidden;
    border-radius: var(--r-panel);
  }

  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--s4);
    padding: var(--s4) var(--panel-pad) var(--s3);
  }

  header :is(h1, h2) {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    text-wrap: balance;
    font: 700 var(--t-xl) / 1.2 var(--font-title);
  }

  header button {
    flex: none;
    min-height: var(--tap);
    border-radius: var(--r-pill);
    background: var(--fill);
    transition:
      background-color 260ms var(--glide),
      transform 260ms var(--glide);
  }

  header button:active {
    transform: scale(0.96);
  }

  @media (hover: hover) {
    header button:hover {
      background: var(--fill-2);
    }
  }

  .scroll {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-bottom: var(--s2);
    padding: var(--s2) var(--panel-pad) calc(var(--panel-pad) - var(--s2));
    scrollbar-width: thin;
    scrollbar-color: var(--line) transparent;
    mask-image: linear-gradient(transparent, #000 var(--s2), #000 calc(100% - var(--s2)), transparent);
  }

  @media (max-height: 460px) {
    header {
      padding-block: var(--s3) var(--s1);
    }
    header :is(h1, h2) {
      font-size: 1.5rem;
    }
  }
`

export const buttons = css`
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--s2);
    min-height: var(--tap);
    padding: 0 1.25rem;
    border-radius: var(--r-pill);
    background: var(--fill);
    color: var(--ink);
    font-size: var(--t-md);
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition:
      transform 260ms var(--glide),
      background-color 260ms var(--glide),
      opacity 260ms var(--glide);
  }

  .btn.primary,
  .btn.danger {
    background: var(--accent);
    color: #fff;
    box-shadow:
      inset 0 0.0625rem 0 rgb(255 255 255 / 0.4),
      inset 0 -0.0625rem 0 rgb(255 255 255 / 0.12);
  }

  .btn.danger {
    background: var(--hot);
  }

  .btn:active {
    transform: scale(0.96);
  }

  .btn:disabled {
    opacity: 0.5;
    transform: none;
  }

  @media (hover: hover) {
    .btn:not(.primary, .danger):hover:enabled,
    a.btn:not(.primary):hover {
      background: var(--fill-2);
    }
  }
`

export const arrive = css`
  @keyframes arrive {
    from {
      --shown: 0;
      opacity: 0;
    }
  }

  @keyframes leave {
    to {
      --shown: 0;
      opacity: 0;
    }
  }
`

export const rows = css`
  .rows {
    margin: 0;
    padding: 0;
    border-radius: var(--r-group);
    background: var(--fill);
    list-style: none;
    overflow: clip;
  }

  .rows > * {
    position: relative;
  }

  .rows > * + *::before {
    content: '';
    position: absolute;
    top: 0;
    right: var(--s4);
    left: var(--rule, 3.25rem);
    height: 1px;
    background: var(--line);
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--s3);
    width: 100%;
    min-height: var(--row-height);
    padding: var(--s2) var(--s4);
    color: inherit;
    font-size: var(--t-md);
    text-align: left;
    text-decoration: none;
    list-style: none;
    transition: background-color 260ms var(--glide);
  }

  :is(a, button, summary).row:active {
    background: var(--fill-2);
  }

  .row:focus-visible {
    outline-offset: -0.25rem;
    border-radius: var(--r-md);
  }

  .row::-webkit-details-marker {
    display: none;
  }

  .row > .icon,
  .row > img,
  .row > .face {
    width: 1.5rem;
    height: 1.5rem;
  }

  .row > .text {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.4;
    font-weight: 600;
  }

  .row small {
    font-size: var(--t-sm);
    font-weight: 500;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .row .text small {
    display: block;
    text-wrap: pretty;
  }

  .row > .go {
    flex: none;
    opacity: 0.6;
    transition: transform 420ms var(--glide);
  }

  .go .icon {
    width: 1rem;
    height: 1rem;
  }

  details[open] > .row > .go {
    transform: rotate(90deg);
  }

  summary.row {
    cursor: pointer;
  }

  details {
    interpolate-size: allow-keywords;
  }

  details::details-content {
    height: 0;
    overflow: hidden;
    transition:
      height 460ms var(--glide),
      content-visibility 460ms allow-discrete;
  }

  details[open]::details-content {
    height: auto;
  }

  .inside {
    padding: 0 var(--s4) var(--s4) var(--rule, 3.25rem);
    font-size: var(--t-sm);
    line-height: 1.7;
    color: var(--ink-2);
    text-wrap: pretty;
  }

  @media (hover: hover) {
    :is(a, button, summary).row:hover {
      background: var(--fill);
    }
  }
`

export const segments = css`
  .seg {
    position: relative;
    display: grid;
    grid-template-columns: repeat(var(--n), 1fr);
    padding: 0.25rem;
    border-radius: var(--r-pill);
    background: var(--fill);
  }

  .seg::before {
    content: '';
    position: absolute;
    inset: 0.25rem auto 0.25rem 0.25rem;
    width: calc((100% - 0.5rem) / var(--n));
    border-radius: var(--r-pill);
    background: var(--accent);
    transform: translateX(calc(var(--at) * 100%));
    transition: transform 520ms var(--glide);
  }

  .seg button {
    position: relative;
    min-height: var(--tap);
    border-radius: var(--r-pill);
    font-weight: 600;
    white-space: nowrap;
    transition: color 420ms var(--ease);
  }

  .seg button[aria-pressed='true'] {
    color: #fff;
  }
`
