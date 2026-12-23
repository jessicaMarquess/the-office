import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { runChecks } from '../dist/runners/tests/index.js'

function command(name, code) {
  return { name, file: process.execPath, args: ['-e', code] }
}

function run(commands, options = {}) {
  return runChecks({ cwd: process.cwd(), commands, timeoutMs: 5000, ...options })
}

test('executa em ordem e passa argumentos literais', async () => {
  const first = command('lint', 'process.stdout.write(process.argv[1])')
  first.args.push('$HOME && echo oi')
  const { ok, results } = await run([first, command('tipos', '')])
  assert.equal(ok, true)
  assert.deepEqual(results.map(result => result.name), ['lint', 'tipos'])
  assert.equal(results[0].output, first.args[2])
  for (const result of results) {
    assert.equal(result.exitCode, 0)
    assert.equal(result.timedOut, false)
    assert.ok(result.durationMs >= 0)
  }
})

test('para na primeira falha e captura stderr', async () => {
  const { ok, results } = await run([
    command('lint', 'console.error("erro"); process.exitCode = 3'),
    command('tipos', ''),
  ])
  assert.equal(ok, false)
  assert.equal(results.length, 1)
  assert.equal(results[0].exitCode, 3)
  assert.equal(results[0].output, 'erro\n')
})

test('timeout encerra também o filho que mantém stdout aberto', async () => {
  const tree = command('testes', `
    require('node:child_process').spawn(process.execPath, [
      '-e', 'console.log("filho ativo"); setTimeout(() => console.log("sobreviveu"), 3000)'
    ], { stdio: 'inherit' })
    setTimeout(() => {}, 4000)
  `)
  const { ok, results: [result] } = await run([tree], { timeoutMs: 1000 })
  assert.equal(ok, false)
  assert.equal(result.timedOut, true)
  assert.equal(result.exitCode, null)
  assert.equal(result.output, 'filho ativo\n')
})

test('cancelamento interrompe o comando e impede os seguintes', async () => {
  const controller = new AbortController()
  const commands = [command('lento', 'setTimeout(() => {}, 4000)'), command('fim', '')]
  const pending = run(commands, { signal: controller.signal })
  setTimeout(() => controller.abort(), 100)
  const { ok, results } = await pending
  assert.equal(ok, false)
  assert.equal(results.length, 1)
  assert.equal(results[0].exitCode, null)
  assert.equal(results[0].timedOut, false)
  assert.deepEqual(await run(commands, { signal: controller.signal }), { ok: false, results: [] })
})

test('guarda os últimos 8 KiB sem cortar caracteres UTF-8', async () => {
  const { results: [result] } = await run([
    command('volume', 'process.stdout.write("á".repeat(1000000) + "fim")'),
  ])
  assert.equal(result.output, 'á'.repeat(4094) + 'fim')
})

test('isola o ambiente e não repassa o segredo do servidor', async t => {
  process.env.T04_TEST_SECRET = 'segredo'
  t.after(() => { delete process.env.T04_TEST_SECRET })
  const { results: [result] } = await run([
    command('env', 'console.log(JSON.stringify(process.env))'),
  ])
  const { PATH, HOME, LANG } = process.env
  assert.deepEqual(JSON.parse(result.output), JSON.parse(JSON.stringify({ PATH, HOME, LANG, CI: '1' })))
})

function backgroundCommand(t, { detached = false, stdio = 'inherit' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 't04-'))
  const pidFile = join(dir, 'pid')
  const marker = join(dir, 'sobreviveu')
  t.after(() => {
    try {
      if (existsSync(pidFile)) {
        const pid = Number(readFileSync(pidFile, 'utf8'))
        if (pid > 0) process.kill(pid, 'SIGKILL')
      }
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  const code = `
    setTimeout(() => require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'sim'), 300)
    setTimeout(() => {}, 5000)
  `
  const tree = command('testes', `
    const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(code)}],
      ${JSON.stringify({ detached, stdio })})
    require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(child.pid))
    child.unref()
    process.stdout.write('fim')
    ${detached ? 'setTimeout(() => {}, 5000)' : ''}
  `)
  return { tree, marker }
}

test('timeout retorna mesmo com stdout herdado por outra sessão', async t => {
  const { tree, marker } = backgroundCommand(t, { detached: true })
  const { results: [result] } = await run([tree], { timeoutMs: 1000 })
  assert.equal(result.timedOut, true)
  assert.equal(result.output, 'fim')
  assert.ok(existsSync(marker))
  assert.ok(result.durationMs < 2000)
})

test('saída normal encerra filho em segundo plano com stdio ignorado', async t => {
  const { tree, marker } = backgroundCommand(t, { stdio: 'ignore' })
  const { ok } = await run([tree])
  assert.equal(ok, true)
  await delay(600)
  assert.equal(existsSync(marker), false)
})

test('filho com stdout aberto preserva o sucesso e a saída do comando', async t => {
  const { tree } = backgroundCommand(t)
  const { ok, results: [result] } = await run([tree], { timeoutMs: 2000 })
  assert.equal(ok, true)
  assert.equal(result.exitCode, 0)
  assert.equal(result.timedOut, false)
  assert.equal(result.output, 'fim')
  assert.ok(result.durationMs < 1500)
})
