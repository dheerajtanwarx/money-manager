/**
 * Short unique ids, sortable by creation time: base36 time + counter + 10 random characters (~51 bits),
 * so ids made on different devices (phones, browsers) at the same millisecond still don't collide.
 */
type Fill = (bytes: Uint8Array) => void;

let fillRandom: Fill = (bytes) => {
  const c = (globalThis as { crypto?: { getRandomValues?: (b: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) { c.getRandomValues(bytes); return; }
  for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
};

/** The phone passes expo-crypto here (Hermes has no Web Crypto); browsers and Node already have one. */
export function setRandomSource(fill: Fill): void {
  fillRandom = fill;
}

let counter = 0;
export function newId(): string {
  counter = (counter + 1) % 1296;
  const bytes = new Uint8Array(10);
  fillRandom(bytes);
  let rnd = '';
  for (const b of bytes) rnd += (b % 36).toString(36);
  return Date.now().toString(36) + counter.toString(36).padStart(2, '0') + rnd;
}
