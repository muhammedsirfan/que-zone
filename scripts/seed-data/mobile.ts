import { makeJobs } from './generate';

/** PhoneDoc Mobile Repair: a phone and tablet repair shop (electronics template). */
export const MOBILE_JOBS = makeJobs({
  phonePrefix: '0504000',
  emailDomain: 'example.com',
  customers: [
    'Reem Al Falasi',
    'Sanjay Gupta',
    'Hannah Becker',
    'Ali Hassan',
    'Meera Iyer',
    'Joseph Mensah',
    'Salma Darwish',
    'Ivan Kovac',
    'Layla Al Mazrouei',
    'Faisal Butt',
    'Chloe Martin',
    'Ibrahim Saeed',
    'Anjali Desai',
    'Mohammed Zaki',
    'Rania Khoury',
    'Kevin O’Brien',
    'Shaikha Al Dhaheri',
    'Pradeep Varma',
  ],
  items: [
    ['Phone', 'Apple', 'iPhone 15 Pro', '35698412', 650],
    ['Phone', 'Samsung', 'Galaxy S24', '35210477', 520],
    ['Tablet', 'Apple', 'iPad Air 5', 'DMPX', 480],
    ['Phone', 'Google', 'Pixel 8', '35887102', 430],
    ['Phone', 'Apple', 'iPhone 13', '35344019', 380],
    ['Phone', 'Xiaomi', 'Redmi Note 13', '86412290', 210],
    ['Smartwatch', 'Apple', 'Watch Series 9', 'GH7Q', 300],
    ['Phone', 'Samsung', 'Galaxy Z Flip5', '35099815', 890],
  ],
  problems: {
    default: [
      'Cracked screen, touch works',
      'Battery drains by noon',
      'Does not charge, port loose',
      'Dropped in water, no power',
      'Back glass shattered',
      'Speaker crackles on calls',
      'Face ID stopped working',
      'Stuck on the logo screen',
    ],
  },
  notes: [
    'Customer gave the passcode for testing.',
    'Data must not be erased.',
    'Screen protector supplied by the customer.',
  ],
  publicNotes: [
    'We have backed up your photos before the repair.',
    'The new screen arrives tomorrow morning.',
    'Your phone is ready. Please bring your receipt.',
  ],
});
