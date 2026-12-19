// What the judge model must return. Both CLIs enforce it, so every key is required.

const str = { type: 'string' };
const strs = { type: 'array', items: str };
const obj = (props) => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });

export const GATES = ['cliche', 'true', 'world', 'makeable', 'clear'];

export const judgeSchema = obj({
  clusters: { type: 'array', items: obj({ keep: str, duplicates: strs, core: str }) },
  kills: { type: 'array', items: obj({ id: str, gate: { type: 'string', enum: GATES }, why: str }) },
  finalists: strs,
  tournament: { type: 'array', items: obj({ a: str, b: str, first: str, second: str, why: str }) },
  ranking: { type: 'array', items: obj({ id: str, why: str }) },
  verdict: { type: 'string', enum: ['exceptional', 'competent'] },
  missing: str,
});
