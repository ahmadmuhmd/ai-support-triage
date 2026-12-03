// Example tickets for "Test workflow". Delete this node's output or edit freely.
return [
  { json: { id: 'T-1001', subject: 'URGENT: dashboard is down for all our users',
    message: 'Since 09:40 UTC nobody on our team can load app.acme.com — we get a 502 Bad Gateway. We have 40 people blocked and invoices due today. Please help ASAP.',
    email: 'ops@bigcustomer.com', name: 'Dana Ruiz', plan: 'Enterprise' } },
  { json: { id: 'T-1002', subject: 'Charged twice this month??',
    message: 'I was billed $49 twice on March 3rd. My card is 4242 4242 4242 4242. This is the second time this has happened and honestly I am about to cancel. Fix it.',
    email: 'sam@smallshop.io', name: 'Sam Lee', plan: 'Pro' } },
  { json: { id: 'T-1003', subject: 'How do I add my logo to invoices?',
    message: 'Hi! Loving the product so far. Is there a way to put our company logo on the invoice PDF? Thanks, Priya\n\nSent from my iPhone',
    email: 'priya@designco.com', name: 'Priya N', plan: 'Free' } },
  { json: { id: 'T-1004', subject: 'Partnership opportunity - 10x your leads',
    message: 'Hi there, we help SaaS companies 10x their leads with our AI outreach platform. Can I get 15 minutes on your calendar this week?',
    email: 'growth@leadblaster.biz', name: 'Mark' } },
];
