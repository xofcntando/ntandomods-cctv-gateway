export const PLANS = [
  { id: 'starter', name: 'Starter', tagline: 'Test the waters with one camera',
    price: 0, annual: 0, currency: 'USD', interval: 'forever',
    cameras: 1, viewers: 1, retentionDays: 1, recording: false, motionAlerts: false, highlighted: false,
    features: ['1 camera', 'Live HD on Android, iOS & PC', 'Manual snapshots', '24 hours of event history', 'Community support'] },
  { id: 'home', name: 'Home', tagline: 'Perfect for a house or small shop',
    price: 9.99, annual: 99, currency: 'USD', interval: 'month',
    cameras: 4, viewers: 3, retentionDays: 7, recording: true, motionAlerts: true, highlighted: false,
    features: ['4 cameras', 'Continuous recording, 7-day retention', 'Motion alerts with snapshots', '3 viewer accounts', 'Email support'] },
  { id: 'pro', name: 'Pro', tagline: 'For growing businesses and landlords',
    price: 24.99, annual: 249, currency: 'USD', interval: 'month',
    cameras: 12, viewers: 10, retentionDays: 30, recording: true, motionAlerts: true, highlighted: true,
    features: ['12 cameras', 'Continuous recording, 30-day retention', 'Motion & tamper alerts', '10 viewer accounts', 'Multi-site dashboard', 'Priority support'] },
  { id: 'business', name: 'Business', tagline: 'Fleet-scale surveillance for teams',
    price: 59.99, annual: 599, currency: 'USD', interval: 'month',
    cameras: 50, viewers: 50, retentionDays: 90, recording: true, motionAlerts: true, highlighted: false,
    features: ['50 cameras', 'Continuous recording, 90-day retention', 'Advanced motion analytics', '50 viewer accounts', 'Dedicated onboarding', '24/7 priority support'] },
];
export const PLAN_MAP = Object.fromEntries(PLANS.map((p) => [p.id, p]));
export const planFor = (id) => PLAN_MAP[id] || PLAN_MAP.starter;
export const publicPlans = () => PLANS.map((p) => ({ ...p }));
