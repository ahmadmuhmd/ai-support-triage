// ╔══════════════════════════════════════════════════════════════════╗
// ║  AI SUPPORT TRIAGE · CONFIGURATION                                ║
// ║  This is the only node you need to edit.                          ║
// ╚══════════════════════════════════════════════════════════════════╝
const CONFIG = {
  // Tell the AI what you sell. One or two sentences is enough and improves accuracy a lot.
  companyName: 'Acme',
  productContext: 'Acme is a B2B SaaS invoicing platform. Customers log in at app.acme.com, connect a bank account, and send invoices. Plans: Free, Pro, Enterprise.',

  // Any OpenAI-compatible Chat Completions API (OpenAI, Azure OpenAI, OpenRouter, Groq, local…)
  ai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6.1-terra',
    reasoningEffort: 'none',  // 'none' = fastest/cheapest. Set '' for models that don't support it.
    maxInputChars: 6000,      // longer tickets are trimmed (start + end kept)
  },

  // Categories the AI chooses from, and the team that owns each one.
  categories: {
    outage:              { team: 'engineering', description: 'Service down, not loading, errors for many users, severe degradation' },
    bug:                 { team: 'engineering', description: 'Something is broken or behaves incorrectly for this customer' },
    security:            { team: 'security',    description: 'Suspected breach, compromised account, vulnerability report, suspicious activity' },
    billing:             { team: 'billing',     description: 'Invoices, charges, payment methods, pricing, tax, plan changes' },
    refund_cancellation: { team: 'billing',     description: 'Refund requests, cancellations, downgrades, chargebacks' },
    account_access:      { team: 'support',     description: 'Login, password reset, 2FA, SSO, user/seat management' },
    how_to:              { team: 'support',     description: 'Questions about how to use the product' },
    feature_request:     { team: 'product',     description: 'Requests for new functionality or improvements' },
    legal_compliance:    { team: 'legal',       description: 'GDPR/data requests, contracts, DPAs, legal threats, compliance questions' },
    feedback:            { team: 'support',     description: 'Praise, complaints or general feedback without a specific request' },
    spam:                { team: null,          description: 'Marketing, cold sales outreach, phishing, automated or irrelevant messages' },
    other:               { team: 'support',     description: 'Anything that fits nowhere else' },
  },

  // Where each team gets alerted (Slack Incoming Webhook URLs). Blank = use defaultSlackWebhookUrl.
  teams: {
    support:     { label: 'Support',     slackWebhookUrl: '' },
    billing:     { label: 'Billing',     slackWebhookUrl: '' },
    engineering: { label: 'Engineering', slackWebhookUrl: '' },
    product:     { label: 'Product',     slackWebhookUrl: '' },
    security:    { label: 'Security',    slackWebhookUrl: '' },
    legal:       { label: 'Legal',       slackWebhookUrl: '' },
  },
  defaultSlackWebhookUrl: '',       // catch-all channel
  escalationSlackWebhookUrl: '',    // P1s are also posted here (e.g. #incidents / on-call)

  // First-response SLA in minutes per priority.
  sla: { P1: 15, P2: 120, P3: 480, P4: 1440 },

  // Customers who always get at least one priority level of extra urgency.
  vipDomains: [],                   // e.g. ['bigcustomer.com']
  vipEmails: [],

  // Hard rules the AI can never downgrade: if any phrase appears, priority is at least this level.
  priorityFloors: {
    P1: ['outage', 'is down', 'down for everyone', 'production down', 'data breach', 'been hacked', 'security incident', 'all our users'],
    P2: ['chargeback', 'lawyer', 'legal action', 'lawsuit', 'cancel my account', 'cancel our subscription', 'gdpr', 'data deletion request'],
  },

  // Below this AI confidence the ticket is flagged for a human to check the routing.
  minConfidence: 0.6,

  // Remove card numbers, IBANs, national ID numbers, API keys and passwords before text reaches the AI.
  redactSensitiveData: true,

  // Same sender + same subject within this window = duplicate (no second alert unless P1).
  duplicateWindowHours: 24,

  // Which priorities post to Slack.
  alertPriorities: ['P1', 'P2', 'P3'],

  // Optional automatic reply (also enable the "Send Auto-Reply" node). Off by default.
  autoReply: {
    enabled: false,
    categories: ['how_to'],
    minConfidence: 0.85,
    fromName: 'Acme Support',
  },
};

// The ticket(s) from the trigger travel together with the config.
return $input.all().map((item) => ({ json: { raw: item.json, config: CONFIG } }));
