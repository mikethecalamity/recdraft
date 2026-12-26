@AGENTS.md

## Reviewers

Do the work yourself, then have it checked by agents that haven't seen it (`.claude/agents/`):

| Agent | When |
|---|---|
| test-runner | Every code change |
| code-reviewer | Every code change |
| security-reviewer | Changes to sign-in, input, stored data, APIs or config |
| docs-keeper | Every change, last: fixes the docs it made wrong. The only one that edits files, and only docs |
| performance-reviewer | Changes to live updates, data loading or rendering, and before releases. Give it a local or staging URL, never production; run it again after a fix to confirm the numbers |

- They don't see the conversation: give each one the files and the goal.
- Check what they report before acting on it; they can be wrong.
- Work isn't done until the tests pass and code-reviewer has no "Must fix" items.

@.claude/pstack-models.md
