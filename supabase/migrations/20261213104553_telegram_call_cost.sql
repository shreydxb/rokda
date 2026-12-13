-- What each of the bot's AI calls cost (docs/decisions.md, "The bot's AI calls
-- say what they cost"; docs/ideas.md, the Telegram activity log). The AI
-- service reports a cost with every answer's usage, in its credits, which are
-- US dollars; the bot kept the tokens and dropped the cost. Null is a call
-- that reported none (one turned away, or one that failed): unknown, never
-- worked out from the tokens.
alter table telegram_call_log add column cost numeric(12, 8);

alter table telegram_call_log add constraint telegram_call_log_cost_not_negative
  check (cost is null or cost >= 0);

comment on column telegram_call_log.cost is
  'What the call cost in US dollars, as the AI service reported it (usage.cost). Null when it reported none.';
