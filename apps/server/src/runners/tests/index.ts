import { spawn } from 'node:child_process'
import { performance } from 'node:perf_hooks'

interface Command {
  name: string
  file: string
  args: readonly string[]
}

interface CheckOptions {
  cwd: string
  commands: readonly Command[]
  timeoutMs: number
  signal?: AbortSignal
}

interface CheckResult {
  name: string
  exitCode: number | null
  durationMs: number
  timedOut: boolean
  output: string
}

const DRAIN_MS = 100
const OUTPUT_LIMIT = 8 * 1024

function runCommand(
  { name, file, args }: Command,
  { cwd, timeoutMs, signal }: CheckOptions,
): Promise<CheckResult> {
  return new Promise((resolve, reject) => {
    const started = performance.now()
    const { PATH, HOME, LANG } = process.env
    const child = spawn(file, args, {
      cwd,
      shell: false,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH, HOME, LANG, CI: '1' },
    })

    let tail = Buffer.alloc(0)
    function append(chunk: Buffer) {
      const end = chunk.subarray(-OUTPUT_LIMIT)
      tail = Buffer.concat([tail.subarray(Math.max(0, tail.length + end.length - OUTPUT_LIMIT)), end])
    }
    child.stdout.on('data', append)
    child.stderr.on('data', append)
    child.on('error', error => append(Buffer.from(error.message)))

    let timedOut = false
    function stop() {
      if (!child.pid) return
      try {
        // A sessão separada permite encerrar o grupo mesmo se o líder já saiu.
        process.kill(-child.pid, 'SIGKILL')
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ESRCH') reject(error)
      }
    }

    let drainTimer: NodeJS.Timeout | undefined
    const timer = setTimeout(() => {
      timedOut = true
      stop()
    }, timeoutMs)
    signal?.addEventListener('abort', stop, { once: true })

    function clearDeadline() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', stop)
    }

    child.once('exit', () => {
      clearDeadline()
      stop()
      // Um descendente em outra sessão pode manter os pipes abertos indefinidamente.
      drainTimer = setTimeout(() => {
        child.stdout.destroy()
        child.stderr.destroy()
        finish(child.exitCode)
      }, DRAIN_MS)
    })
    child.once('close', finish)

    function finish(exitCode: number | null) {
      child.removeListener('close', finish)
      clearDeadline()
      clearTimeout(drainTimer)
      // Bytes inválidos podem ocupar mais espaço após a decodificação UTF-8.
      const encoded = Buffer.from(tail.toString('utf8'))
      let start = Math.max(0, encoded.length - OUTPUT_LIMIT)
      while (start < encoded.length && (encoded[start]! & 0xc0) === 0x80) start++
      resolve({
        name,
        exitCode,
        durationMs: Math.round(performance.now() - started),
        timedOut,
        output: encoded.toString('utf8', start),
      })
    }
  })
}

export async function runChecks(options: CheckOptions) {
  const results: CheckResult[] = []
  for (const command of options.commands) {
    if (options.signal?.aborted) break
    const result = await runCommand(command, options)
    results.push(result)
    if (result.exitCode !== 0 || result.timedOut) return { ok: false, results }
  }
  return { ok: !options.signal?.aborted, results }
}
