import {Problem, placeID} from './places.mjs';

// Merchant-editable product defaults. The outlet chooses the policy explicitly.
const suggested = { US:[15,18,20], GB:[5,10,12], DE:[5,10], FR:[], JP:[] };
export function tipPolicies(raw = '{}') {
  const config = JSON.parse(raw);
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('TIP_POLICIES must map place IDs to policies.');
  const policies = new Map();
  for (const [id, policy] of Object.entries(config)) {
    if (!placeID.test(id) || !policy || typeof policy.region !== 'string' || !/^[A-Z]{2}$/.test(policy.region) ||
        Object.keys(policy).some(k => !['region','percentages'].includes(k))) throw Error('Invalid tip policy for '+id);
    const values = policy.percentages === undefined ? (suggested[policy.region] ?? []) : policy.percentages;
    if (!Array.isArray(values) || values.length > 5 || new Set(values).size !== values.length ||
        values.some(n=>!Number.isInteger(n) || n < 1 || n > 100)) throw Error('Invalid tip percentages for '+id);
    policies.set(id, values);
  }
  return id => policies.get(id) ?? [];
}

export function addTip(quote, tipMinor) {
  const subtotalMinor = quote.totalMinor;
  const totalMinor = subtotalMinor + tipMinor;
  if (totalMinor > 9_999_999_999 || (tipMinor && !subtotalMinor)) throw new Problem(422,'Tip and ticket exceed the supported order range.');
  const amount = Math.floor(totalMinor/100)+'.'+String(totalMinor%100).padStart(2,'0');
  return {...quote, subtotalMinor, tipMinor, totalMinor, amount};
}
