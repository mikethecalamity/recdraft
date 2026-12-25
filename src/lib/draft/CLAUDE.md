# Draft engine rules

- Pure TypeScript: no database, network or React code here. Callers load the data and pass it in.
- Every rule change gets a test next to it.
- The pick-saving check runs on these rules. Run it after changing pick order, pick checks, forced picks, undo or
  package deals (`.claude/skills/pick-saving/SKILL.md`).
