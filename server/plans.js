export const PLANS = [
  { id: 'starter', name: 'Starter', tagline: 'Try it free for 7 days with one camera',
    price: 0, annual: 0, currency: 'USD', interval: '7-day trial', trialDays: 7,
    cameras: 1, viewers: 1, retentionDays: 0, recording: false, motionAlerts: false, highlighted: false,
    features: ['7-day free trial', '1 camera', 'Live HD view only - no recording', 'Android, iOS & PC', 'Community support'] },
  { id: 'home', name: 'Home', tagline: 'Perfect for a house or small shop',
    price: 15, annual: 150, currency: 'USD', interval: 'month',
    cameras: 2, viewers: 3, retentionDays: 7, recording: true, motionAlerts: true, highlighted: false,
    features: ['2 cameras', 'Recording with 7-day retention', 'Motion alerts with snapshots', '3 viewer accounts', 'Email support'] },
  { id: 'pro', name: 'Pro', tagline: 'For growing businesses and landlords',
    price: 35, annual: 350, currency: 'USD', interval: 'month',
    cameras: 6, viewers: 10, retentionDays: 30, recording: true, motionAlerts: true, highlighted: true,
    features: ['6 cameras', 'Recording with 30-day retention', 'Motion & tamper alerts', '10 viewer accounts', 'Priority support'] },
  { id: 'business', name: 'Business', tagline: 'More cameras for teams and sites',
    price: 65, annual: 650, currency: 'USD', interval: 'month',
    cameras: 12, viewers: 50, retentionDays: 90, recording: true, motionAlerts: true, highlighted: false,
    features: ['12 cameras', 'Recording with 90-day retention', 'Advanced motion alerts', '50 viewer accounts', 'Dedicated onboarding', '24/7 priority support'] },
];
export const PLAN_MAP = Object.fromEntries(PLANS.map((p) => [p.id, p]));
export const planFor = (id) => PLAN_MAP[id] || PLAN_MAP.starter;
export const publicPlans = () => PLANS.map((p) => ({ ...p }));
