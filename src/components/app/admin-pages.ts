import { can, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';

/** The settings screens this person may open. One "Admin" tab keeps the phone menu short. */
export function adminPages(subject: PermissionSubject) {
  const { admin } = STRINGS;
  return [
    {
      href: '/admin/settings',
      title: admin.settings,
      hint: admin.settingsHint,
      show: can(subject, 'business.settings.manage'),
    },
    { href: '/admin/users', title: admin.users, hint: admin.usersHint, show: can(subject, 'user.manage') },
    {
      href: '/admin/billing',
      title: admin.billing,
      hint: admin.billingHint,
      show: can(subject, 'billing.read'),
    },
    {
      href: '/admin/label-presets',
      title: admin.labelPresets,
      hint: admin.labelPresetsHint,
      show: can(subject, 'label_preset.manage'),
    },
    {
      href: '/admin/fields',
      title: admin.fields,
      hint: admin.fieldsHint,
      show: can(subject, 'workflow.manage'),
    },
    {
      href: '/admin/steps',
      title: admin.steps,
      hint: admin.stepsHint,
      show: can(subject, 'workflow.manage'),
    },
    {
      href: '/admin/service-types',
      title: admin.serviceTypes,
      hint: admin.serviceTypesHint,
      show: can(subject, 'service_type.manage'),
    },
  ].filter((page) => page.show);
}
