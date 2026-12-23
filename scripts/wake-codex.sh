#!/usr/bin/env bash
# Types a message into Codex's tmux pane, submits it, and confirms it was sent.
# Usage: wake-codex.sh "message"     Target pane: $TMUX_CODEX_TARGET
set -euo pipefail

TARGET="${TMUX_CODEX_TARGET:-agents:0.0}"
MSG="${1:-Check Communication.md and start on every task assigned to you that is ready to work on.}"
# A line break would submit the message early.
MSG="$(printf '%s' "$MSG" | tr '\r\n' '  ')"
START="${MSG:0:30}"

# The input box is the last line in the pane that starts with the prompt sign.
input_box() { tmux capture-pane -p -t "$TARGET" | grep '^ *›' | tail -n 1 || true; }

if [[ -z "$(input_box)" ]]; then
  echo "No Codex prompt in $TARGET; nothing was typed." >&2
  exit 1
fi

tmux send-keys -t "$TARGET" -l -- "$MSG"

# Codex takes an Enter that closely follows fast typing as part of the text, so
# wait for it to settle, then press Enter until the message leaves the box.
for _ in 1 2 3 4 5; do
  sleep 1.5
  tmux send-keys -t "$TARGET" Enter
  sleep 1
  if [[ "$(input_box)" != *"$START"* ]]; then
    echo "Sent to $TARGET."
    exit 0
  fi
done

echo "Typed into $TARGET, but it was not submitted." >&2
exit 1
