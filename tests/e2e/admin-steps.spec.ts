import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { signIn } from './helpers';

test.afterAll(async () => {
  await closeDb();
});

test('an admin renames a step and its button; the manager sees both on the ticket', async ({ page }) => {
  const businessId = await makeBusiness('electronics');
  const admin = await makeUser(businessId, 'admin');
  const manager = await makeUser(businessId, 'manager');
  const technician = await makeUser(businessId, 'technician');
  const ticket = await makeTicket(businessId, { technicianId: technician.userId });

  await signIn(page, admin);
  await page.goto('/admin/steps');
  const form = page.getByRole('form', { name: 'Laptop & electronics repair' });
  await form.getByLabel(`${STRINGS.steps.stepName}: Inspection`).fill('Diagnosis');
  await form.getByLabel('Intake to Inspection').fill('Start diagnosis');
  await form.getByRole('button', { name: STRINGS.steps.save }).click();
  await expect(form.getByRole('status')).toHaveText(STRINGS.steps.saved);

  await signIn(page, manager);
  await page.goto(`/tickets/${ticket.id}`);
  await expect(page.getByRole('button', { name: 'Start diagnosis' })).toBeVisible();
  await expect(page.getByText('Diagnosis').first()).toBeVisible();
});
