import assert from 'node:assert/strict'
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
