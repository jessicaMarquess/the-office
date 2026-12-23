#!/usr/bin/env bash
# pnpm agente fazer   codex  T02   -> trabalha em uma pasta e branch separadas
# pnpm agente revisar claude T02   -> o outro revisa, só leitura
set -euo pipefail

acao="${1:-}"; quem="${2:-}"; tarefa="${3:-}"
uso() { echo "Uso: pnpm agente <fazer|revisar> <claude|codex> <T00>" >&2; exit 2; }
[[ "$acao" =~ ^(fazer|revisar)$ && "$quem" =~ ^(claude|codex)$ && "$tarefa" =~ ^T[0-9]{2}$ ]] || uso
command -v "$quem" >/dev/null || { echo "Não achei o comando '$quem'. Instale e faça login antes." >&2; exit 1; }

raiz="$(git rev-parse --show-toplevel)"
ficha="docs/tarefas/$tarefa.md"
[[ -f "$raiz/$ficha" ]] || { echo "Não existe $ficha" >&2; exit 1; }
branch="tarefa/$tarefa"
pasta="$(dirname "$raiz")/jesgas-office-$tarefa"
base="$(git -C "$raiz" symbolic-ref --short HEAD)"
saida="$raiz/.office/logs/$tarefa-$acao-$quem.md"
mkdir -p "$(dirname "$saida")"

if [[ "$acao" == fazer ]]; then
  if [[ ! -d "$pasta" ]]; then
    if git -C "$raiz" show-ref -q --verify "refs/heads/$branch"; then git -C "$raiz" worktree add "$pasta" "$branch"
    else git -C "$raiz" worktree add "$pasta" -b "$branch"; fi
  fi
  (cd "$pasta" && pnpm install --frozen-lockfile && pnpm build:base)

  prompt="Faça a tarefa descrita em $ficha seguindo o AGENTS.md."
  outro=codex; [[ "$quem" == codex ]] && outro=claude
  revisao="$raiz/.office/logs/$tarefa-revisar-$outro.md"
  [[ -s "$revisao" ]] && prompt+=$'\n\nJá existe uma revisão. Corrija os pontos dela que procedem:\n'"$(cat "$revisao")"

  if [[ "$quem" == codex ]]; then
    codex exec -C "$pasta" --sandbox workspace-write --no-subagents -o "$saida" "$prompt" </dev/null
  else
    (cd "$pasta" && claude -p "$prompt" --permission-mode acceptEdits --allowedTools "Bash(pnpm build:*)" "Bash(pnpm test:*)" "Bash(pnpm --filter:*)" "Bash(node --test:*)" </dev/null) | tee "$saida"
  fi

  git -C "$pasta" add -A
  if git -C "$pasta" diff --cached --quiet; then echo "Nada mudou."; exit 0; fi
  git -C "$pasta" commit -q -m "$tarefa: feito por $quem" -m "Agente: $quem"
  git -C "$raiz" diff --stat "$base...$branch"
  echo; echo "Próximo passo: pnpm agente revisar $outro $tarefa"
else
  if [[ "$tarefa" == T01 ]]; then
    autor=claude; onde="$raiz"
    alvo="Revise o código atual do repositório"
  else
    git -C "$raiz" show-ref -q --verify "refs/heads/$branch" || { echo "A tarefa $tarefa ainda não foi feita. Primeiro: pnpm agente fazer <claude|codex> $tarefa" >&2; exit 1; }
    autor="$(git -C "$raiz" log -1 --format='%(trailers:key=Agente,valueonly)' "$branch" | tr -d '[:space:]')"; onde="$pasta"
    alvo="Revise só o que mudou em 'git diff $base...$branch'"
  fi
  [[ "$autor" != "$quem" ]] || { echo "Quem escreveu não revisa: $tarefa foi feita por $autor." >&2; exit 1; }

  prompt="$alvo contra $ficha e o AGENTS.md. Não altere nada. Aponte só problemas reais: arquivo, linha, o que quebra e como corrigir, do mais grave ao menos grave, no máximo 8. Se estiver bom, responda APROVADO."
  if [[ "$quem" == codex ]]; then
    codex exec -C "$onde" --sandbox read-only --no-subagents -o "$saida" "$prompt" </dev/null
  else
    (cd "$onde" && claude -p "$prompt" --allowedTools "Read" "Grep" "Glob" "Bash(git diff:*)" </dev/null) | tee "$saida"
  fi
  echo; echo "Revisão salva em $saida"
  [[ "$tarefa" == T01 ]] || echo "Se aprovar: git merge --no-ff $branch"
fi
