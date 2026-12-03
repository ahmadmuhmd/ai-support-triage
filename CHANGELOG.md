# Changelog

## 1.0.0 — 2026-12-03
- AI classification with a strict JSON schema: category, priority, sentiment, language, summary, intent, key details, tags, churn risk, confidence
- Draft first reply in the customer's language
- Hard rules: priority floors, VIP boost, security minimum, spam filter
- Team routing with per-team Slack webhooks, P1 escalation channel and SLA due times
- Redaction of card numbers, IBANs, national ID numbers, API keys and passwords before AI
- Prompt-injection detection and output validation
- Keyword fallback when the AI is unavailable, so no ticket is dropped
- Duplicate / follow-up detection
- Accepts Zendesk, Freshdesk, Intercom, email and generic JSON payloads, single or batched
- Optional auto-reply (strict safety gates) and Zendesk write-back
