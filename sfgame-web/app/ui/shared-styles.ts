import { css } from 'lit'

export const base = css`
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
  input,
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
    *,
    *::before,
    *::after {
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
      transition-duration: 0.01ms !important;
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
