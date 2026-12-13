function sorted(a) {
  if (a.length !== 12 || !a.every(Number.isFinite)) throw RangeError();
  return [...a].sort((a, b) => a - b);
}
function mid(a) {
  const s = sorted(a);
  return (s[5] + s[6]) / 2;
}
export function summary(values) {
  const s = sorted(values),
    median = mid(s);
  return {
    values,
    median,
    q1: s[2],
    q3: s[8],
    mad: mid(values.map((x) => Math.abs(x - median))),
    worst: s[11],
  };
}
export function contrast(base, candidate, margin) {
  const lo = candidate.map(([l], i) => l - base[i][1]),
    hi = candidate.map(([, h], i) => h - base[i][0]);
  const a = sorted(lo)[2],
    b = sorted(hi)[9];
  return {
    lower: summary(lo),
    upper: summary(hi),
    interval: [a, b],
    decision: a > margin ? "fail" : b <= margin ? "within" : "inconclusive",
  };
}
