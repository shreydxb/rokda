@AGENTS.md

# Claude Code notes

Everything above applies. These notes add only what is particular to Claude
Code; a rule that matters to every tool goes in `AGENTS.md` instead.

- **Skills.** The superpowers plugin is enabled (`.claude/settings.json`):
  brainstorming before a new feature, writing-plans after a design is
  approved. For layout work, use the `design-taste-frontend` skill's
  app-screen rules (`references/app-screens.md`) as a checklist for
  placement, tables, forms and states; take look and palette from
  `design/prototype/`, never from the skill.
- **Connectors.** Use the Linear connector for issues and comments, signed as
  `AGENTS.md` says, with the session link. Use the Supabase connector
  read-only, unless the owner says "apply and merge" or asks for a data
  change.
