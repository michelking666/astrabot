import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { RequestError } from './store.mjs'

export const previewBytes = 20 * 1024 * 1024

const worker = fileURLToPath(new URL('./preview-office.mjs', import.meta.url))
const dependencies = fileURLToPath(new URL('../node_modules/', import.meta.url))

// Parse untrusted files outside the HTTP process. No access to credentials or the workspace database.
export function readOffice(data, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--permission',
        '--allow-fs-read=' + worker,
        '--allow-fs-read=' + dependencies,
        '--max-old-space-size=192',
        worker,
      ],
      { env: {}, stdio: ['pipe', 'pipe', 'ignore'], signal, timeout: 12_000, killSignal: 'SIGKILL' },
    )
    const failed = () => reject(new RequestError(422, '无法解析此文档，文件可能已加密、损坏或过大'))
    const chunks = []
    let size = 0
    child.on('error', failed)
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > 8 * 1024 * 1024) child.kill('SIGKILL')
      else chunks.push(chunk)
    })
    child.on('close', (code) => {
      if (code !== 0) return failed()
      try {
        resolve(JSON.parse(Buffer.concat(chunks)))
      } catch {
        failed()
      }
    })
    child.stdin.on('error', failed)
    child.stdin.end(data)
  })
}
