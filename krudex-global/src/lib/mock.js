import { randInt } from './util.js';

const FIRST = 'Ada Alan Amara Ana Ari Ava Ben Bianca Caleb Chen Chloe Dara Diego Elena Eli Emma Ethan Farah Felix Grace Hana Hugo Ines Isaac Ivy Jade Jonas Kai Kenji Lara Leo Lina Luca Maya Mia Milo Nadia Nina Noah Omar Owen Priya Quinn Rafael Rosa Sam Sara Theo Uma Vera Wes Yara Yusuf Zoe'.split(' ');
const LAST = 'Abbott Alvarez Bauer Becker Chen Costa Diaz Dubois Edwards Fischer Garcia Gupta Haddad Hansen Ito Jensen Kaur Khan Kim Kowalski Larsen Lopez Martin Meyer Moreau Nakamura Nguyen Novak Okafor Olsen Patel Perez Petrov Rossi Santos Schmidt Silva Singh Sato Tanaka Torres Varga Wagner Walker Weber Wilson Yamamoto Young Zhang'.split(' ');
const CITY = 'Amsterdam Austin Barcelona Berlin Bogotá Boston Cairo Cape Town Chicago Dublin Helsinki Lagos Lisbon London Madrid Melbourne Mexico City Milan Montreal Mumbai Nairobi Oslo Paris Prague Seoul Singapore Stockholm Sydney Tokyo Toronto Vienna Warsaw Zurich'.split(' ');
const COUNTRY = 'Argentina Australia Brazil Canada Chile Denmark Egypt Finland France Germany India Ireland Italy Japan Kenya Mexico Netherlands Nigeria Norway Poland Portugal Singapore South Korea Spain Sweden Switzerland UK USA'.split(' ');
const STREET = 'Oak Maple Cedar Pine Elm Birch Willow Lake Hill Park River Main High Church Mill'.split(' ');
const COMPANY = 'Acme Globex Initech Umbrella Hooli Stark Wayne Wonka Tyrell Cyberdyne Soylent Vandelay Pied Piper Monarch Aperture'.split(' ');
const PRODUCT = 'Desk Lamp|Notebook|Backpack|Headphones|Water Bottle|Keyboard|Mouse|Monitor Stand|Coffee Mug|Phone Case|Sneakers|Sunglasses|Wallet|Charger|Speaker'.split('|');
const WORDS = 'alpha bravo cosmic delta ember forest glacier harbor island jungle kinetic lunar meadow nebula ocean prism quartz river solar tundra ultra violet willow xenon yonder zephyr'.split(' ');
const DOMAINS = ['example.com', 'example.org', 'mail.test', 'demo.dev'];
const STATUS = ['pending', 'paid', 'shipped', 'delivered', 'refunded', 'cancelled'];

export const pick = (a) => a[randInt(a.length)];
const num = (min, max) => min + randInt(max - min + 1);
const pad = (n, w) => String(n).padStart(w, '0');
const date = (from = 2022, to = 2026) => new Date(Date.UTC(num(from, to), num(0, 11), num(1, 28), num(0, 23), num(0, 59), num(0, 59)));

export const GENERATORS = {
  id: (i) => i + 1,
  uuid: () => crypto.randomUUID(),
  firstName: () => pick(FIRST), lastName: () => pick(LAST),
  fullName: () => `${pick(FIRST)} ${pick(LAST)}`,
  username: () => `${pick(FIRST).toLowerCase()}${pick(['_', '.', ''])}${pick(WORDS)}${num(1, 99)}`,
  email: () => `${pick(FIRST).toLowerCase()}.${pick(LAST).toLowerCase()}${num(1, 99)}@${pick(DOMAINS)}`,
  phone: () => `+1 555 ${pad(num(100, 999), 3)} ${pad(num(0, 9999), 4)}`,
  city: () => pick(CITY), country: () => pick(COUNTRY),
  street: () => `${num(1, 999)} ${pick(STREET)} ${pick(['St', 'Ave', 'Rd', 'Lane'])}`,
  zip: () => pad(num(1000, 99999), 5),
  company: () => `${pick(COMPANY)} ${pick(['Inc', 'Labs', 'Ltd', 'Group', 'Co'])}`,
  product: () => pick(PRODUCT),
  price: () => +(num(199, 49999) / 100).toFixed(2),
  quantity: () => num(1, 12),
  status: () => pick(STATUS),
  boolean: () => Math.random() < 0.5,
  int: () => num(0, 1000),
  float: () => +(Math.random() * 1000).toFixed(3),
  date: () => date().toISOString().slice(0, 10),
  datetime: () => date().toISOString(),
  word: () => pick(WORDS),
  sentence: () => { const w = Array.from({ length: num(5, 12) }, () => pick(WORDS)); w[0] = w[0][0].toUpperCase() + w[0].slice(1); return w.join(' ') + '.'; },
  url: () => `https://${pick(DOMAINS)}/${pick(WORDS)}/${num(1, 999)}`,
  ipv4: () => `${num(1, 223)}.${num(0, 255)}.${num(0, 255)}.${num(1, 254)}`,
  color: () => `#${pad(num(0, 0xffffff).toString(16), 6)}`,
  avatar: (i) => `https://i.pravatar.cc/150?u=${i + 1}`,
};

export const PRESETS = {
  users: 'id:id, name:fullName, email:email, username:username, phone:phone, city:city, country:country, active:boolean, created:datetime',
  orders: 'id:id, order_id:uuid, customer:fullName, product:product, quantity:quantity, price:price, status:status, ordered:date',
  products: 'id:id, name:product, company:company, price:price, stock:int, color:color, added:date',
  companies: 'id:id, name:company, website:url, city:city, country:country, employees:int',
};

export function parseSchema(s) {
  return s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((p) => {
    const [k, t = 'word'] = p.split(':').map((x) => x.trim());
    if (!GENERATORS[t]) throw new Error(`Unknown type “${t}”. Use one of: ${Object.keys(GENERATORS).join(', ')}`);
    return [k, t];
  });
}
export function mockRows(schema, n) {
  const fields = parseSchema(schema);
  return Array.from({ length: n }, (_, i) => Object.fromEntries(fields.map(([k, t]) => [k, GENERATORS[t](i)])));
}
