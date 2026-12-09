import { makeJobs } from './generate';

/** Coolfix Appliances: a small trial company that has gone quiet (no activity for weeks). */
export const COOLFIX_JOBS = makeJobs(
  {
    phonePrefix: '0505000',
    emailDomain: 'example.com',
    customers: ['Samir Aziz', 'Julia Novak', 'Abdulla Al Shamsi', 'Nisha Menon', 'Peter Hughes'],
    items: [
      ['Washing machine', 'LG', 'F4V5', 'LGW', 320],
      ['Fridge', 'Samsung', 'RT38', 'SMF', 450],
      ['Air conditioner', 'Daikin', 'FTKF35', 'DKA', 380],
      ['Dishwasher', 'Bosch', 'SMS2', 'BSD', 290],
    ],
    problems: {
      default: ['Not cooling', 'Leaking water', 'Loud noise when running', 'Does not start', 'Error code E4'],
    },
    notes: ['Home visit: building has no parking.'],
    publicNotes: ['Our engineer will visit between 10:00 and 13:00.'],
  },
  0.3,
).map((job, i) => ({ ...job, ageDays: 20 + i * 5, spanDays: 2 }));
