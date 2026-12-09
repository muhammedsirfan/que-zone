import { makeJobs } from './generate';

/** Falcon Auto Service: a car service centre (vehicles template). */
export const AUTOCARE_JOBS = makeJobs({
  phonePrefix: '0503000',
  emailDomain: 'example.com',
  accessories: Object.fromEntries(
    ['Sedan', 'SUV', 'Hatchback', 'Pickup', 'Coupe', 'Van'].map((type) => [
      type,
      ['Spare key', 'Service book'],
    ]),
  ),
  customers: [
    'Khalid Al Suwaidi',
    'Maryam Al Hammadi',
    'Rajesh Pillai',
    'Sophie Laurent',
    'Yousef Haddad',
    'Aisha Rahman',
    'Daniel Okafor',
    'Noura Al Ketbi',
    'Vikram Shah',
    'Elena Petrova',
    'Hamad Al Nuaimi',
    'Grace Wanjiru',
    'Tariq Mahmood',
    'Leila Nasser',
    'Arun Krishnan',
    'Fatma Yilmaz',
    'Omar Siddiqui',
    'Hessa Al Marri',
    'Marco Bianchi',
    'Zainab Qureshi',
  ],
  items: [
    ['Sedan', 'Toyota', 'Camry 2021', 'DXB A ', 650],
    ['SUV', 'Nissan', 'Patrol 2019', 'DXB K ', 1400],
    ['Sedan', 'Honda', 'Accord 2020', 'SHJ 3 ', 520],
    ['SUV', 'Toyota', 'Land Cruiser 2022', 'AUH 12 ', 1800],
    ['Hatchback', 'Hyundai', 'i20 2018', 'DXB F ', 380],
    ['Pickup', 'Ford', 'Ranger 2020', 'AJM B ', 900],
    ['SUV', 'Mitsubishi', 'Pajero 2017', 'DXB M ', 1100],
    ['Sedan', 'Kia', 'Optima 2019', 'SHJ 2 ', 450],
  ],
  problems: {
    default: [
      'Engine warning light on, rough idle',
      '60,000 km major service',
      'AC blowing warm air',
      'Brakes squeal when stopping',
      'Gearbox jerks between 2nd and 3rd',
      'Battery dies overnight',
      'Steering wheel shakes at 100 km/h',
      'Oil leak under the engine',
      'Suspension knocking on bumps',
    ],
  },
  notes: [
    'Customer waits in the lounge. Offer coffee.',
    'Fleet vehicle: invoice to the company account.',
    'Wants original parts only.',
    'Collect the spare key from the glovebox.',
  ],
  publicNotes: [
    'Your car is on the lift now; we will call you with the findings.',
    'The replacement part has been ordered from the dealer.',
    'Your car has been washed and is parked at bay 4.',
  ],
  customFields: (i) => ({
    odometer_km: 28000 + i * 4130,
    fuel_level: ['Quarter', 'Half', 'Three quarters', 'Full', 'Empty'][i % 5],
    keys_handed_over: true,
  }),
});
