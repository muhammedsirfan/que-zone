import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { createField } from '@/server/services/fields';
import { getTrackingUrl } from '@/server/services/qr';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';
import { resetScanLimit, signIn } from './helpers';

test.beforeEach(resetScanLimit);

test.afterAll(async () => {
  await closeDb();
});

test('reception fills in a business’s own fields; the ticket shows them; the customer sees only public ones', async ({
  page,
}) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const reception = await makeUser(businessId, 'reception');
  const car = (
    await rawSql<{ id: string }>(
      sql`select id from service_types where business_id = ${businessId} and key = 'car'`,
    )
  )[0]!.id;
  await createField(admin.actor, { label: 'Odometer', type: 'number', isRequired: true, serviceTypeId: car });
  await createField(admin.actor, {
    label: 'Fuel level',
    type: 'select',
    options: ['Empty', 'Half', 'Full'],
    isPublic: true,
    serviceTypeId: car,
  });

  await signIn(page, reception);
  await page.goto('/tickets/new');
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('050 111 2222');
  await page.getByRole('button', { name: STRINGS.intake.find }).click();
  await page.getByLabel(STRINGS.customers.fullName).fill('Rami Haddad');
  await page.getByLabel(STRINGS.customers.email).fill('rami.haddad@example.com');
  await page.getByLabel('Laptop & electronics repair').check();
  // Another type has no such fields.
  await expect(page.getByLabel('Odometer')).toHaveCount(0);
  await page.getByLabel('Car service').check();
  await page.getByLabel(STRINGS.tickets.itemType).fill('Sedan');
  await page.getByLabel(STRINGS.tickets.problem).fill('Brakes squeal');
  await page.getByLabel('Fuel level').selectOption('Half');

  await page.getByRole('button', { name: STRINGS.intake.submit }).click();
  await expect(page.getByText(STRINGS.validation.required).first()).toBeVisible();
  await expect(page).toHaveURL(/\/tickets\/new$/);

  await page.getByLabel('Odometer').fill('120000');
  await page.getByRole('button', { name: STRINGS.intake.submit }).click();
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}\?new=1$/);
  await expect(page.getByText('Odometer')).toBeVisible();
  await expect(page.getByText('120000')).toBeVisible();
  await expect(page.getByText('Half')).toBeVisible();

  const id = new URL(page.url()).pathname.split('/').pop()!;
  const path = new URL((await getTrackingUrl(admin.actor, id))!).pathname;
  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByText('Fuel level')).toBeVisible();
  await expect(page.getByText('Half')).toBeVisible();
  await expect(page.getByText('Odometer')).toHaveCount(0);
  await expect(page.getByText('120000')).toHaveCount(0);
});
