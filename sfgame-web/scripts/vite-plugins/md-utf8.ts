// sirv 发送 .md 时不带 charset，中文会成乱码
import type { Plugin } from 'vite-plus'

function setCharset(req: { url?: string } | null, res: { setHeader(name: string, value: string): void }) {
  if ((req?.url ?? '').split('?')[0].endsWith('.md')) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
  }
}

export function mdUtf8(): Plugin {
  return {
    name: 'md-utf8',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        setCharset(req, res)
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        setCharset(req, res)
        next()
      })
    },
  }
}
