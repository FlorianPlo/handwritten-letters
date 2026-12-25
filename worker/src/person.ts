/**
 * Who counts as one person: an IPv4 address, or the first half of an IPv6 address
 * (a household gets that whole /64, and devices change the second half all the time).
 */
export function person(ip: string | null): string {
  if (!ip) return 'unknown';
  const v4 = ip.match(/^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i);
  if (v4) return v4[1];
  const [left, right] = ip.toLowerCase().split('%')[0].split('::');
  const groups = left ? left.split(':') : [];
  if (right !== undefined) {
    const tail = right ? right.split(':') : [];
    while (groups.length + tail.length < 8) groups.push('0');
    groups.push(...tail);
  }
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}
