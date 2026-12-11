import type { Job } from '../seed-company';
import { makeJobs } from './generate';

/**
 * QA Flow Test Repairs: a general electronics repair shop (electronics template). The company has one
 * technician, so every assigned job goes to technician 1.
 */
export const QA_FLOW_JOBS: Job[] = makeJobs(
  {
    phonePrefix: '0505000',
    emailDomain: 'example.com',
    accessories: {
      Phone: ['Case', 'Charger'],
      Laptop: ['Charger', 'Laptop bag'],
      Tablet: ['Charger'],
      'Games console': ['Controller', 'Power cable'],
      Television: ['Remote control'],
    },
    multiItem: true,
    customers: [
      'Nadia Hussain',
      'Peter Lawson',
      'Fatima Al Zaabi',
      'Rohan Mehta',
      'Amira Saleh',
      'George Mitchell',
      'Sana Iqbal',
      'Hassan Al Amiri',
      'Priya Nair',
      'Lucas Moreau',
      'Mona Farouk',
      'Abdullah Rashed',
      'Emily Carter',
      'Imran Sheikh',
      'Dina Haddad',
      'Rahul Verma',
    ],
    items: [
      ['Phone', 'Apple', 'iPhone 14', '35712044', 450],
      ['Laptop', 'HP', 'Pavilion 15', '5CD2', 380],
      ['Television', 'Samsung', 'QLED 55"', 'TV55Q', 700],
      ['Phone', 'Samsung', 'Galaxy A54', '35480211', 260],
      ['Games console', 'Sony', 'PlayStation 5', 'PS5-', 420],
      ['Tablet', 'Samsung', 'Galaxy Tab S9', 'R52W', 340],
      ['Laptop', 'Lenovo', 'IdeaPad 5', 'PF4K', 360],
      ['Phone', 'OnePlus', '12', '86230155', 300],
    ],
    problems: {
      Phone: ['Cracked screen', 'Battery swells, back lifting', 'Does not charge', 'No sound on calls'],
      Laptop: ['Very slow, fan always loud', 'Keyboard keys not working', 'No display'],
      Television: ['No picture, sound works', 'Turns off by itself', 'Lines across the screen'],
      'Games console': ['Overheats and shuts down', 'HDMI port damaged', 'Disc not read'],
      default: ['Does not power on', 'Water damage', 'Cracked screen'],
    },
    notes: [
      'Customer asked to keep the old parts.',
      'Call before any work over AED 300.',
      'Data must not be erased.',
    ],
    publicNotes: [
      'We have diagnosed the fault and sent you the estimate.',
      'The replacement part is on its way from the supplier.',
      'Your item is repaired and tested. You can collect it today.',
    ],
    customFields: (i) => ({ data_backup: i % 3 === 0 }),
  },
  0.8,
).map((job) => ({ ...job, tech: job.tech ? 1 : null }));
