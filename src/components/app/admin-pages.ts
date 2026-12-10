import { can, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';

/** The settings screens this person may open. One "Admin" tab keeps the phone menu short. */
export function adminPages(subject: PermissionSubject) {
  const { admin } = STRINGS;
  return [
    {
      href: '/welcome',
      title: STRINGS.welcome.title,
      hint: admin.welcomeHint,
      show: can(subject, 'business.settings.manage'),
    },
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
      href: '/reports',
      title: admin.reports,
      hint: admin.reportsHint,
      show: can(subject, 'report.read'),
    },
    {
      href: '/admin/voice',
      title: admin.voice,
      hint: admin.voiceHint,
      show: can(subject, 'voice.read') || can(subject, 'voice.manage'),
    },
    {
      href: '/callbacks',
      title: admin.callbacks,
      hint: admin.callbacksHint,
      show: can(subject, 'callback.manage'),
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
    { href: '/admin/audit', title: admin.audit, hint: admin.auditHint, show: can(subject, 'audit.read') },
  ].filter((page) => page.show);
}
